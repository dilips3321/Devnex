package com.devnex.server.dto;

public record ExecuteRequest(
		String language,
		String code,
		String stdin,
		String fileName,
		String endpoint,
		String token,
		Integer compileTimeout,
		Integer runTimeout) {
}
