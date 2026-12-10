package com.devnex.server.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class AuthRequests {
	public record RegisterRequest(
			@NotBlank @Size(min = 2, max = 60) String name,
			@NotBlank @Email @Size(max = 120) String email,
			@NotBlank @Size(min = 6, max = 72) String password) {}

	public record LoginRequest(
			@NotBlank @Email @Size(max = 120) String email,
			@NotBlank @Size(min = 6, max = 72) String password) {}

	public record AuthUser(String id, String name, String email) {}
	public record AuthResponse(AuthUser user, String message, String token) {}
}
