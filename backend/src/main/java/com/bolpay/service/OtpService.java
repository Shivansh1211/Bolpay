package com.bolpay.service;

import com.bolpay.entity.OtpSession;
import com.bolpay.repository.OtpSessionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class OtpService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private final OtpSessionRepository repository;
    public record Challenge(String challengeId, String code) {}

    @Transactional
    public Challenge issue(String phone) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String id = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        String code = String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000));
        repository.save(OtpSession.builder().phoneNumber(phone).challengeId(id)
                .otpCode(hash(code)).expiresAt(LocalDateTime.now().plusMinutes(5)).build());
        return new Challenge(id, code);
    }

    @Transactional
    public boolean verify(String phone, String challenge, String code) {
        if (challenge == null || challenge.length() != 43 || code == null) return false;
        OtpSession session = repository.findChallengeForUpdate(challenge, phone).orElse(null);
        if (session == null || session.getUsedAt() != null) return false;
        LocalDateTime now = LocalDateTime.now();
        if (!session.getExpiresAt().isAfter(now)) throw new OtpExpiredException();
        if (session.getAttempts() >= 5) throw new OtpAttemptLimitException("Too many incorrect codes");
        if (!MessageDigest.isEqual(hash(code).getBytes(StandardCharsets.US_ASCII),
                session.getOtpCode().getBytes(StandardCharsets.US_ASCII))) {
            session.setAttempts(session.getAttempts() + 1);
            repository.save(session);
            return false;
        }
        session.setUsedAt(now);
        repository.save(session);
        return true;
    }

    @Scheduled(fixedRate = 3600000)
    @Transactional
    public void cleanupExpiredSessions() {
        repository.deleteByExpiresAtBefore(LocalDateTime.now().minusHours(1));
    }

    private static String hash(String code) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(code.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }
}
