package com.devnex.server.web;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.devnex.server.model.Execution;
import com.devnex.server.repository.ExecutionRepository;
import com.devnex.server.service.AuthService;
import com.devnex.server.service.WorkspaceService;

@RestController
@RequestMapping("/api/executions")
public class ExecutionController {

	private final WorkspaceService workspace;
	private final AuthService auth;
	private final ExecutionRepository executions;

	public ExecutionController(WorkspaceService workspace, AuthService auth, ExecutionRepository executions) {
		this.workspace = workspace;
		this.auth = auth;
		this.executions = executions;
	}

	private String uid(String authorization) { return auth.requireUser(AuthController.bearer(authorization)).getId(); }

	@GetMapping
	public List<Execution> list(@RequestHeader(value = "Authorization", required = false) String authorization, @RequestParam(defaultValue = "200") int limit) {
		return workspace.listExecutions(uid(authorization), limit);
	}

	@PostMapping
	public Execution create(@RequestHeader(value = "Authorization", required = false) String authorization, @RequestBody Execution execution) {
		execution.setOwnerId(uid(authorization));
		return workspace.addExecution(execution);
	}

	@DeleteMapping
	public Map<String, Object> clear(@RequestHeader(value = "Authorization", required = false) String authorization) {
		String userId = uid(authorization);
		List<Execution> mine = workspace.listExecutions(userId, 200);
		for (Execution e : mine) {
			executions.deleteById(e.getId());
		}
		return Map.of("deleted", mine.size());
	}
}
