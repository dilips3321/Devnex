package com.devnex.server.service;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import com.devnex.server.dto.ExecuteRequest;
import com.devnex.server.web.ApiException;

@Service
public class RemoteExecutionService {

	private static final Set<String> SUPPORTED = Set.of(
			"java", "c", "cpp", "csharp", "go", "php", "ruby", "kotlin", "rust");

	private static final Map<String, String> PISTON_NAMES = Map.of(
			"java", "java",
			"c", "c",
			"cpp", "c++",
			"csharp", "csharp",
			"go", "go",
			"php", "php",
			"ruby", "ruby",
			"kotlin", "kotlin",
			"rust", "rust");

	private static final Map<String, String> DISPLAY_NAMES = Map.of(
			"java", "Java",
			"c", "C",
			"cpp", "C++",
			"csharp", "C#",
			"go", "Go",
			"php", "PHP",
			"ruby", "Ruby",
			"kotlin", "Kotlin",
			"rust", "Rust");

	private static final Map<String, Integer> JUDGE0_IDS = Map.of(
			"java", 62,
			"c", 50,
			"cpp", 54,
			"csharp", 51,
			"go", 60,
			"php", 68,
			"ruby", 72,
			"kotlin", 78,
			"rust", 73);

	private static final Map<String, String> DEFAULT_FILES = Map.of(
			"java", "Main.java",
			"c", "main.c",
			"cpp", "main.cpp",
			"csharp", "Program.cs",
			"go", "main.go",
			"php", "index.php",
			"ruby", "main.rb",
			"kotlin", "Main.kt",
			"rust", "main.rs");

	private static final long RUNTIME_CACHE_MS = 10 * 60 * 1000L;

	private final String pistonUrl;
	private final String pistonToken;
	private final String judge0Url;
	private final RestClient client;
	private final Map<String, CachedRuntimes> runtimeCache = new ConcurrentHashMap<>();

	public RemoteExecutionService(
			@Value("${devnex.remote.piston-url:https://emkc.org/api/v2/piston}") String pistonUrl,
			@Value("${devnex.remote.piston-token:}") String pistonToken,
			@Value("${devnex.remote.judge0-url:https://ce.judge0.com}") String judge0Url,
			@Value("${devnex.remote.connect-timeout-ms:5000}") int connectTimeoutMs,
			@Value("${devnex.remote.read-timeout-ms:45000}") int readTimeoutMs) {
		this.pistonUrl = stripSlash(pistonUrl);
		this.pistonToken = pistonToken == null ? "" : pistonToken.trim();
		this.judge0Url = stripSlash(judge0Url);
		SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
		factory.setConnectTimeout(Duration.ofMillis(Math.max(1000, connectTimeoutMs)));
		factory.setReadTimeout(Duration.ofMillis(Math.max(5000, readTimeoutMs)));
		this.client = RestClient.builder().requestFactory(factory).build();
	}

	public Map<String, Object> execute(ExecuteRequest request) {
		if (request == null) {
			throw new ApiException(HttpStatus.BAD_REQUEST, "Execution payload is required.");
		}
		String language = normalize(request.language());
		if (!SUPPORTED.contains(language)) {
			throw new ApiException(HttpStatus.BAD_REQUEST,
					"The Spring Boot proxy does not provide a runtime for '" + request.language() + "'.");
		}
		String code = request.code() == null ? "" : request.code();
		if (code.isBlank()) {
			throw new ApiException(HttpStatus.BAD_REQUEST, "Source code is required.");
		}
		if (code.length() > 200_000) {
			throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Source code exceeds the 200 KB proxy limit.");
		}

		String endpoint = pistonUrl;
		String token = pistonToken;
		boolean defaultPiston = isDefaultPiston(endpoint);

		if (defaultPiston && token.isBlank()) {
			return runJudge0(request, language);
		}

		try {
			return runPiston(request, language, endpoint, token);
		} catch (PistonAuthException err) {
			if (defaultPiston) {
				return runJudge0(request, language);
			}
			throw new ApiException(HttpStatus.BAD_GATEWAY, err.getMessage());
		} catch (ApiException err) {
			if (defaultPiston) {
				return runJudge0(request, language);
			}
			throw err;
		} catch (RuntimeException err) {
			if (defaultPiston) {
				return runJudge0(request, language);
			}
			throw new ApiException(HttpStatus.BAD_GATEWAY,
					"Could not reach the configured Piston-compatible endpoint: " + safeMessage(err));
		}
	}

	public Map<String, Object> health() {
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("proxy", "spring-boot");
		out.put("pistonUrl", pistonUrl);
		out.put("judge0Url", judge0Url);
		out.put("pistonTokenConfigured", !pistonToken.isBlank());
		out.put("defaultPiston", isDefaultPiston(pistonUrl));
		out.put("languages", new ArrayList<>(SUPPORTED));
		return out;
	}

