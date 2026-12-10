package com.devnex.server.service;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.devnex.server.dto.AuthRequests.AuthResponse;
import com.devnex.server.dto.AuthRequests.AuthUser;
import com.devnex.server.dto.AuthRequests.LoginRequest;
import com.devnex.server.dto.AuthRequests.RegisterRequest;
import com.devnex.server.model.AuthSession;
import com.devnex.server.model.User;
import com.devnex.server.repository.AuthSessionRepository;
import com.devnex.server.repository.UserRepository;

@Service
public class AuthService {
	private static final Duration SESSION_TTL = Duration.ofDays(30);

	private final UserRepository users;
	private final AuthSessionRepository sessions;
	private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

	public AuthService(UserRepository users, AuthSessionRepository sessions) {
		this.users = users;
		this.sessions = sessions;
	}

	public AuthResponse register(RegisterRequest request) {
		String name = safe(request.name());
		String email = normalizeEmail(request.email());
		String password = request.password() == null ? "" : request.password();

		if (name.length() < 2) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name must be at least 2 characters.");
		}
		if (password.length() < 6) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be at least 6 characters.");
		}
		if (users.existsByEmailIgnoreCase(email)) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
		}

		Instant now = Instant.now();
		User user = new User();
		user.setName(name);
		user.setEmail(email);
		user.setPasswordHash(encoder.encode(password));
		user.setCreatedAt(now);
		user.setUpdatedAt(now);
		User saved = users.save(user);
		AuthSession session = createSession(saved.getId(), now);
		return new AuthResponse(toAuthUser(saved), "Account created.", session.getToken());
	}

	public AuthResponse login(LoginRequest request) {
		String email = normalizeEmail(request.email());
		String password = request.password() == null ? "" : request.password();
		User user = users.findByEmailIgnoreCase(email)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password."));
		if (user.getPasswordHash() == null || !encoder.matches(password, user.getPasswordHash())) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
		}
		AuthSession session = createSession(user.getId(), Instant.now());
		return new AuthResponse(toAuthUser(user), "Signed in.", session.getToken());
	}

	public AuthUser me(String token) {
		User user = requireUser(token);
		return toAuthUser(user);
	}

	public void logout(String token) {
		String value = safe(token);
		if (value.isBlank()) return;
		sessions.findByToken(value).ifPresent(session -> sessions.deleteById(session.getId()));
	}

	public User requireUser(String token) {
		String value = safe(token);
		if (value.isBlank()) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in required.");
		}
		AuthSession session = sessions.findByToken(value)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Session expired. Please sign in again."));
		if (session.getExpiresAt() != null && session.getExpiresAt().isBefore(Instant.now())) {
			try { sessions.deleteById(session.getId()); } catch (RuntimeException ignored) {}
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Session expired. Please sign in again.");
		}
		return users.findById(session.getUserId())
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account not found. Please sign in again."));
	}

	public String optionalUserId(String token) {
		String value = safe(token);
		if (value.isBlank()) return null;
		try {
			return requireUser(value).getId();
		} catch (ResponseStatusException err) {
			return null;
		}
	}

	private AuthSession createSession(String userId, Instant now) {
		AuthSession session = new AuthSession();
		session.setToken(UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", ""));
		session.setUserId(userId);
		session.setCreatedAt(now);
		session.setExpiresAt(now.plus(SESSION_TTL));
		return sessions.save(session);
	}

	public AuthUser toAuthUser(User user) {
		return new AuthUser(user.getId(), user.getName(), user.getEmail());
	}

	private String normalizeEmail(String email) {
		String value = safe(email).toLowerCase(Locale.ROOT);
		if (value.isBlank() || !value.contains("@")) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid email is required.");
		}
		return value;
	}

	private String safe(String value) {
		return value == null ? "" : value.trim();
	}
}
