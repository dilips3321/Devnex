package com.devnex.server.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import com.devnex.server.dto.WorkspacePayload;
import com.devnex.server.dto.WorkspaceSnapshot;
import com.devnex.server.model.Execution;
import com.devnex.server.model.Project;
import com.devnex.server.model.ProjectFile;
import com.devnex.server.model.WorkspaceSettings;
import com.devnex.server.repository.ExecutionRepository;
import com.devnex.server.repository.ProjectRepository;
import com.devnex.server.repository.SettingsRepository;
import com.devnex.server.web.ApiException;

@Service
public class WorkspaceService {

	private static final int MAX_EXECUTIONS = 200;
	private static final int MAX_OUTPUT = 12000;
	private static final int MAX_CODE = 40000;

	private final ProjectRepository projects;
	private final ExecutionRepository executions;
	private final SettingsRepository settings;

	public WorkspaceService(ProjectRepository projects, ExecutionRepository executions, SettingsRepository settings) {
		this.projects = projects;
		this.executions = executions;
		this.settings = settings;
	}

	public List<Project> listProjects() {
		return projects.findAll(Sort.by(Sort.Direction.DESC, "updatedAt"));
	}

	public List<Project> listProjects(String ownerId) {
		List<Project> all = listProjects();
		List<Project> out = new ArrayList<>();
		for (Project p : all) if (ownerId != null && ownerId.equals(p.getOwnerId())) out.add(p);
		return out;
	}

	public Project getProject(String id) {
		return projects.findById(id)
				.orElseThrow(() -> new ApiException(org.springframework.http.HttpStatus.NOT_FOUND, "Project not found: " + id));
	}