	private Map<String, Object> runPiston(ExecuteRequest request, String language, String endpoint, String token) {
		List<Map<String, Object>> runtimes = fetchRuntimes(endpoint, token);
		Map<String, Object> runtime = findRuntime(runtimes, language);
		if (runtime == null) {
			throw new ApiException(HttpStatus.BAD_REQUEST,
					"The configured Piston-compatible endpoint does not provide a " + DISPLAY_NAMES.get(language)
							+ " runtime.");
		}

		Map<String, Object> file = new LinkedHashMap<>();
		file.put("name", firstNonBlank(request.fileName(), DEFAULT_FILES.get(language)));
		file.put("content", request.code());

		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("language", runtime.get("language"));
		payload.put("version", runtime.get("version"));
		payload.put("files", List.of(file));
		payload.put("stdin", request.stdin() == null ? "" : request.stdin());
		payload.put("args", List.of());
		payload.put("compile_timeout", clamp(request.compileTimeout(), 10000, 1000, 30000));
		payload.put("run_timeout", clamp(request.runTimeout(), 12000, 1000, 30000));

		Map<String, Object> response = postJson(endpoint + "/execute", token, payload,
				new ParameterizedTypeReference<Map<String, Object>>() {
				});
		Map<String, Object> result = response == null ? new LinkedHashMap<>() : response;
		result.put("engine", "piston");
		result.put("endpoint", endpoint);
		result.put("language", DISPLAY_NAMES.get(language));
		return result;
	}

	private Map<String, Object> runJudge0(ExecuteRequest request, String language) {
		Integer id = JUDGE0_IDS.get(language);
		if (id == null) {
			throw new ApiException(HttpStatus.BAD_REQUEST,
					"The Judge0 fallback does not provide a " + DISPLAY_NAMES.get(language) + " runtime.");
		}

		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("source_code", base64(request.code()));
		payload.put("language_id", id);
		payload.put("stdin", base64(request.stdin() == null ? "" : request.stdin()));

		Map<String, Object> raw = postJson(judge0Url + "/submissions?base64_encoded=true&wait=true", "", payload,
				new ParameterizedTypeReference<Map<String, Object>>() {
				});
		Map<String, Object> result = raw == null ? new LinkedHashMap<>() : raw;

		String stdout = decode(result.get("stdout"));
		String stderr = decode(result.get("stderr"));
		String compileOutput = decode(result.get("compile_output"));
		String message = decode(result.get("message"));
		Map<String, Object> status = asMap(result.get("status"));
		int statusId = asInt(status.get("id"), 1);
		String description = stringValue(status.get("description"));

		Map<String, Object> compile = new LinkedHashMap<>();
		compile.put("stdout", "");
		compile.put("stderr", compileOutput);
		compile.put("output", compileOutput);
		compile.put("code", statusId == 6 ? 1 : 0);

		Map<String, Object> run = new LinkedHashMap<>();
		run.put("stdout", stdout);
		run.put("stderr", stderr);
		run.put("output", stdout + stderr);
		run.put("code", statusId == 3 ? 0 : 1);
		run.put("signal", statusId == 5 ? "SIGKILL" : null);

		Map<String, Object> out = new LinkedHashMap<>();
		out.put("engine", "judge0");
		out.put("endpoint", judge0Url);
		out.put("language", DISPLAY_NAMES.get(language));
		out.put("version", "Judge0 CE");
		out.put("compile", compile);
		out.put("run", run);
		out.put("time", result.get("time"));
		out.put("statusId", statusId);
		out.put("statusDescription", description);
		if (statusId != 3) {
			out.put("message", firstNonBlank(message, description, "The remote runtime did not finish successfully."));
		}
		return out;
	}

	private List<Map<String, Object>> fetchRuntimes(String endpoint, String token) {
		CachedRuntimes cached = runtimeCache.get(endpoint);
		if (cached != null && System.currentTimeMillis() - cached.at() < RUNTIME_CACHE_MS) {
			return cached.runtimes();
		}
		List<Map<String, Object>> list = getJson(endpoint + "/runtimes", token,
				new ParameterizedTypeReference<List<Map<String, Object>>>() {
				});
		if (list == null || list.isEmpty()) {
			throw new ApiException(HttpStatus.BAD_GATEWAY, "The endpoint returned an empty runtimes list.");
		}
		runtimeCache.put(endpoint, new CachedRuntimes(System.currentTimeMillis(), list));
		return list;
	}

	private Map<String, Object> findRuntime(List<Map<String, Object>> runtimes, String language) {
		String wanted = PISTON_NAMES.get(language);
		if (wanted == null) {
			return null;
		}
		String target = wanted.toLowerCase(Locale.ROOT);
		for (Map<String, Object> runtime : runtimes) {
			if (stringValue(runtime.get("language")).equalsIgnoreCase(target)) {
				return runtime;
			}
		}
		for (Map<String, Object> runtime : runtimes) {
			Object aliases = runtime.get("aliases");
			if (aliases instanceof List<?> list) {
				for (Object alias : list) {
					if (stringValue(alias).equalsIgnoreCase(target)) {
						return runtime;
					}
				}
			}
		}
		return null;
	}

