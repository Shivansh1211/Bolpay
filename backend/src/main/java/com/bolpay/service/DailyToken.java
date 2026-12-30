package com.bolpay.service;

final class DailyToken {
    static final int CAPACITY = 9000;

    private DailyToken() {}

    static String fromSequence(int sequence) {
        if (sequence < 1 || sequence > CAPACITY) {
            throw new IllegalStateException("Daily token capacity exhausted");
        }
        return Integer.toString(999 + sequence);
    }
}
