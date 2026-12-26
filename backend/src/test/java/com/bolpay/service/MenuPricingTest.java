package com.bolpay.service;

import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class MenuPricingTest {
    private final List<MenuPricing.Item> menu = List.of(
            new MenuPricing.Item("tea", "Tea", new BigDecimal("20.00"), false),
            new MenuPricing.Item("samosa", "Samosa", new BigDecimal("15.00"), true));

    @Test void calculatesFromVendorPrices() {
        var quote = MenuPricing.quote(menu, Map.of("tea", 3));
        assertEquals(0, new BigDecimal("60.00").compareTo(quote.total()));
        assertEquals(List.of("3 × Tea"), quote.items());
    }
    @Test void rejectsSoldOutUnknownAndInvalidQuantities() {
        assertThrows(IllegalArgumentException.class, () -> MenuPricing.quote(menu, Map.of("samosa", 1)));
        assertThrows(IllegalArgumentException.class, () -> MenuPricing.quote(menu, Map.of("other", 1)));
        assertThrows(IllegalArgumentException.class, () -> MenuPricing.quote(menu, Map.of("tea", 0)));
        assertThrows(IllegalArgumentException.class, () -> MenuPricing.quote(menu, Map.of("tea", 1000)));
    }
}
