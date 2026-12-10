package com.devnex.server.web;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.devnex.server.model.Project;
import com.devnex.server.service.AuthService;
import com.devnex.server.service.WorkspaceService;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

	private final WorkspaceService workspace;
	private final AuthService auth;

	public ProjectController(WorkspaceService workspace, AuthService auth) {
		this.workspace = workspace;
		this.auth = auth;
	}

	private String uid(String authorization) { return auth.requireUser(AuthController.bearer(authorization)).getId(); }

	@GetMapping
	public List<Project> list(@RequestHeader(value = "Authorization", required = false) String authorization) {
		return workspace.listProjects(uid(authorization));
	}

	@GetMapping("/{id}")
	public Project get(@RequestHeader(value = "Authorization", required = false) String authorization, @PathVariable String id) {
		Project p = workspace.getProject(id);
		String userId = uid(authorization);
		if (p.getOwnerId() == null || !p.getOwnerId().equals(userId)) throw new com.devnex.server.web.ApiException(org.springframework.http.HttpStatus.NOT_FOUND, "Project not found: " + id);
		return p;
	}

	@PostMapping
	public Project create(@RequestHeader(value = "Authorization", required = false) String authorization, @RequestBody Project project) {
		project.setOwnerId(uid(authorization));
		return workspace.saveProject(project);
	}

	@PutMapping("/{id}")
	public Project update(@RequestHeader(value = "Authorization", required = false) String authorization, @PathVariable String id, @RequestBody Project project) {
		project.setId(id);
		project.setOwnerId(uid(authorization));
		return workspace.saveProject(project);
	}

	@DeleteMapping("/{id}")
	public Map<String, Object> delete(@RequestHeader(value = "Authorization", required = false) String authorization, @PathVariable String id) {
		get(authorization, id); // ownership check
		workspace.deleteProject(id);
		return Map.of("deleted", true, "id", id);
	}

	@DeleteMapping
	public Map<String, Object> clear(@RequestHeader(value = "Authorization", required = false) String authorization) {
		String userId = uid(authorization);
		int count = 0;
		for (Project p : workspace.listProjects(userId)) { workspace.deleteProject(p.getId()); count++; }
		return Map.of("deleted", count);
	}
}
