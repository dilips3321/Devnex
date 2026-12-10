package com.devnex.server.web;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.devnex.server.dto.WorkspacePayload;
import com.devnex.server.dto.WorkspaceSnapshot;
import com.devnex.server.service.AuthService;
import com.devnex.server.service.WorkspaceService;

@RestController
@RequestMapping("/api/workspace")
public class WorkspaceController {

	private final WorkspaceService workspace;
	private final AuthService auth;

	public WorkspaceController(WorkspaceService workspace, AuthService auth) {
		this.workspace = workspace;
		this.auth = auth;
	}

	@GetMapping
	public WorkspaceSnapshot get(@RequestHeader(value = "Authorization", required = false) String authorization) {
		String userId = auth.requireUser(AuthController.bearer(authorization)).getId();
		return workspace.snapshot(userId);
	}

	@PutMapping
	public Map<String, Object> replace(@RequestHeader(value = "Authorization", required = false) String authorization,
			@RequestBody WorkspacePayload payload) {
		String userId = auth.requireUser(AuthController.bearer(authorization)).getId();
		return workspace.replaceWorkspace(userId, payload);
	}
}
