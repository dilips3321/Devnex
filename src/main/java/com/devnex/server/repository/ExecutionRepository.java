package com.devnex.server.repository;

import org.springframework.data.mongodb.repository.MongoRepository;

import com.devnex.server.model.Execution;

public interface ExecutionRepository extends MongoRepository<Execution, String> {
}
