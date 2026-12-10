package com.devnex.server.repository;

import java.util.Optional;

import org.springframework.data.mongodb.repository.MongoRepository;

import com.devnex.server.model.AuthSession;

public interface AuthSessionRepository extends MongoRepository<AuthSession, String> {
	Optional<AuthSession> findByToken(String token);
	void deleteByUserId(String userId);
}
