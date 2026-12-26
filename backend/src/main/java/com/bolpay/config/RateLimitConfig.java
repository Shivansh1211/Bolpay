package com.bolpay.config;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;

/**
 * Rate limiting configuration using Bucket4j
 * Limits OTP and order creation requests per IP address
 */
@Component
public class RateLimitConfig implements HandlerInterceptor {

    private final Map<String, Bucket> ipBuckets = new ConcurrentHashMap<>();
    private final boolean localTest;

    public RateLimitConfig(Environment environment) {
        this.localTest = environment.matchesProfiles("local-test");
    }

    @Value("${security.trusted-proxies:}")
    private String trustedProxies;
    
    // OTP: 5 requests per hour per IP
    private static final int OTP_LIMIT = 5;
    private static final Duration OTP_DURATION = Duration.ofHours(1);
    
    // Order creation: 20 requests per minute per IP
    private static final int ORDER_LIMIT = 20;
    private static final Duration ORDER_DURATION = Duration.ofMinutes(1);
    private static final int SCAN_LIMIT = 30;
    private static final Duration SCAN_DURATION = Duration.ofMinutes(1);

    private Bucket resolveBucket(String key, int limit, Duration duration) {
        return ipBuckets.computeIfAbsent(key, k -> {
            Bandwidth limitBandwidth = Bandwidth.classic(limit, Refill.greedy(limit, duration));
            return Bucket.builder().addLimit(limitBandwidth).build();
        });
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        String ip = getClientIp(request);
        String path = request.getRequestURI();
        
        Bucket bucket = null;
        
        if (path.contains("/auth/send-otp")) {
            bucket = resolveBucket("otp:" + ip, localTest ? 30 : OTP_LIMIT, OTP_DURATION);
        } else if (path.contains("/auth/verify-otp")) {
            bucket = resolveBucket("otp-verify:" + ip, localTest ? 100 : 20, Duration.ofHours(1));
        } else if (path.contains("/orders/create")) {
            bucket = resolveBucket("order:" + ip, localTest ? 100 : ORDER_LIMIT, ORDER_DURATION);
        } else if (path.startsWith("/api/public/scan/")) {
            bucket = resolveBucket("scan:" + ip, SCAN_LIMIT, SCAN_DURATION);
        }
        
        if (bucket != null) {
            if (bucket.tryConsume(1)) {
                return true;
            } else {
                response.setStatus(429); // Too Many Requests
                response.getWriter().write("{\"error\":\"Rate limit exceeded\"}");
                return false;
            }
        }
        
        return true;
    }

    private String getClientIp(HttpServletRequest request) {
        String directPeer = request.getRemoteAddr();
        String ip = directPeer;
        boolean trustedProxy = trustedProxies != null && java.util.Arrays.stream(trustedProxies.split(","))
                .map(String::trim).anyMatch(proxy -> proxy.equals(directPeer));
        if (trustedProxy) {
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) ip = forwarded.split(",")[0].trim();
        }
        // Handle multiple IPs in X-Forwarded-For
        if (ip != null && ip.contains(",")) {
            ip = ip.split(",")[0].trim();
        }
        return ip;
    }
}
