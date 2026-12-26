package com.bolpay.controller;

import com.bolpay.dto.OrderDto;
import com.bolpay.entity.IncidentLog;
import com.bolpay.service.AuthService;
import com.bolpay.service.IncidentLogService;
import com.bolpay.service.OrderService;
import com.bolpay.service.ScanSessionService;
import com.bolpay.service.FraudScoringService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Controller for vendor board endpoints
 */
@RestController
@RequestMapping("/api/vendor")
@RequiredArgsConstructor
@Slf4j
public class VendorBoardController {

    private final OrderService orderService;
    private final IncidentLogService incidentLogService;
    private final AuthService authService;
    private final ScanSessionService scanSessionService;
    private final FraudScoringService fraudScoringService;
    @org.springframework.beans.factory.annotation.Value("${fraud-lab.enabled:false}")
    private boolean labEnabled;

    @PostMapping("/cash-orders")
    public ResponseEntity<OrderDto> recordCash(@jakarta.validation.Valid @RequestBody com.bolpay.dto.CreateOrderRequest request,
            Authentication authentication) {
        return ResponseEntity.ok(orderService.recordCash(request, authService.extractVendorIdFromAuthentication(authentication)));
    }

    @GetMapping("/activity")
    public ResponseEntity<Map<String, Object>> activity(Authentication authentication) {
        Long vendorId = authService.extractVendorIdFromAuthentication(authentication);
        return ResponseEntity.ok(Map.of("scansLast10Minutes", scanSessionService.countRecentScans(
                vendorId, LocalDateTime.now().minusMinutes(10))));
    }

    @PostMapping("/orders/{orderCode}/serve")
    public ResponseEntity<?> serveOrder(@PathVariable String orderCode,
            @RequestBody Map<String, String> body, Authentication authentication) {
        try {
            orderService.serveOrder(orderCode, authService.extractVendorIdFromAuthentication(authentication), body.get("pickupCode"));
            return ResponseEntity.noContent().build();
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(409).body(Map.of("error", ex.getMessage()));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Get vendor board data
     * GET /api/vendor/board
     */
    @GetMapping("/board")
    public ResponseEntity<Map<String, Object>> getVendorBoard(Authentication authentication) {
        Long vendorId = authService.extractVendorIdFromAuthentication(authentication);
        
        // Get paying now (PENDING orders)
        List<OrderDto> allOrders = orderService.getOrdersByVendor(vendorId);
        List<OrderDto> pendingOrders = allOrders.stream()
                .filter(o -> "PENDING".equals(o.getStatus()))
                .toList();
        
        // Get paid in last 10 minutes
        LocalDateTime tenMinutesAgo = LocalDateTime.now().minusMinutes(10);
        List<OrderDto> recentPaidOrders = allOrders.stream()
                .filter(o -> "PAID".equals(o.getStatus()) && o.getPaidAt() != null && o.getPaidAt().isAfter(tenMinutesAgo))
                .toList();
        
        // Get all orders
        List<OrderDto> serviceQueue = allOrders.stream()
                .filter(o -> "PAID".equals(o.getStatus()) && o.getServedAt() == null)
                .sorted(java.util.Comparator.comparing(OrderDto::getPaidAt,
                        java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())))
                .toList();
        
        // Get unresolved incidents
        List<IncidentLog> unresolvedIncidents = incidentLogService.getUnresolvedIncidents(vendorId);
        
        int scannedCount = Math.toIntExact(scanSessionService.countRecentScans(
                vendorId, LocalDateTime.now().minusMinutes(10)));
        
        Map<String, Object> response = new HashMap<>();
        response.put("scanned", scannedCount);
        response.put("payingNow", pendingOrders.size());
        response.put("paidLast10Min", recentPaidOrders.size());
        response.put("paidOrders", recentPaidOrders);
        response.put("serviceQueue", serviceQueue);
        response.put("labEnabled", labEnabled);
        var today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Kolkata"));
        var dayOrders = allOrders.stream().filter(o -> today.equals(o.getTokenDate())).toList();
        response.put("daySummary", Map.of(
                "verifiedCount", dayOrders.stream().filter(o -> "PAID".equals(o.getStatus())).count(),
                "verifiedAmount", dayOrders.stream().filter(o -> "PAID".equals(o.getStatus()))
                        .map(OrderDto::getAmount).reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add),
                "cashCount", dayOrders.stream().filter(o -> "CASH".equals(o.getStatus())).count(),
                "cashAmount", dayOrders.stream().filter(o -> "CASH".equals(o.getStatus()))
                        .map(OrderDto::getAmount).reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add)));
        response.put("waitingOrders", pendingOrders);
        response.put("allOrders", allOrders);
        response.put("unresolvedIncidents", unresolvedIncidents);
        response.put("fraudFlags", fraudScoringService.getFlagsForVendor(vendorId));
        
        return ResponseEntity.ok(response);
    }

    /**
     * Quick check by token
     * GET /api/vendor/orders/check/{token}
     */
    @GetMapping("/orders/check/{token}")
    public ResponseEntity<Map<String, Object>> checkOrderByToken(
            @PathVariable String token,
            Authentication authentication) {
        Long vendorId = authService.extractVendorIdFromAuthentication(authentication);
        
        OrderDto order = orderService.getOrderByTokenAndVendor(token, vendorId);
        
        if (order == null) {
            return ResponseEntity.ok(Map.of(
                    "found", false,
                    "message", "Order not found"
            ));
        }
        
        Map<String, Object> result = new HashMap<>();
        result.put("found", true);
        result.put("token", order.getToken());
        result.put("orderCode", order.getOrderCode());
        result.put("status", order.getStatus());
        result.put("amount", order.getAmount());
        result.put("paidAt", order.getPaidAt());
        return ResponseEntity.ok(result);
    }

    /**
     * Get incidents for vendor
     * GET /api/vendor/incidents
     */
    @GetMapping("/incidents")
    public ResponseEntity<List<IncidentLog>> getIncidents(Authentication authentication) {
        Long vendorId = authService.extractVendorIdFromAuthentication(authentication);
        List<IncidentLog> incidents = incidentLogService.getIncidentsByVendor(vendorId);
        return ResponseEntity.ok(incidents);
    }

    @PostMapping("/incidents/{id}/resolve")
    public ResponseEntity<Void> resolveIncident(@PathVariable Long id, Authentication authentication) {
        incidentLogService.resolveIncident(id, authService.extractVendorIdFromAuthentication(authentication));
        return ResponseEntity.noContent().build();
    }

    /**
     * Get QR card data
     * GET /api/vendor/qr-card
     */
    @GetMapping("/qr-card")
    public ResponseEntity<Map<String, Object>> getQrCard(Authentication authentication) {
        Long vendorId = authService.extractVendorIdFromAuthentication(authentication);
        // This would return QR card data for printing
        // For now, return placeholder
        return ResponseEntity.ok(Map.of(
                "message", "QR card generation not yet implemented"
        ));
    }
}
