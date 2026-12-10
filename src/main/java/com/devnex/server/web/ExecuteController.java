package com.devnex.server.web;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.devnex.server.dto.ExecuteRequest;
import com.devnex.server.service.RemoteExecutionService;

@RestController
@RequestMapping("/api/execute")
public class ExecuteController {

	private final RemoteExecutionService remote;

	public ExecuteController(RemoteExecutionService remote) {
		this.remote = remote;
	}

	@PostMapping
	public Map<String, Object> execute(@RequestBody ExecuteRequest request) {
		return remote.execute(request);
	}

	@GetMapping("/health")
	public Map<String, Object> health() {
		return remote.health();
	}
}
