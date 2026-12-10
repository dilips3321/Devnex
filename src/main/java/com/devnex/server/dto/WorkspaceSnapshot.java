package com.devnex.server.dto;

import java.util.List;

import com.devnex.server.model.Execution;
import com.devnex.server.model.Project;
import com.devnex.server.model.WorkspaceSettings;

public record WorkspaceSnapshot(
		List<Project> projects,
		List<Execution> executions,
		WorkspaceSettings settings,
		long syncedAt) {
}
