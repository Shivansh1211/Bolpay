package com.bolpay.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.LocalDate;
import java.util.List;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * Order entity representing a payment order
 */
@Entity
@Table(name = "orders")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Order {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vendor_id", nullable = false)
    private Vendor vendor;

    @Column(name = "vendor_id", insertable = false, updatable = false)
    private Long vendorId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private OrderStatus status;

    @Column(name = "amount", nullable = false, precision = 10, scale = 2)
    private BigDecimal amount;

    @Column(name = "order_code", nullable = false, unique = true, length = 20)
    private String orderCode;

    @Column(name = "token", nullable = false, length = 5)
    private String token; // Four digits for new orders; older tokens remain readable.

    @Column(name = "token_date")
    private LocalDate tokenDate;

    @Column(name = "pickup_code", length = 6)
    private String pickupCode;

    @Column(name = "customer_key_hash", length = 64)
    private String customerKeyHash;

    @Column(name = "custom_amount", nullable = false)
    private boolean customAmount;

    @Column(name = "payment_session_id", length = 100)
    private String paymentSessionId;

    @Column(name = "gateway_ref", length = 100)
    private String gatewayRef;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;

    @Column(name = "escalate_at")
    private LocalDateTime escalateAt;

    @Column(name = "paid_at")
    private LocalDateTime paidAt;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "items", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private List<String> items = List.of();

    @Column(name = "served_at")
    private LocalDateTime servedAt;

    @Column(name = "device_fingerprint_hash", length = 64)
    private String deviceFingerprintHash;

    @Column(name = "payer_hash", length = 64)
    private String payerHash;

    @Column(name = "upi_intent_link", columnDefinition = "TEXT")
    private String upiIntentLink;

    public enum OrderStatus {
        PENDING,
        PAID,
        EXPIRED,
        FLAGGED,
        LATE_PAID, // Payment received after expiry
        CASH
    }
}
