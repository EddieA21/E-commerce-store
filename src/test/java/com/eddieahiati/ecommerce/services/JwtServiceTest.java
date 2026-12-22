package com.eddieahiati.ecommerce.services;

import com.eddieahiati.ecommerce.entities.Role;
import com.eddieahiati.ecommerce.entities.User;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JwtServiceTest {
    @Test
    void rejectsMissingOrShortSigningSecret() {
        var exception = assertThrows(IllegalStateException.class, () -> new JwtService(""));

        assertTrue(exception.getMessage().contains("JWT_SECRET"));
        assertThrows(IllegalStateException.class, () -> new JwtService("too-short"));
    }

    @Test
    void signsAndValidatesTokensWithA256BitSecret() {
        var jwtService = new JwtService("12345678901234567890123456789012");
        var user = new User();
        user.setId(42L);
        user.setName("Test User");
        user.setEmail("test@example.com");
        user.setRole(Role.USER);

        var token = jwtService.generateAccessToken(user);

        assertTrue(jwtService.validateToken(token));
        assertEquals(42L, jwtService.getUserIdFromToken(token));
    }
}