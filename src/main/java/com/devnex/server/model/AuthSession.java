package com.devnex.server.model;

import java.time.Instant;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "sessions")
public class AuthSession {
	@Id
	private String id;
	@Indexed(unique = true)
	private String token;
	@Indexed
	private String userId;
	private Instant createdAt;
	private Instant expiresAt;

	public String getId() { return id; }
	public void setId(String id) { this.id = id; }
	public String getToken() { return token; }
	public void setToken(String token) { this.token = token; }
	public String getUserId() { return userId; }
	public void setUserId(String userId) { this.userId = userId; }
	public Instant getCreatedAt() { return createdAt; }
	public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
	public Instant getExpiresAt() { return expiresAt; }
	public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
}
