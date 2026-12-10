package com.devnex.server.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.devnex.server.model.WorkspaceSettings;
import com.devnex.server.service.AuthService;
import com.devnex.server.service.WorkspaceService;

@RestController
@RequestMapping("/api/settings")
public class SettingsController {

	private final WorkspaceService workspace;
	private final AuthService auth;

	public SettingsController(WorkspaceService workspace, AuthService auth) {
		this.workspace = workspace;
		this.auth = auth;
	}

	private String uid(String authorization) { return auth.requireUser(AuthController.bearer(authorization)).getId(); }

	@GetMapping
	public WorkspaceSettings get(@RequestHeader(value = "Authorization", required = false) String authorization) {
		return workspace.getSettings(uid(authorization));
	}

	@PutMapping
	public WorkspaceSettings save(@RequestHeader(value = "Authorization", required = false) String authorization, @RequestBody WorkspaceSettings settings) {
		return workspace.saveSettings(uid(authorization), settings);
	}
}
