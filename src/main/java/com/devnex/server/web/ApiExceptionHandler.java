package com.devnex.server.web;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiExceptionHandler {

	private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

	@ExceptionHandler(ApiException.class)
	public ResponseEntity<Map<String, Object>> handleApi(ApiException err) {
		return response(err.getStatus(), err.getMessage());
	}

	@ExceptionHandler(ResponseStatusException.class)
	public ResponseEntity<Map<String, Object>> handleStatus(ResponseStatusException err) {
		HttpStatus status = HttpStatus.resolve(err.getStatusCode().value());
		if (status == null) status = HttpStatus.BAD_REQUEST;
		String message = err.getReason();
		if (message == null || message.isBlank()) message = status.getReasonPhrase();
		return response(status, message);
	}

	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ResponseEntity<Map<String, Object>> handleValidation(MethodArgumentNotValidException err) {
		String message = "Please check the form fields.";
		FieldError field = err.getBindingResult().getFieldError();
		if (field != null && field.getDefaultMessage() != null && !field.getDefaultMessage().isBlank()) {
			message = field.getField() + ": " + field.getDefaultMessage();
		}
		return response(HttpStatus.BAD_REQUEST, message);
	}

	@ExceptionHandler(Exception.class)
	public ResponseEntity<Map<String, Object>> handleUnexpected(Exception err) {
		log.error("Unhandled DEVNEX API error", err);
		return response(HttpStatus.INTERNAL_SERVER_ERROR,
				err.getMessage() == null ? err.getClass().getSimpleName() : err.getMessage());
	}

	private ResponseEntity<Map<String, Object>> response(HttpStatus status, String message) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("status", status.value());
		body.put("error", status.getReasonPhrase());
		body.put("message", message);
		body.put("timestamp", Instant.now().toString());
		return ResponseEntity.status(status).body(body);
	}
}
