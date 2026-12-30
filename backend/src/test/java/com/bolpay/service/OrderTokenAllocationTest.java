package com.bolpay.service;

import org.junit.jupiter.api.Test;
import java.util.stream.IntStream;
import static org.junit.jupiter.api.Assertions.*;

class OrderTokenAllocationTest {
    @Test
    void coversExactlyFourDigitsWithoutReusingValues() {
        var tokens = IntStream.rangeClosed(1, DailyToken.CAPACITY)
                .mapToObj(DailyToken::fromSequence).toList();
        assertEquals("1000", tokens.get(0));
        assertEquals("9999", tokens.get(tokens.size() - 1));
        assertEquals(9000, tokens.stream().distinct().count());
        assertTrue(tokens.stream().allMatch(token -> token.matches("[1-9][0-9]{3}")));
    }

    @Test
    void rejectsExhaustedOrInvalidSequences() {
        assertThrows(IllegalStateException.class, () -> DailyToken.fromSequence(0));
        assertThrows(IllegalStateException.class, () -> DailyToken.fromSequence(9001));
    }
}
