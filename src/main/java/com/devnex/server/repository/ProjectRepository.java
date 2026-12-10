package com.devnex.server.repository;

import org.springframework.data.mongodb.repository.MongoRepository;

import com.devnex.server.model.Project;

public interface ProjectRepository extends MongoRepository<Project, String> {
}
