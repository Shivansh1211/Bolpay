package com.bolpay.tests;

import com.bolpay.config.JwtAuthenticationFilter;
import com.bolpay.service.AuthService;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;

class VendorTokenScopeTest {
    private final AuthService auth = new AuthService(null, null, null);

    VendorTokenScopeTest() {
        ReflectionTestUtils.setField(auth, "jwtSecret", "test-only-secret-0123456789012345678901234567890123456789");
        ReflectionTestUtils.setField(auth, "jwtExpirationMs", 60000L);
    }

    @Test
    void registrationProofDoesNotAuthenticateVendorRequests() throws Exception {
        var request = new MockHttpServletRequest("GET", "/api/vendor/board");
        request.addHeader("Authorization", "Bearer " + auth.generateOtpProofToken("9000001234"));
        SecurityContextHolder.clearContext();
        try {
            new JwtAuthenticationFilter(auth).doFilter(request, new MockHttpServletResponse(),
                    (req, res) -> assertNull(SecurityContextHolder.getContext().getAuthentication()));
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void vendorTokenStillAuthenticates() throws Exception {
        var request = new MockHttpServletRequest("GET", "/api/vendor/board");
        request.addHeader("Authorization", "Bearer " + auth.generateToken("9000001234", 1L));
        SecurityContextHolder.clearContext();
        try {
            new JwtAuthenticationFilter(auth).doFilter(request, new MockHttpServletResponse(),
                    (req, res) -> assertNotNull(SecurityContextHolder.getContext().getAuthentication()));
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
