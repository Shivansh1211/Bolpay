package com.bolpay.service;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PickupSecurityTest {
    @Test void keysAndCodesAreRandomAndVerified() {
        var first = PickupSecurity.issue();
        var second = PickupSecurity.issue();
        assertNotEquals(first.customerKey(), second.customerKey());
        assertTrue(first.code().matches("\\d{6}"));
        assertTrue(PickupSecurity.matches(first.customerKey(), first.keyHash()));
        assertFalse(PickupSecurity.matches(second.customerKey(), first.keyHash()));
        assertFalse(PickupSecurity.matches(null, first.keyHash()));
    }
}
