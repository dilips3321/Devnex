package com.devnex.server.web;

import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.devnex.server.dto.AuthRequests.AuthResponse;
import com.devnex.server.dto.AuthRequests.AuthUser;
import com.devnex.server.dto.AuthRequests.LoginRequest;
import com.devnex.server.dto.AuthRequests.RegisterRequest;
import com.devnex.server.service.AuthService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
@Validated
public class AuthController {
	private final AuthService auth;

	public AuthController(AuthService auth) {
		this.auth = auth;
	}

	@PostMapping("/register")
	public AuthResponse register(@Valid @RequestBody RegisterRequest request) {
		return auth.register(request);
	}

	@PostMapping("/login")
	public AuthResponse login(@Valid @RequestBody LoginRequest request) {
		return auth.login(request);
	}

	@GetMapping("/me")
	public AuthUser me(@RequestHeader(value = "Authorization", required = false) String authorization) {
		return auth.me(bearer(authorization));
	}

	@PostMapping("/logout")
	public java.util.Map<String, Object> logout(@RequestHeader(value = "Authorization", required = false) String authorization) {
		auth.logout(bearer(authorization));
		return java.util.Map.of("ok", true);
	}

	public static String bearer(String authorization) {
		if (authorization == null) return "";
		String value = authorization.trim();
		if (value.toLowerCase().startsWith("bearer ")) return value.substring(7).trim();
		return value;
	}
}
