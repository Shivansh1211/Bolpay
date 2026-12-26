package com.bolpay.service;

import com.bolpay.dto.CreateOrderRequest;
import com.bolpay.dto.OrderDto;
import com.bolpay.entity.Order;
import com.bolpay.entity.Vendor;
import com.bolpay.gateway.PaymentGateway;
import com.bolpay.repository.OrderRepository;
import com.bolpay.repository.VendorRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Locale;
import java.time.LocalDate;
import java.time.ZoneId;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Service for order operations
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class OrderService {

    private final OrderRepository orderRepository;
    private final VendorRepository vendorRepository;
    private final PaymentGateway paymentGateway;
    private final SimpMessagingTemplate messagingTemplate;
    private final FraudScoringService fraudScoringService;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private JdbcTemplate jdbc;

    @Value("${order.slow-after:60}")
    private int slowAfterSeconds;

    @Value("${order.expire-after:150}")
    private int expireAfterSeconds;

    @Value("${order.escalate-after:240}")
    private int escalateAfterSeconds;

    private static final int ORDER_CODE_LENGTH = 8;
    private static final String TOKEN_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final String TOKEN_DIGITS = "23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    /**
     * Create a new payment order
     */
    public OrderDto createOrder(CreateOrderRequest request, String deviceFingerprint) {
        TransactionTemplate transactions = new TransactionTemplate(transactionManager);
        var credential = PickupSecurity.issue();
        Reservation reservation = transactions.execute(tx -> reserve(request, deviceFingerprint, credential));
        PaymentGateway.PaymentResult paymentResult;
        try {
            paymentResult = paymentGateway.createPayment(reservation.orderCode(), reservation.amount(),
                    reservation.upiId(), request.getCustomerPhone());
        } catch (RuntimeException ex) {
            transactions.executeWithoutResult(tx -> markGatewayFailed(reservation.orderCode()));
            throw ex;
        }
        if (!paymentResult.success()) {
            transactions.executeWithoutResult(tx -> markGatewayFailed(reservation.orderCode()));
            throw new IllegalStateException("Gateway unavailable");
        }
        OrderDto result = transactions.execute(tx -> {
            Order order = orderRepository.findByOrderCodeForUpdate(reservation.orderCode()).orElseThrow();
            order.setPaymentSessionId(paymentResult.paymentSessionId());
            order.setGatewayRef(paymentResult.gatewayRef());
            orderRepository.save(order);
            notifyVendorAfterCommit(order);
            return mapToDto(order);
        });
        result.setCustomerKey(credential.customerKey());
        return result;
    }

    private record Reservation(String orderCode, BigDecimal amount, String upiId) {}

    public OrderDto recordCash(CreateOrderRequest request, Long vendorId) {
        TransactionTemplate transactions = new TransactionTemplate(transactionManager);
        return transactions.execute(tx -> {
            Vendor vendor = vendorRepository.findById(vendorId)
                    .orElseThrow(() -> new IllegalArgumentException("Vendor not found"));
            request.setVendorSlug(vendor.getSlug());
            Reservation reservation = reserve(request, null, PickupSecurity.issue());
            Order order = orderRepository.findByOrderCodeForUpdate(reservation.orderCode()).orElseThrow();
            order.setStatus(Order.OrderStatus.CASH);
            order.setServedAt(LocalDateTime.now());
            orderRepository.save(order);
            notifyVendorAfterCommit(order);
            return mapToDto(order);
        });
    }

    private Reservation reserve(CreateOrderRequest request, String deviceFingerprint, PickupSecurity.Credential credential) {
        // Get vendor by slug
        Vendor vendor = vendorRepository.findBySlugForUpdate(request.getVendorSlug())
                .orElseThrow(() -> new IllegalArgumentException("Vendor not found"));

        if (!vendor.getIsActive()) {
            throw new IllegalArgumentException("Vendor is not active");
        }

        // Generate unique order code
        String orderCode = generateOrderCode();
        while (orderRepository.findByOrderCode(orderCode).isPresent()) {
            orderCode = generateOrderCode();
        }

        // Generate token (1 letter + 2-3 digits, unique per vendor among ACTIVE orders)
        LocalDate tokenDate = LocalDate.now(ZoneId.of("Asia/Kolkata"));
        Integer sequence = jdbc.queryForObject("""
                INSERT INTO vendor_token_days(vendor_id, token_date, sequence_value) VALUES (?, ?, 1)
                ON CONFLICT (vendor_id, token_date) DO UPDATE
                SET sequence_value = vendor_token_days.sequence_value + 1 RETURNING sequence_value
                """, Integer.class, vendor.getId(), java.sql.Date.valueOf(tokenDate));
        if (sequence == null || sequence >= 36 * 36 * 36 * 36)
            throw new IllegalStateException("Daily token capacity exhausted");
        String token = "T" + String.format(Locale.ROOT, "%4s", Integer.toString(sequence, 36).toUpperCase(Locale.ROOT)).replace(' ', '0');
        boolean menuOrder = request.getMenuQuantities() != null && !request.getMenuQuantities().isEmpty();
        MenuPricing.Quote quote = menuOrder
                ? MenuPricing.quote(MenuCatalog.read(vendor.getMenuItems()), request.getMenuQuantities()) : null;
        BigDecimal amount = menuOrder ? quote.total() : request.getAmount();
        if (amount == null || amount.compareTo(BigDecimal.ONE) < 0
                || amount.compareTo(new BigDecimal("99999999.99")) > 0 || amount.stripTrailingZeros().scale() > 2)
            throw new IllegalArgumentException("Invalid amount");

        // Hash device fingerprint and payer info
        String deviceFingerprintHash = hashString(deviceFingerprint);
        String payerHash = request.getCustomerPhone() != null 
                ? hashString(request.getCustomerPhone()) 
                : null;

        // Insert the row before calling the gateway so the database checks the active token
        // uniqueness constraint before an external payment session is created.
        LocalDateTime now = LocalDateTime.now();
        Order order = Order.builder()
                .vendor(vendor)
                .vendorId(vendor.getId())
                .status(Order.OrderStatus.PENDING)
                .amount(amount)
                .items(menuOrder ? quote.items() : request.getItems() == null ? List.of() : List.copyOf(request.getItems()))
                .tokenDate(tokenDate)
                .pickupCode(credential.code())
                .customerKeyHash(credential.keyHash())
                .customAmount(!menuOrder)
                .orderCode(orderCode)
                .token(token)
                .createdAt(now)
                .expiresAt(now.plusSeconds(expireAfterSeconds))
                .escalateAt(now.plusSeconds(escalateAfterSeconds))
                .deviceFingerprintHash(deviceFingerprintHash)
                .payerHash(payerHash)
                .build();

        orderRepository.saveAndFlush(order);
        return new Reservation(orderCode, amount, vendor.getUpiId());
    }

    /**
     * Get order by code
     */
    @Transactional(readOnly = true)
    public OrderDto getOrderByCode(String orderCode) {
        return orderRepository.findByOrderCode(orderCode)
                .map(this::mapToDto)
                .orElse(null);
    }

    @Transactional(readOnly = true)
    public String getCurrentStatus(String orderCode) {
        return orderRepository.findStatusByOrderCode(orderCode).map(Enum::name).orElse("UNKNOWN");
    }

    @Transactional(readOnly = true)
    public OrderDto getCustomerOrder(String orderCode, String customerKey) {
        return orderRepository.findByOrderCode(orderCode).map(order -> {
            OrderDto dto = mapToDto(order);
            if (!PickupSecurity.matches(customerKey, order.getCustomerKeyHash())) dto.setPickupCode(null);
            dto.setPaymentSessionId(null);
            dto.setGatewayRef(null);
            return dto;
        }).orElse(null);
    }

    @Transactional
    public void serveOrder(String orderCode, Long vendorId, String pickupCode) {
        Order order = orderRepository.findByOrderCodeForUpdate(orderCode)
                .orElseThrow(() -> new IllegalArgumentException("Order not found"));
        if (!vendorId.equals(order.getVendorId())) throw new IllegalArgumentException("Order not found");
        if (order.getStatus() != Order.OrderStatus.PAID) {
            throw new IllegalStateException("Only confirmed payments can be served");
        }
        if (order.getServedAt() != null) throw new IllegalStateException("Order already served");
        if (order.getPickupCode() != null && !PickupSecurity.codeMatches(pickupCode, order.getPickupCode()))
            throw new IllegalArgumentException("Pickup code does not match");
        order.setServedAt(LocalDateTime.now());
        orderRepository.save(order);
        notifyVendorAfterCommit(order);
    }

    /**
     * Get orders for a vendor
     */
    public List<OrderDto> getOrdersByVendor(Long vendorId) {
        return orderRepository.findByVendorIdOrderByCreatedAtDesc(vendorId)
                .stream()
                .map(this::mapToDto)
                .toList();
    }

    /**
     * Get order by token and vendor (for quick check)
     */
    public OrderDto getOrderByTokenAndVendor(String token, Long vendorId) {
        String lookup = token == null ? "" : token.trim().toUpperCase(Locale.ROOT);
        Order order = orderRepository.findByVendorIdAndTokenAndStatus(vendorId, lookup, Order.OrderStatus.PENDING)
                .orElseGet(() -> orderRepository.findFirstByVendorIdAndTokenOrderByCreatedAtDesc(vendorId, lookup)
                        .orElseGet(() -> orderRepository.findByVendorIdAndOrderCode(vendorId, lookup).orElse(null)));
        return order == null ? null : mapToDto(order);
    }

    /**
     * Mark order as paid (called by webhook)
     */
    @Transactional
    public void markOrderAsPaid(String orderCode, String gatewayRef) {
        Order order = orderRepository.findByOrderCodeForUpdate(orderCode)
                .orElseThrow(() -> new IllegalArgumentException("Order not found"));

        // Check if already paid
        if (order.getStatus() == Order.OrderStatus.PAID || order.getStatus() == Order.OrderStatus.LATE_PAID) {
            log.info("Already paid order callback skipped");
            return;
        }
        if (order.getStatus() == Order.OrderStatus.CASH || order.getStatus() == Order.OrderStatus.FLAGGED)
            throw new IllegalStateException("Order cannot receive a verified payment");

        // Check if expired - mark as LATE_PAID instead of FLAGGED
        if (order.getStatus() == Order.OrderStatus.EXPIRED ||
                !order.getExpiresAt().isAfter(LocalDateTime.now())) {
            log.warn("Expired order callback marked as late payment");
            order.setStatus(Order.OrderStatus.LATE_PAID);
            order.setPaidAt(LocalDateTime.now());
            orderRepository.save(order);
            
            // Send WebSocket notification for late payment (vendor should review)
            notifyVendorAfterCommit(order);
            return;
        }

        // Mark as paid
        order.setStatus(Order.OrderStatus.PAID);
        order.setPaidAt(LocalDateTime.now());
        orderRepository.save(order);

        log.info("Order marked as PAID");

        // Send WebSocket notification to vendor
        notifyVendorAfterCommit(order);
    }

    /**
     * Mark expired orders
     */
    @Transactional
    public void markExpiredOrders() {
        List<Long> expiredOrders = orderRepository.findExpiredOrderIds(
                Order.OrderStatus.PENDING,
                LocalDateTime.now()
        );

        for (Long id : expiredOrders) {
            Order order = orderRepository.findByIdForUpdate(id).orElse(null);
            if (order == null || order.getStatus() != Order.OrderStatus.PENDING ||
                    order.getExpiresAt().isAfter(LocalDateTime.now())) continue;
            order.setStatus(Order.OrderStatus.EXPIRED);
            orderRepository.save(order);
            notifyVendorAfterCommit(order);
            scheduleFraudScoringAfterCommit(order.getId());
            log.info("Order marked as EXPIRED");
        }
    }

    @Transactional
    public void markGatewayFailed(String orderCode) {
        Order order = orderRepository.findByOrderCodeForUpdate(orderCode).orElseThrow();
        if (order.getStatus() != Order.OrderStatus.PENDING) return;
        order.setStatus(Order.OrderStatus.EXPIRED);
        orderRepository.save(order);
        notifyVendorAfterCommit(order);
    }

    private void scheduleFraudScoringAfterCommit(Long orderId) {
        Runnable schedule = () -> {
            try {
                fraudScoringService.scoreExpiredOrder(orderId);
            } catch (RuntimeException rejected) {
                // Keep expiry durable even if the bounded review executor is saturated.
                log.warn("Could not queue risk review for expired order id {}", orderId);
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { schedule.run(); }
            });
        } else {
            schedule.run();
        }
    }

    /**
     * Get statistics for ML fraud detection
     */
    public long getExpiredOrdersCount(String deviceFingerprintHash, LocalDateTime since) {
        return orderRepository.findByDeviceFingerprintHashAndCreatedAtAfter(deviceFingerprintHash, since)
                .stream()
                .filter(o -> o.getStatus() == Order.OrderStatus.EXPIRED)
                .count();
    }

    public long getPendingOrdersCount(Long vendorId, LocalDateTime since) {
        return orderRepository.findByVendorIdAndCreatedAtAfter(vendorId, since)
                .stream()
                .filter(o -> o.getStatus() == Order.OrderStatus.PENDING)
                .count();
    }

    /**
     * Generate random order code
     */
    private String generateOrderCode() {
        String chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        StringBuilder code = new StringBuilder();
        for (int i = 0; i < ORDER_CODE_LENGTH; i++) {
            code.append(chars.charAt(RANDOM.nextInt(chars.length())));
        }
        return code.toString();
    }

    /**
     * Generate token (1 letter + 2-3 digits, skip confusing chars like O/0 and I/1)
     * Unique per vendor among ACTIVE orders
     */
    String allocateActiveToken(Long vendorId) {
        String token = findAvailableToken(vendorId, 2);
        if (token != null) return token;
        token = findAvailableToken(vendorId, 3);
        if (token != null) return token;
        throw new IllegalStateException("Active order token capacity exhausted for vendor");
    }

    private String findAvailableToken(Long vendorId, int digitsCount) {
        List<String> candidates = new ArrayList<>();
        int combinations = (int) Math.pow(TOKEN_DIGITS.length(), digitsCount);
        for (char letter : TOKEN_LETTERS.toCharArray()) {
            for (int value = 0; value < combinations; value++) {
                int remaining = value;
                StringBuilder candidate = new StringBuilder().append(letter);
                for (int position = 0; position < digitsCount; position++) {
                    candidate.append(TOKEN_DIGITS.charAt(remaining % TOKEN_DIGITS.length()));
                    remaining /= TOKEN_DIGITS.length();
                }
                candidates.add(candidate.toString());
            }
        }
        Collections.shuffle(candidates, RANDOM);
        for (String candidate : candidates) {
            if (orderRepository.findByVendorIdAndTokenAndStatus(
                    vendorId, candidate, Order.OrderStatus.PENDING).isEmpty()) return candidate;
        }
        return null;
    }

    /**
     * Hash a string using SHA-256
     */
    private String hashString(String input) {
        if (input == null) return null;
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return hexString.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 not available", e);
        }
    }

    /**
     * Map Order entity to DTO
     */
    private OrderDto mapToDto(Order order) {
        return OrderDto.builder()
                .id(order.getId())
                .vendorId(order.getVendorId())
                .vendorBusinessName(order.getVendor() != null ? order.getVendor().getBusinessName() : null)
                .status(order.getStatus().name())
                .amount(order.getAmount())
                .orderCode(order.getOrderCode())
                .token(order.getToken())
                .paymentSessionId(order.getPaymentSessionId())
                .gatewayRef(order.getGatewayRef())
                .createdAt(order.getCreatedAt())
                .expiresAt(order.getExpiresAt())
                .escalateAt(order.getEscalateAt())
                .paidAt(order.getPaidAt())
                .items(order.getItems())
                .servedAt(order.getServedAt())
                .pickupCode(order.getPickupCode())
                .customAmount(order.isCustomAmount())
                .tokenDate(order.getTokenDate())
                .build();
    }

    private void notifyVendorAfterCommit(Order order) {
        String destination = "/topic/vendor/" + order.getVendorId();
        OrderDto update = mapToDto(order);
        Runnable publish = () -> messagingTemplate.convertAndSend(destination, update);
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            publish.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                publish.run();
            }
        });
    }
}
