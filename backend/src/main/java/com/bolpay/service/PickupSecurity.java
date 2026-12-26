package com.bolpay.service;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;

public final class PickupSecurity {
    private static final SecureRandom RANDOM = new SecureRandom();
    private PickupSecurity() {}
    public record Credential(String code, String customerKey, String keyHash) {}

    public static Credential issue() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String key = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        return new Credential(String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000)), key, hash(key));
    }

    private static String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }

    public static boolean matches(String key, String expectedHash) {
        if (key == null || key.length() > 100 || expectedHash == null) return false;
        return MessageDigest.isEqual(hash(key).getBytes(StandardCharsets.US_ASCII),
                expectedHash.getBytes(StandardCharsets.US_ASCII));
    }

    public static boolean codeMatches(String supplied, String expected) {
        return supplied != null && expected != null && supplied.length() == 6
                && MessageDigest.isEqual(supplied.getBytes(StandardCharsets.UTF_8),
                        expected.getBytes(StandardCharsets.UTF_8));
    }
}
