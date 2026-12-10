package com.devnex.server.dto;

import java.util.List;

import com.devnex.server.model.Execution;
import com.devnex.server.model.Project;
import com.devnex.server.model.WorkspaceSettings;

public record WorkspacePayload(
		List<Project> projects,
		List<Execution> executions,
		WorkspaceSettings settings) {
}
