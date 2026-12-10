package com.devnex.server.model;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "settings")
public class WorkspaceSettings {

	public static final String WORKSPACE_ID = "workspace";

	@Id
	private String id = WORKSPACE_ID;
	private String ownerId;
	private Map<String, Object> profile = new LinkedHashMap<>();
	private Map<String, Object> prefs = new LinkedHashMap<>();
	private long updatedAt;

	public WorkspaceSettings() {
	}

	public String getId() {
		return id;
	}

	public void setId(String id) {
		this.id = id;
	}

	public String getOwnerId() {
		return ownerId;
	}

	public void setOwnerId(String ownerId) {
		this.ownerId = ownerId;
	}

	public Map<String, Object> getProfile() {
		return profile;
	}

	public void setProfile(Map<String, Object> profile) {
		this.profile = profile == null ? new LinkedHashMap<>() : profile;
	}

	public Map<String, Object> getPrefs() {
		return prefs;
	}

	public void setPrefs(Map<String, Object> prefs) {
		this.prefs = prefs == null ? new LinkedHashMap<>() : prefs;
	}

	public long getUpdatedAt() {
		return updatedAt;
	}

	public void setUpdatedAt(long updatedAt) {
		this.updatedAt = updatedAt;
	}
}
