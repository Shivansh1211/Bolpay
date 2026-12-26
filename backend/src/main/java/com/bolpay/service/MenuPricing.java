package com.bolpay.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

public final class MenuPricing {
    private MenuPricing() {}

    public record Item(String id, String name, BigDecimal price, boolean soldOut) {}
    public record Quote(BigDecimal total, List<String> items) {}

    public static List<Item> validate(List<Item> menu) {
        if (menu == null || menu.size() > 100) throw new IllegalArgumentException("Invalid menu");
        Set<String> ids = new HashSet<>();
        for (Item item : menu) {
            if (item == null || item.id() == null || !item.id().matches("[a-zA-Z0-9_-]{1,40}")
                    || !ids.add(item.id()) || item.name() == null || item.name().isBlank()
                    || item.name().length() > 80 || item.price() == null
                    || item.price().compareTo(BigDecimal.ONE) < 0
                    || item.price().compareTo(new BigDecimal("100000")) > 0
                    || item.price().stripTrailingZeros().scale() > 2) {
                throw new IllegalArgumentException("Invalid menu item");
            }
        }
        return List.copyOf(menu);
    }

    public static Quote quote(List<Item> menu, Map<String, Integer> quantities) {
        validate(menu);
        if (quantities == null || quantities.isEmpty() || quantities.size() > 30)
            throw new IllegalArgumentException("Select menu items");
        Map<String, Item> byId = new HashMap<>();
        menu.forEach(item -> byId.put(item.id(), item));
        BigDecimal total = BigDecimal.ZERO;
        List<String> labels = new ArrayList<>();
        for (var entry : quantities.entrySet()) {
            Item item = byId.get(entry.getKey());
            Integer count = entry.getValue();
            if (item == null || item.soldOut() || count == null || count < 1 || count > 20)
                throw new IllegalArgumentException("Item unavailable or quantity invalid");
            total = total.add(item.price().multiply(BigDecimal.valueOf(count)));
            labels.add(count + " × " + item.name());
        }
        if (total.compareTo(new BigDecimal("99999999.99")) > 0)
            throw new IllegalArgumentException("Order total too large");
        return new Quote(total.setScale(2, RoundingMode.UNNECESSARY), List.copyOf(labels));
    }
}
