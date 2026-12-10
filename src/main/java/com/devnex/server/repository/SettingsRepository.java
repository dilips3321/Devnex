package com.devnex.server.repository;

import org.springframework.data.mongodb.repository.MongoRepository;

import com.devnex.server.model.WorkspaceSettings;

public interface SettingsRepository extends MongoRepository<WorkspaceSettings, String> {
}
