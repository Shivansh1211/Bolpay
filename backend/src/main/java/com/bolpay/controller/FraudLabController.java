package com.bolpay.controller;

import com.bolpay.service.AuthService;
import com.bolpay.service.OrderService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;
import java.util.Map;

@RestController
@RequestMapping("/api/vendor/fraud-lab")
@ConditionalOnProperty(name = "fraud-lab.enabled", havingValue = "true")
public class FraudLabController {
    private final OrderService orders;
    private final AuthService auth;
    private final RestTemplate http;
    @Value("${fraud-lab.control-key}") private String controlKey;
    @Value("${cashfree.internal-url}") private String mockUrl;

    public FraudLabController(OrderService orders, AuthService auth) {
        this.orders = orders;
        this.auth = auth;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(8000);
        this.http = new RestTemplate(factory);
    }

    @PostMapping("/{scenario}")
    public ResponseEntity<?> run(@PathVariable String scenario, @RequestBody Map<String, String> body,
                                  Authentication authentication) {
        Long vendorId = auth.extractVendorIdFromAuthentication(authentication);
        String code = body.get("orderCode");
        if (code == null || code.length() > 20) return ResponseEntity.badRequest().body(Map.of("error", "Order required"));
        var order = orders.getOrderByCode(code);
        if (order == null || !vendorId.equals(order.getVendorId())) return ResponseEntity.notFound().build();
        if ("fake".equals(scenario)) return ResponseEntity.ok(Map.of("displayClaim", "PAID",
                "actualStatus", order.getStatus(), "note", "A fake display does not change the server."));
        if ("second-serve".equals(scenario)) {
            if (!"PAID".equals(order.getStatus()) || order.getServedAt() != null)
                return ResponseEntity.status(409).body(Map.of("error", "Select an unserved paid order"));
            orders.serveOrder(code, vendorId, order.getPickupCode());
            try {
                orders.serveOrder(code, vendorId, order.getPickupCode());
                return ResponseEntity.ok(Map.of("unexpected", "Second serve accepted"));
            } catch (IllegalStateException expected) {
                return ResponseEntity.ok(Map.of("firstServe", 204, "secondServe", 409, "response", expected.getMessage()));
            }
        }
        if (!java.util.Set.of("forged", "duplicate", "wrong_amount", "late").contains(scenario))
            return ResponseEntity.badRequest().body(Map.of("error", "Unknown scenario"));
        if (!"PENDING".equals(order.getStatus()) && !"duplicate".equals(scenario))
            return ResponseEntity.status(409).body(Map.of("error", "Select a pending order"));
        if ("late".equals(scenario)) orders.markGatewayFailed(code);
        var headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Mock-Control-Key", controlKey);
        var payload = Map.of("order_id", code, "order_status", "PAID",
                "order_amount", "wrong_amount".equals(scenario) ? order.getAmount().multiply(java.math.BigDecimal.valueOf(2)) : order.getAmount(),
                "scenario", "late".equals(scenario) ? "success" : scenario);
        var result = http.postForEntity(mockUrl + "/webhook/send", new HttpEntity<>(payload, headers), Map.class);
        return ResponseEntity.ok(Map.of("mockHttpStatus", result.getStatusCode().value(),
                "mockResponse", result.getBody() == null ? Map.of() : result.getBody(),
                "actualStatus", orders.getCurrentStatus(code)));
    }
}
