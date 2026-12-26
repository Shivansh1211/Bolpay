package com.bolpay.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;

public final class MenuCatalog {
    private static final ObjectMapper JSON = new ObjectMapper();
    private MenuCatalog() {}

    public static List<MenuPricing.Item> read(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        try {
            JsonNode array = JSON.readTree(raw);
            if (!array.isArray()) throw new IllegalArgumentException("Menu must be an array");
            List<MenuPricing.Item> items = new ArrayList<>();
            for (JsonNode node : array) {
                // Older menus had only name and price. Stable IDs are assigned by position.
                String id = node.path("id").asText("item-" + items.size());
                items.add(new MenuPricing.Item(id, node.path("name").asText(null),
                        node.path("price").decimalValue(), node.path("soldOut").asBoolean(false)));
            }
            return MenuPricing.validate(items);
        } catch (Exception ex) {
            throw new IllegalArgumentException("Invalid menu", ex);
        }
    }

    public static String write(List<MenuPricing.Item> items) {
        try { return JSON.writeValueAsString(MenuPricing.validate(items)); }
        catch (Exception ex) { throw new IllegalArgumentException("Invalid menu", ex); }
    }
}
