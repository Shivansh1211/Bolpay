package com.bolpay.tests;

import com.bolpay.config.DemoModeGuard;
import org.junit.jupiter.api.Test;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.StandardEnvironment;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class DemoModeGuardTest {
    @Test
    void localTestCannotRunInProductionOrSharedDemo() {
        var production = new StandardEnvironment();
        production.setActiveProfiles("local-test", "prod");
        assertThrows(IllegalStateException.class, () -> new DemoModeGuard(production));
        var shared = new StandardEnvironment();
        shared.setActiveProfiles("local-test");
        shared.getPropertySources().addFirst(new MapPropertySource("test", Map.of("bolpay.shared-demo", "true")));
        assertThrows(IllegalStateException.class, () -> new DemoModeGuard(shared));
    }

    @Test
    void productionRejectsDemoOtp() {
        var env = new StandardEnvironment();
        env.setActiveProfiles("prod");
        env.getPropertySources().addFirst(new MapPropertySource("test", Map.of("otp.demo-enabled", "true")));
        assertThrows(IllegalStateException.class, () -> new DemoModeGuard(env));
    }

    @Test
    void localDemoIsAllowed() {
        var env = new StandardEnvironment();
        env.setActiveProfiles("dev");
        env.getPropertySources().addFirst(new MapPropertySource("test", Map.of("otp.demo-enabled", "true")));
        assertDoesNotThrow(() -> new DemoModeGuard(env));
    }
}
