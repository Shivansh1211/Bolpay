package com.bolpay.config;

import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
public class DemoModeGuard {
    public DemoModeGuard(Environment environment) {
        boolean production = environment.matchesProfiles("prod", "production");
        boolean demo = environment.getProperty("otp.demo-enabled", Boolean.class, false);
        boolean shared = environment.getProperty("bolpay.shared-demo", Boolean.class, false);
        boolean lab = environment.getProperty("fraud-lab.enabled", Boolean.class, false);
        if (environment.matchesProfiles("local-test") && (production || shared)) {
            throw new IllegalStateException("Local test profile cannot run in production or shared demos");
        }
        if (shared && (demo || lab)) {
            throw new IllegalStateException("Shared demos must disable exposed OTP and the fraud lab");
        }
        if (lab && (!"mock".equalsIgnoreCase(environment.getProperty("payment.gateway", "mock"))
                || environment.getProperty("fraud-lab.control-key", "").isBlank())) {
            throw new IllegalStateException("Fraud lab requires the mock gateway and a control key");
        }
        if (production && demo) {
            throw new IllegalStateException("Demo OTP must be disabled in production");
        }
        if (production && environment.getProperty("fraud-lab.enabled", Boolean.class, false)) {
            throw new IllegalStateException("Fraud lab must be disabled in production");
        }
    }
}
