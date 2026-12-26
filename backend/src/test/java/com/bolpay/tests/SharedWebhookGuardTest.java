package com.bolpay.tests;

import com.bolpay.controller.WebhookController;
import com.bolpay.gateway.PaymentGateway;
import com.bolpay.service.WebhookProcessingService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SharedWebhookGuardTest {
    @Test
    void sharedSimulationRejectsEvenSignedMockEvents() {
        var gateway = mock(PaymentGateway.class);
        var processing = mock(WebhookProcessingService.class);
        var controller = new WebhookController(gateway, processing, new ObjectMapper());
        ReflectionTestUtils.setField(controller, "sharedDemo", true);
        var response = controller.handlePaymentWebhook("{}", "signature", "123");
        assertEquals(403, response.getStatusCode().value());
        verifyNoInteractions(gateway, processing);
    }
}
