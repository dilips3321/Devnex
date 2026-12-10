package com.devnex.server.web;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.devnex.server.service.MongoStatus;
import com.devnex.server.service.RemoteExecutionService;

@RestController
@RequestMapping("/api")
public class HealthController {

	private final MongoStatus mongo;
	private final RemoteExecutionService remote;

	public HealthController(MongoStatus mongo, RemoteExecutionService remote) {
		this.mongo = mongo;
		this.remote = remote;
	}

	@GetMapping("/health")
	public Map<String, Object> health() {
		boolean databaseUp = mongo.up();
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("status", "ok");
		out.put("service", "devnex-server");
		out.put("version", "1.0.0");
		out.put("database", databaseUp ? "mongodb" : "unavailable");
		out.put("databaseUp", databaseUp);
		out.put("databaseMessage", databaseUp ? "MongoDB is reachable." : mongo.message());
		out.put("executionProxy", remote.health());
		out.put("time", Instant.now().toString());
		return out;
	}
}