	public Project saveProject(Project project) {
		if (project == null) {
			throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Project payload is required.");
		}
		long now = System.currentTimeMillis();
		if (project.getId() == null || project.getId().isBlank()) {
			project.setId("proj_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
		}
		if (project.getCreatedAt() <= 0) {
			project.setCreatedAt(now);
		}
		project.setUpdatedAt(now);
		if (project.getName() == null || project.getName().isBlank()) {
			project.setName("Untitled Project");
		}
		if (project.getFiles() == null) {
			project.setFiles(new ArrayList<>());
		}
		return projects.save(project);
	}

	public void deleteProject(String id) {
		if (!projects.existsById(id)) {
			throw new ApiException(org.springframework.http.HttpStatus.NOT_FOUND, "Project not found: " + id);
		}
		projects.deleteById(id);
	}

	public Map<String, Object> clearProjects() {
		long count = projects.count();
		projects.deleteAll();
		return Map.of("deleted", count);
	}

	public List<Execution> listExecutions(int limit) {
		int max = Math.max(1, Math.min(MAX_EXECUTIONS, limit));
		List<Execution> all = executions.findAll(Sort.by(Sort.Direction.DESC, "timestamp"));
		return all.size() > max ? new ArrayList<>(all.subList(0, max)) : all;
	}

	public List<Execution> listExecutions(String ownerId, int limit) {
		int max = Math.max(1, Math.min(MAX_EXECUTIONS, limit));
		List<Execution> all = executions.findAll(Sort.by(Sort.Direction.DESC, "timestamp"));
		List<Execution> out = new ArrayList<>();
		for (Execution e : all) {
			if (ownerId != null && ownerId.equals(e.getOwnerId())) out.add(e);
			if (out.size() >= max) break;
		}
		return out;
	}

	public Execution addExecution(Execution execution) {
		if (execution == null) {
			throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Execution payload is required.");
		}
		if (execution.getId() == null || execution.getId().isBlank()) {
			execution.setId("run_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
		}
		if (execution.getTimestamp() <= 0) {
			execution.setTimestamp(System.currentTimeMillis());
		}
		truncate(execution);
		Execution saved = executions.save(execution);
		pruneExecutions();
		return saved;
	}

	public Map<String, Object> clearExecutions() {
		long count = executions.count();
		executions.deleteAll();
		return Map.of("deleted", count);
	}

	public WorkspaceSettings getSettings() {
		return settings.findById(WorkspaceSettings.WORKSPACE_ID).orElseGet(() -> {
			WorkspaceSettings empty = new WorkspaceSettings();
			empty.setId(WorkspaceSettings.WORKSPACE_ID);
			return empty;
		});
	}

	public WorkspaceSettings getSettings(String ownerId) {
		String key = (ownerId == null || ownerId.isBlank()) ? WorkspaceSettings.WORKSPACE_ID : ("workspace_" + ownerId);
		return settings.findById(key).orElseGet(() -> {
			WorkspaceSettings empty = new WorkspaceSettings();
			empty.setId(key);
			empty.setOwnerId(ownerId);
			return empty;
		});
	}

	public WorkspaceSettings saveSettings(WorkspaceSettings next) {
		WorkspaceSettings stored = next == null ? new WorkspaceSettings() : next;
		stored.setId(WorkspaceSettings.WORKSPACE_ID);
		stored.setUpdatedAt(System.currentTimeMillis());
		return settings.save(stored);
	}

	public WorkspaceSettings saveSettings(String ownerId, WorkspaceSettings next) {
		WorkspaceSettings stored = next == null ? new WorkspaceSettings() : next;
		String key = (ownerId == null || ownerId.isBlank()) ? WorkspaceSettings.WORKSPACE_ID : ("workspace_" + ownerId);
		stored.setId(key);
		stored.setOwnerId(ownerId);
		stored.setUpdatedAt(System.currentTimeMillis());
		return settings.save(stored);
	}

	public WorkspaceSnapshot snapshot() {
		return new WorkspaceSnapshot(listProjects(), listExecutions(MAX_EXECUTIONS), getSettings(),
				System.currentTimeMillis());
	}

	public WorkspaceSnapshot snapshot(String ownerId) {
		return new WorkspaceSnapshot(listProjects(ownerId), listExecutions(ownerId, MAX_EXECUTIONS), getSettings(ownerId),
				System.currentTimeMillis());
	}

	public Map<String, Object> replaceWorkspace(WorkspacePayload payload) {
		if (payload == null) {
			throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Workspace payload is required.");
		}
		long now = System.currentTimeMillis();
		List<Project> incomingProjects = dedupeProjects(payload.projects(), now);
		List<Execution> incomingExecutions = dedupeExecutions(payload.executions());

		Set<String> projectIds = new LinkedHashSet<>();
		for (Project project : incomingProjects) {
			projectIds.add(project.getId());
		}
		List<Project> existingProjects = projects.findAll();
		for (Project existing : existingProjects) {
			if (!projectIds.contains(existing.getId())) {
				projects.deleteById(existing.getId());
			}
		}
		if (!incomingProjects.isEmpty()) {
			projects.saveAll(incomingProjects);
		}

		Set<String> executionIds = new LinkedHashSet<>();
		for (Execution execution : incomingExecutions) {
			executionIds.add(execution.getId());
		}
		List<Execution> existingExecutions = executions.findAll();
		for (Execution existing : existingExecutions) {
			if (!executionIds.contains(existing.getId())) {
				executions.deleteById(existing.getId());
			}
		}
		if (!incomingExecutions.isEmpty()) {
			executions.saveAll(incomingExecutions);
		}

		if (payload.settings() != null) {
			saveSettings(payload.settings());
		}

		Map<String, Object> result = new LinkedHashMap<>();
		result.put("projects", incomingProjects.size());
		result.put("executions", incomingExecutions.size());
		result.put("syncedAt", now);
		return result;
	}

	public Map<String, Object> replaceWorkspace(String ownerId, WorkspacePayload payload) {
		if (payload == null) {
			throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Workspace payload is required.");
		}
		if (ownerId == null || ownerId.isBlank()) {
			throw new ApiException(org.springframework.http.HttpStatus.UNAUTHORIZED, "Sign in required.");
		}
		long now = System.currentTimeMillis();
		List<Project> incomingProjects = dedupeProjects(payload.projects(), now);
		for (Project p : incomingProjects) p.setOwnerId(ownerId);
		List<Execution> incomingExecutions = dedupeExecutions(payload.executions());
		for (Execution e : incomingExecutions) e.setOwnerId(ownerId);

		Set<String> projectIds = new LinkedHashSet<>();
		for (Project project : incomingProjects) projectIds.add(project.getId());
		for (Project existing : listProjects(ownerId)) {
			if (!projectIds.contains(existing.getId())) {
				projects.deleteById(existing.getId());
			}
		}
		if (!incomingProjects.isEmpty()) projects.saveAll(incomingProjects);

		Set<String> executionIds = new LinkedHashSet<>();
		for (Execution execution : incomingExecutions) executionIds.add(execution.getId());
		for (Execution existing : listExecutions(ownerId, MAX_EXECUTIONS)) {
			if (!executionIds.contains(existing.getId())) executions.deleteById(existing.getId());
		}
		// also remove older ones for this owner beyond incoming scope
		List<Execution> allOwnerExecs = executions.findAll(Sort.by(Sort.Direction.DESC, "timestamp"));
		for (Execution ex : allOwnerExecs) {
			if (ownerId.equals(ex.getOwnerId()) && !executionIds.contains(ex.getId())) {
				executions.deleteById(ex.getId());
			}
		}
		if (!incomingExecutions.isEmpty()) executions.saveAll(incomingExecutions);

		if (payload.settings() != null) {
			saveSettings(ownerId, payload.settings());
		}

		Map<String, Object> result = new LinkedHashMap<>();
		result.put("projects", incomingProjects.size());
		result.put("executions", incomingExecutions.size());
		result.put("syncedAt", now);
		return result;
	}

	private List<Project> dedupeProjects(List<Project> input, long now) {
		Map<String, Project> unique = new LinkedHashMap<>();
		if (input != null) {
			for (Project project : input) {
				if (project == null) {
					continue;
				}
				if (project.getId() == null || project.getId().isBlank()) {
					project.setId("proj_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
				}
				if (project.getCreatedAt() <= 0) {
					project.setCreatedAt(now);
				}
				if (project.getUpdatedAt() <= 0) {
					project.setUpdatedAt(now);
				}
				if (project.getName() == null || project.getName().isBlank()) {
					project.setName("Untitled Project");
				}
				if (project.getFiles() == null) {
					project.setFiles(new ArrayList<>());
				}
				for (ProjectFile file : project.getFiles()) {
					if (file != null && file.getId() == null) {
						file.setId("file_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
					}
				}
				unique.put(project.getId(), project);
			}
		}
		return new ArrayList<>(unique.values());
	}

	private List<Execution> dedupeExecutions(List<Execution> input) {
		Map<String, Execution> unique = new LinkedHashMap<>();
		if (input != null) {
			for (Execution execution : input) {
				if (execution == null) {
					continue;
				}
				if (execution.getId() == null || execution.getId().isBlank()) {
					execution.setId("run_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
				}
				truncate(execution);
				unique.put(execution.getId(), execution);
			}
		}
		List<Execution> all = new ArrayList<>(unique.values());
		all.sort((a, b) -> Long.compare(b.getTimestamp(), a.getTimestamp()));
		return all.size() > MAX_EXECUTIONS ? new ArrayList<>(all.subList(0, MAX_EXECUTIONS)) : all;
	}

	private void truncate(Execution execution) {
		execution.setOutput(limit(execution.getOutput(), MAX_OUTPUT));
		execution.setOutputPreview(limit(execution.getOutputPreview(), 500));
		execution.setCode(limit(execution.getCode(), MAX_CODE));
		if (execution.getStatus() == null || execution.getStatus().isBlank()) {
			execution.setStatus("success");
		}
		if (execution.getLanguage() == null || execution.getLanguage().isBlank()) {
			execution.setLanguage("plaintext");
		}
	}

	private String limit(String value, int max) {
		if (value == null) {
			return "";
		}
		return value.length() > max ? value.substring(0, max) : value;
	}

	private void pruneExecutions() {
		try {
			List<Execution> all = executions.findAll(Sort.by(Sort.Direction.DESC, "timestamp"));
			if (all.size() > MAX_EXECUTIONS) {
				for (Execution old : all.subList(MAX_EXECUTIONS, all.size())) {
					executions.deleteById(old.getId());
				}
			}
		} catch (RuntimeException ignored) {
			// Pruning is best-effort and must not fail the run that was just saved.
		}
	}
}
