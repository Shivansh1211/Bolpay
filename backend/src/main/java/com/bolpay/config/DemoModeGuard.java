package com.bolpay.config;

import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
public class DemoModeGuard {
    public DemoModeGuard(Environment environment) {
        boolean production = environment.matchesProfiles("prod", "production");
        boolean demo = environment.getProperty("otp.demo-enabled", Boolean.class, false);
        if (production && demo) {
            throw new IllegalStateException("Demo OTP must be disabled in production");
        }
    }
}
