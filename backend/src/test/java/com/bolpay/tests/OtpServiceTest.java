package com.bolpay.tests;

import com.bolpay.entity.OtpSession;
import com.bolpay.repository.OtpSessionRepository;
import com.bolpay.service.OtpService;
import com.bolpay.service.OtpExpiredException;
import com.bolpay.service.OtpAttemptLimitException;
import org.junit.jupiter.api.Test;
import java.time.LocalDateTime;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class OtpServiceTest {
    @Test void challengesAreIndependentAndSingleUse() {
        var repository = mock(OtpSessionRepository.class);
        Map<String, OtpSession> sessions = new HashMap<>();
        when(repository.save(any())).thenAnswer(call -> {
            OtpSession session = call.getArgument(0);
            sessions.put(session.getChallengeId(), session);
            return session;
        });
        when(repository.findChallengeForUpdate(anyString(), anyString())).thenAnswer(call -> {
            OtpSession session = sessions.get(call.getArgument(0));
            return Optional.ofNullable(session).filter(s -> s.getPhoneNumber().equals(call.getArgument(1)));
        });
        var service = new OtpService(repository);
        var first = service.issue("9000001234");
        var second = service.issue("9000001234");
        assertNotEquals(first.challengeId(), second.challengeId());
        assertEquals(64, sessions.get(first.challengeId()).getOtpCode().length());
        for (int i = 0; i < 5; i++) assertFalse(service.verify("9000001234", second.challengeId(), "not-a-code"));
        assertThrows(OtpAttemptLimitException.class, () -> service.verify("9000001234", second.challengeId(), second.code()));
        assertTrue(service.verify("9000001234", first.challengeId(), first.code()));
        assertFalse(service.verify("9000001234", first.challengeId(), first.code()));
    }

    @Test void expiredChallengeIsRejected() {
        var repository = mock(OtpSessionRepository.class);
        String id = "x".repeat(43);
        var expired = OtpSession.builder().challengeId(id).phoneNumber("9000001235")
                .otpCode("0".repeat(64)).expiresAt(LocalDateTime.now().minusSeconds(1)).build();
        when(repository.findChallengeForUpdate(id, "9000001235")).thenReturn(Optional.of(expired));
        assertThrows(OtpExpiredException.class, () -> new OtpService(repository).verify("9000001235", id, "123456"));
    }
}