	private <T> T getJson(String url, String token, ParameterizedTypeReference<T> type) {
		try {
			RestClient.RequestHeadersSpec<?> spec = client.get().uri(url);
			if (!token.isBlank()) {
				spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
			}
			return spec.retrieve().body(type);
		} catch (RestClientResponseException err) {
			if (err.getStatusCode().value() == 401 || err.getStatusCode().value() == 403) {
				throw new PistonAuthException("The remote endpoint rejected the request (HTTP "
						+ err.getStatusCode().value() + "). Configure a valid token or use Judge0.");
			}
			throw new ApiException(HttpStatus.BAD_GATEWAY,
					"Remote endpoint returned HTTP " + err.getStatusCode().value() + ".");
		} catch (ResourceAccessException err) {
			throw new ApiException(HttpStatus.BAD_GATEWAY,
					"Could not reach the remote endpoint: " + safeMessage(err));
		}
	}

	private <T> T postJson(String url, String token, Object payload, ParameterizedTypeReference<T> type) {
		try {
			RestClient.RequestHeadersSpec<?> spec = client.post().uri(url)
					.contentType(MediaType.APPLICATION_JSON)
					.body(payload);
			if (!token.isBlank()) {
				spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
			}
			return spec.retrieve().body(type);
		} catch (RestClientResponseException err) {
			int code = err.getStatusCode().value();
			if (code == 401 || code == 403) {
				throw new PistonAuthException("The remote endpoint rejected the request (HTTP " + code + ").");
			}
			String detail = err.getResponseBodyAsString();
			if (detail != null && detail.length() > 240) {
				detail = detail.substring(0, 240);
			}
			throw new ApiException(HttpStatus.BAD_GATEWAY,
					"Remote endpoint returned HTTP " + code + (detail == null || detail.isBlank() ? "." : ": " + detail));
		} catch (ResourceAccessException err) {
			throw new ApiException(HttpStatus.BAD_GATEWAY,
					"Could not reach the remote endpoint: " + safeMessage(err));
		}
	}

	private String normalize(String language) {
		return language == null ? "" : language.trim().toLowerCase(Locale.ROOT);
	}

	private boolean isDefaultPiston(String endpoint) {
		try {
			String host = java.net.URI.create(endpoint).getHost();
			return host != null && (host.equalsIgnoreCase("emkc.org") || host.toLowerCase(Locale.ROOT).endsWith(".emkc.org"));
		} catch (RuntimeException err) {
			return false;
		}
	}

	private String stripSlash(String value) {
		if (value == null) {
			return "";
		}
		String next = value.trim();
		while (next.endsWith("/")) {
			next = next.substring(0, next.length() - 1);
		}
		return next;
	}

	private String firstNonBlank(String... values) {
		for (String value : values) {
			if (value != null && !value.isBlank()) {
				return value.trim();
			}
		}
		return "";
	}

	private int clamp(Integer value, int fallback, int min, int max) {
		int next = value == null ? fallback : value;
		return Math.max(min, Math.min(max, next));
	}

	private String base64(String value) {
		return Base64.getEncoder().encodeToString((value == null ? "" : value).getBytes(java.nio.charset.StandardCharsets.UTF_8));
	}

	private String decode(Object value) {
		String text = stringValue(value);
		if (text.isEmpty()) {
			return "";
		}
		try {
			byte[] bytes = Base64.getDecoder().decode(text);
			return new String(bytes, java.nio.charset.StandardCharsets.UTF_8);
		} catch (IllegalArgumentException err) {
			return text;
		}
	}

	@SuppressWarnings("unchecked")
	private Map<String, Object> asMap(Object value) {
		return value instanceof Map<?, ?> map ? (Map<String, Object>) map : new LinkedHashMap<>();
	}

	private int asInt(Object value, int fallback) {
		if (value instanceof Number number) {
			return number.intValue();
		}
		if (value instanceof String text) {
			try {
				return Integer.parseInt(text);
			} catch (NumberFormatException err) {
				return fallback;
			}
		}
		return fallback;
	}

	private String stringValue(Object value) {
		return value == null ? "" : String.valueOf(value);
	}

	private String safeMessage(Throwable err) {
		String message = err.getMessage();
		return message == null || message.isBlank() ? err.getClass().getSimpleName() : message;
	}

	private record CachedRuntimes(long at, List<Map<String, Object>> runtimes) {
	}

	private static class PistonAuthException extends RuntimeException {
		PistonAuthException(String message) {
			super(message);
		}
	}
}
