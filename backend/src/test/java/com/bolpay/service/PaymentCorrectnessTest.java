package com.bolpay.service;

import com.bolpay.entity.IncidentLog;
import com.bolpay.entity.Order;
import com.bolpay.entity.Vendor;
import com.bolpay.gateway.PaymentGateway;
import com.bolpay.repository.IncidentLogRepository;
import com.bolpay.repository.OrderRepository;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.support.ExecutorSubscribableChannel;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

class PaymentCorrectnessTest {
    static <T> T proxy(Class<T> type, InvocationHandler handler) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[]{type}, handler));
    }

    @Test
    void overduePendingPaymentIsLateBeforeExpiryJobRuns() {
        Order order = Order.builder().id(1L).orderCode("TEST1234")
                .status(Order.OrderStatus.PENDING).expiresAt(LocalDateTime.now().minusSeconds(1)).build();
        OrderRepository orders = proxy(OrderRepository.class, (p, method, args) -> switch (method.getName()) {
            case "findByOrderCode", "findByOrderCodeForUpdate" -> Optional.of(order);
            case "save" -> args[0];
            default -> throw new UnsupportedOperationException(method.getName());
        });
        OrderService service = new OrderService(orders, null, null,
                new SimpMessagingTemplate(new ExecutorSubscribableChannel()), null);
        service.markOrderAsPaid("TEST1234", "ref");
        assertEquals(Order.OrderStatus.LATE_PAID, order.getStatus());
    }

    @Test
    void reconciliationRecoversExpiredOrders() {
        Order order = Order.builder().orderCode("TEST1234").gatewayRef("ref")
                .status(Order.OrderStatus.EXPIRED).build();
        OrderRepository orders = proxy(OrderRepository.class, (p, method, args) -> {
            if (method.getName().equals("findByStatusAndCreatedAtBefore"))
                return args[0] == Order.OrderStatus.EXPIRED ? List.of(order) : List.of();
            throw new UnsupportedOperationException(method.getName());
        });
        PaymentGateway gateway = proxy(PaymentGateway.class, (p, method, args) -> PaymentGateway.PaymentStatus.SUCCESS);
        AtomicReference<String> paid = new AtomicReference<>();
        OrderService service = new OrderService(null, null, null, null, null) {
            @Override public void markOrderAsPaid(String code, String ref) { paid.set(code); }
        };
        new ReconciliationService(orders, service, gateway, null).reconcilePendingOrders();
        assertEquals("TEST1234", paid.get());
    }

    @Test
    void incidentPersistsVendorAndOrderRelationships() {
        Vendor vendor = Vendor.builder().id(2L).build();
        Order order = Order.builder().id(1L).vendor(vendor).vendorId(2L).build();
        OrderRepository orders = proxy(OrderRepository.class, (p, method, args) -> Optional.of(order));
        AtomicReference<IncidentLog> saved = new AtomicReference<>();
        IncidentLogRepository incidents = proxy(IncidentLogRepository.class, (p, method, args) -> {
            if (method.getName().equals("findByOrderIdAndIncidentType")) return Optional.empty();
            saved.set((IncidentLog) args[0]);
            return args[0];
        });
        new IncidentLogService(incidents, orders).createIncident(1L, 2L, IncidentLog.IncidentType.TIMEOUT, "Timeout");
        assertSame(vendor, saved.get().getVendor());
        assertSame(order, saved.get().getOrder());
    }
}
