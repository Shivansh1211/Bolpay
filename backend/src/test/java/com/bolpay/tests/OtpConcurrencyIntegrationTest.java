package com.bolpay.tests;

import com.bolpay.service.OtpService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class OtpConcurrencyIntegrationTest {
    @Autowired OtpService otpService;

    @Test
    void concurrentVerificationConsumesCodeOnce() throws Exception {
        String phone = "90000" + String.format("%05d", ThreadLocalRandom.current().nextInt(100000));
        var challenge = otpService.issue(phone);
        CountDownLatch start = new CountDownLatch(1);
        var executor = Executors.newFixedThreadPool(2);
        try {
            var first = executor.submit(() -> { start.await(); return otpService.verify(phone, challenge.challengeId(), challenge.code()); });
            var second = executor.submit(() -> { start.await(); return otpService.verify(phone, challenge.challengeId(), challenge.code()); });
            start.countDown();
            int successes = (first.get(15, TimeUnit.SECONDS) ? 1 : 0)
                    + (second.get(15, TimeUnit.SECONDS) ? 1 : 0);
            assertEquals(1, successes);
        } finally {
            executor.shutdownNow();
        }
    }
}
