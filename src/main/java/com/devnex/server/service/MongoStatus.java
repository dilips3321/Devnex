package com.devnex.server.service;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

@Component
public class MongoStatus {

	private final MongoTemplate mongoTemplate;

	public MongoStatus(MongoTemplate mongoTemplate) {
		this.mongoTemplate = mongoTemplate;
	}

	public boolean up() {
		try {
			Document result = mongoTemplate.getDb().runCommand(new Document("ping", 1));
			return result != null;
		} catch (RuntimeException err) {
			return false;
		}
	}

	public String message() {
		try {
			mongoTemplate.getDb().runCommand(new Document("ping", 1));
			return "MongoDB is reachable.";
		} catch (RuntimeException err) {
			return err.getMessage() == null ? err.getClass().getSimpleName() : err.getMessage();
		}
	}
}
