package com.bolpay.tests;

import com.bolpay.dto.CreateOrderRequest;
import com.bolpay.entity.Vendor;
import com.bolpay.gateway.PaymentGateway;
import com.bolpay.repository.VendorRepository;
import com.bolpay.service.OrderService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SpringBootTest(properties = {"fraud-lab.enabled=false"})
@ActiveProfiles("test")
class OrderRecoveryIntegrationTest {
    @Autowired OrderService orders;
    @Autowired VendorRepository vendors;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactionManager;
    @MockBean PaymentGateway gateway;

    @org.junit.jupiter.api.BeforeEach void defaultGatewayStatus() {
        when(gateway.getPaymentStatus(anyString())).thenReturn(PaymentGateway.PaymentStatus.UNKNOWN);
    }

    Vendor vendor() {
        String id = UUID.randomUUID().toString().replace("-", "");
        return vendors.saveAndFlush(Vendor.builder()
                .phoneNumber("9" + String.format("%09d", Math.floorMod(id.hashCode(), 1_000_000_000)))
                .businessName("Recovery test").slug("recovery-" + id)
                .upiId("test@examplebank").isActive(true)
                .menuItems("[{\"id\":\"tea\",\"name\":\"Tea\",\"price\":20,\"soldOut\":false}]").build());
    }
    CreateOrderRequest request(String slug) {
        var request = new CreateOrderRequest();
        request.setVendorSlug(slug);
        request.setAmount(new BigDecimal("1.00"));
        request.setMenuQuantities(Map.of("tea", 3));
        return request;
    }

    @Test void gatewayIsOutsideLocksAndServerPricesMenu() throws Exception {
        var vendor = vendor();
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        when(gateway.createPayment(anyString(), any(), anyString(), nullable(String.class))).thenAnswer(call -> {
            entered.countDown();
            if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("Gateway timed out");
            return new PaymentGateway.PaymentResult("ref", "session", true, null);
        });
        var executor = Executors.newSingleThreadExecutor();
        try {
            var future = executor.submit(() -> orders.createOrder(request(vendor.getSlug()), null));
            assertTrue(entered.await(10, TimeUnit.SECONDS));
            new TransactionTemplate(transactionManager).executeWithoutResult(tx ->
                assertEquals(vendor.getId(), jdbc.queryForObject(
                        "SELECT id FROM vendors WHERE id = ? FOR UPDATE NOWAIT", Long.class, vendor.getId())));
            release.countDown();
            var order = future.get(10, TimeUnit.SECONDS);
            assertEquals(0, new BigDecimal("60.00").compareTo(order.getAmount()));
            assertNull(orders.getCustomerOrder(order.getOrderCode(), null).getPickupCode());
            assertEquals(order.getPickupCode(), orders.getCustomerOrder(order.getOrderCode(), order.getCustomerKey()).getPickupCode());
        } finally { release.countDown(); executor.shutdownNow(); }
    }

    @Test void concurrentOrdersAndServeAreUnique() throws Exception {
        var vendor = vendor();
        when(gateway.createPayment(anyString(), any(), anyString(), nullable(String.class)))
                .thenReturn(new PaymentGateway.PaymentResult("ref", "session", true, null));
        var executor = Executors.newFixedThreadPool(6);
        try {
            var tasks = new ArrayList<Future<com.bolpay.dto.OrderDto>>();
            for (int i = 0; i < 12; i++) tasks.add(executor.submit(() -> orders.createOrder(request(vendor.getSlug()), null)));
            var results = new ArrayList<com.bolpay.dto.OrderDto>();
            for (var task : tasks) results.add(task.get(20, TimeUnit.SECONDS));
            assertEquals(12, results.stream().map(com.bolpay.dto.OrderDto::getToken).distinct().count());
            assertTrue(results.stream().allMatch(order -> order.getToken().matches("[1-9][0-9]{3}")));
            assertEquals(1, results.stream().map(com.bolpay.dto.OrderDto::getTokenDate).distinct().count());
            var order = results.get(0);
            orders.markOrderAsPaid(order.getOrderCode(), "ref");
            var start = new CountDownLatch(1);
            Callable<Boolean> serve = () -> {
                start.await();
                try { orders.serveOrder(order.getOrderCode(), vendor.getId(), order.getPickupCode()); return true; }
                catch (IllegalStateException expected) { return false; }
            };
            var first = executor.submit(serve); var second = executor.submit(serve); start.countDown();
            assertNotEquals(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
        } finally { executor.shutdownNow(); }
    }
}
