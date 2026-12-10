/* DEVNEX — Settings page */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el } = NS.dom;

  const SWITCHES = [
    ["setting-word-wrap", "wordWrap"],
    ["setting-minimap", "minimap"],
    ["setting-ligatures", "ligatures"],
    ["setting-line-numbers", "lineNumbers"],
    ["setting-autosave", "autosave"],
    ["setting-format-save", "formatOnSave"],
    ["setting-sticky-scroll", "stickyScroll"],
    ["setting-bracket-pairs", "bracketPairs"],
  ];

  class SettingsPage {
    async init() {
      NS.theme.init();
      NS.shell.mount();
      await NS.db.ready();
      await NS.sync.boot();
      this.fill();
      this.bind();
      this.bindBackend();
      this.updateBackend();
      document.addEventListener("devnex:backend", () => this.updateBackend());
      this.bindNav();
      await this.refreshData();
      NS.icons.refresh();
      NS.anim.pageIn();
    }

    fill() {
      qsa("[data-theme-option]").forEach((card) => {
        const active = card.dataset.themeOption === NS.prefs.get("theme");
        card.classList.toggle("is-active", active);
        card.setAttribute("aria-pressed", active ? "true" : "false");
        card.addEventListener("click", () => {
          NS.theme.set(card.dataset.themeOption);
          NS.dialog.success("Theme set to " + card.dataset.themeOption + ".", "Appearance");
        });
      });

      const fontSize = qs("#setting-font-size");
      const fontSizeValue = qs("[data-font-size-value]");
      if (fontSize) {
        fontSize.value = String(NS.prefs.get("fontSize"));
        if (fontSizeValue) fontSizeValue.textContent = NS.prefs.get("fontSize") + "px";
        fontSize.addEventListener("input", () => {
          const value = Number(fontSize.value);
          NS.prefs.set("fontSize", value);
          if (fontSizeValue) fontSizeValue.textContent = value + "px";
        });
      }

      const tabSize = qs("#setting-tab-size");
      if (tabSize) {
        tabSize.value = String(NS.prefs.get("tabSize"));
        tabSize.addEventListener("change", () => NS.prefs.set("tabSize", Number(tabSize.value)));
      }

      SWITCHES.forEach(([id, key]) => {
        const input = qs("#" + id);
        if (!input) return;
        input.checked = Boolean(NS.prefs.get(key));
        input.addEventListener("change", () => NS.prefs.set(key, input.checked));
      });

      const endpoint = qs("#setting-endpoint");
      if (endpoint) {
        endpoint.value = NS.prefs.get("remoteEndpoint");
        endpoint.addEventListener("change", () => NS.prefs.set("remoteEndpoint", endpoint.value.trim()));
      }
      const token = qs("#setting-token");
      if (token) {
        token.value = NS.prefs.get("remoteToken") || "";
        token.addEventListener("change", () => NS.prefs.set("remoteToken", token.value.trim()));
      }
      const timeout = qs("#setting-timeout");
      if (timeout) {
        timeout.value = String(NS.prefs.get("runTimeout"));
        timeout.addEventListener("change", () => {
          const value = Math.max(3, Math.min(120, Number(timeout.value) || 12));
          timeout.value = String(value);
          NS.prefs.set("runTimeout", value);
        });
      }

      const profile = NS.prefs.get("profile");
      const map = {
        "profile-name-input": profile.name,
        "profile-handle-input": profile.handle,
        "profile-email-input": profile.email || "",
        "profile-bio-input": profile.bio || "",
      };
      Object.keys(map).forEach((id) => {
        const input = qs("#" + id);
        if (input) input.value = map[id];
      });
    }

    bind() {
      const saveProfile = qs("#save-profile-btn");
      if (saveProfile) {
        saveProfile.addEventListener("click", () => {
          const name = qs("#profile-name-input");
          const handle = qs("#profile-handle-input");
          const email = qs("#profile-email-input");
          const bio = qs("#profile-bio-input");
          const next = Object.assign({}, NS.prefs.get("profile"), {
            name: (name && name.value.trim()) || "Devnex Developer",
            handle: (handle && handle.value.trim()) || "@developer",
            email: (email && email.value.trim()) || "",
            bio: (bio && bio.value.trim()) || "",
          });
          NS.prefs.set("profile", next);
          NS.dialog.success("Profile details updated.", "Saved");
        });
      }

      const test = qs("#test-endpoint-btn");
      if (test) {
        test.addEventListener("click", async () => {
          const endpointInput = qs("#setting-endpoint");
          const endpoint = ((endpointInput && endpointInput.value) || NS.prefs.get("remoteEndpoint") || "").replace(/\/+$/, "");
          test.classList.add("is-loading");
          const started = performance.now();

          if (NS.api && NS.api.isOnline()) {
            try {
              const health = await NS.api.get("/execute/health", { timeout: 12000 });
              NS.dialog.success(
                "Spring Boot execution proxy responded in " + NS.format.duration(performance.now() - started) +
                  ". Piston: " + ((health && health.pistonUrl) || "configured") +
                  ". Judge0 fallback: " + ((health && health.judge0Url) || "configured") + ".",
                "Backend proxy healthy"
              );
            } catch (err) {
              NS.dialog.error("The Spring Boot proxy did not respond: " + err.message, "Backend proxy failed");
            } finally {
              test.classList.remove("is-loading");
            }
            return;
          }

          if (!endpoint) {
            test.classList.remove("is-loading");
            NS.dialog.warn("Add an execution endpoint first.");
            return;
          }
          try {
            const headers = {};
            const tokenInput = qs("#setting-token");
            const token = tokenInput ? tokenInput.value.trim() : NS.prefs.get("remoteToken");
            if (token) headers.Authorization = "Bearer " + token;

            let judge0 = false;
            try {
              judge0 = !token && /(^|\.)emkc\.org$/i.test(new URL(endpoint).hostname);
            } catch (err) {
              /* malformed URL is reported by fetch below */
            }

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 12000);
            const response = await fetch(judge0 ? "https://ce.judge0.com/about" : endpoint + "/runtimes", {
              headers: judge0 ? {} : headers,
              signal: controller.signal,
            });
            clearTimeout(timer);
            if (!response.ok) throw new Error("HTTP " + response.status);
            if (judge0) {
              NS.dialog.success(
                "Public Piston is whitelist-only since February 2026. The keyless Judge0 CE fallback responded in " +
                  NS.format.duration(performance.now() - started) + ".",
                "Fallback healthy"
              );
              return;
            }
            const list = await response.json();
            NS.dialog.success(
              "Endpoint responded in " + NS.format.duration(performance.now() - started) + " with " +
                (Array.isArray(list) ? list.length : 0) + " runtimes.",
              "Connection healthy"
            );
          } catch (err) {
            NS.dialog.error(
              "Could not reach the endpoint: " + (err.name === "AbortError" ? "request timed out" : err.message),
              "Connection failed"
            );
          } finally {
            test.classList.remove("is-loading");
          }
        });
      }

      const exportBtn = qs("#data-export-btn");
      if (exportBtn) {
        exportBtn.addEventListener("click", async () => {
          try {
            const payload = await NS.db.exportAll();
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
            NS.dom.download(blob, "devnex-backup-" + new Date().toISOString().slice(0, 10) + ".json");
            NS.dialog.success("Backup downloaded.", "Export complete");
          } catch (err) {
            NS.dialog.error("Export failed: " + err.message);
          }
        });
      }

      const importInput = qs("#data-import-input");
      const importBtn = qs("#data-import-btn");
      if (importInput && importBtn) {
        importBtn.addEventListener("click", () => importInput.click());
        importInput.addEventListener("change", async () => {
          const file = importInput.files && importInput.files[0];
          importInput.value = "";
          if (!file) return;
          try {
            const payload = JSON.parse(await file.text());
            const result = await NS.db.importAll(payload);
            await this.refreshData();
            if (NS.shell) NS.shell.refresh();
            const restored =
              NS.format.pluralize(result.projects, "project") +
              (result.executions ? " and " + NS.format.pluralize(result.executions, "run") : "");
            NS.dialog.success("Imported " + restored + ".", "Backup restored");
          } catch (err) {
            NS.dialog.error("Import failed: " + err.message, "Invalid backup");
          }
        });
      }

      const clearHistory = qs("#data-clear-history");
      if (clearHistory) {
        clearHistory.addEventListener("click", async () => {
          const ok = await NS.dialog.confirm({
            title: "Clear execution history?",
            message: "Every stored run for all projects will be removed. Projects and files are kept.",
            confirmText: "Clear history",
            danger: true,
            icon: "history",
          });
          if (!ok) return;
          await NS.db.clearExecutions();
          await this.refreshData();
          NS.dialog.success("Execution history cleared.");
        });
      }

      const clearProjects = qs("#data-clear-projects");
      if (clearProjects) {
        clearProjects.addEventListener("click", async () => {
          const ok = await NS.dialog.confirm({
            title: "Delete all projects?",
            message: "Every project and file stored in this browser will be permanently deleted. Export a backup first if you need one.",
            confirmText: "Delete everything",
            danger: true,
            icon: "trash-2",
          });
          if (!ok) return;
          await NS.db.clearProjects();
          NS.prefs.set("lastProject", "");
          await this.refreshData();
          if (NS.shell) NS.shell.refresh();
          NS.dialog.success("All projects deleted.");
        });
      }

      const reset = qs("#data-reset-prefs");
      if (reset) {
        reset.addEventListener("click", async () => {
          const ok = await NS.dialog.confirm({
            title: "Reset preferences?",
            message: "Theme, editor options and execution settings return to their defaults. Projects and history are not touched.",
            confirmText: "Reset preferences",
            danger: true,
            icon: "rotate-ccw",
          });
          if (!ok) return;
          NS.prefs.reset();
          NS.sync.noteChange();
          window.location.reload();
        });
      }

      const clearCache = qs("#clear-token-btn");
      if (clearCache) {
        clearCache.addEventListener("click", () => {
          const token = qs("#setting-token");
          if (token) token.value = "";
          NS.prefs.set("remoteToken", "");
          NS.dialog.success("Stored token removed from this browser.");
        });
      }
    }

    updateBackend() {
      const state = NS.sync ? NS.sync.status() : null;
      const badge = qs("#backend-status");
      const detail = qs("[data-backend-detail]");
      if (badge) {
        const synced = state && state.status === "online" && state.database === "mongodb";
        const healthy = state && (state.status === "online" || state.status === "syncing");
        badge.textContent = state ? (NS.backend && NS.backend.label) || "Checking…" : "Checking…";
        badge.className = "badge " + (synced ? "badge-support" : healthy ? "badge-warn" : "badge-warn");
      }
      if (detail) {
        const base = NS.api && NS.api.base();
        detail.textContent =
          (state && state.message ? state.message : "Checking for the Spring Boot service…") +
          (base ? " API: " + base : "");
      }
    }

    bindBackend() {
      const baseInput = qs("#backend-api-base");
      baseInput.value = NS.api.override();
      baseInput.addEventListener("change", () => {
        const value = baseInput.value.trim();
        if (value && !/^https?:\/\//i.test(value)) {
          NS.dialog.warn("Enter an HTTP or HTTPS API URL, including /api.");
          return;
        }
        NS.api.setBase(value);
        NS.sync.retry();
      });
      const syncBtn = qs("#backend-sync-btn");
      if (syncBtn) {
        syncBtn.addEventListener("click", async () => {
          syncBtn.classList.add("is-loading");
          try {
            const ok = await NS.sync.pushNow(true);
            await this.refreshData();
            if (ok) NS.dialog.success("Workspace pushed to MongoDB.", "Sync complete");
            else NS.dialog.warn("The backend is offline or MongoDB is unavailable. IndexedDB is still up to date.", "Not synced");
          } catch (err) {
            NS.dialog.error("Sync failed: " + err.message, "Sync error");
          } finally {
            syncBtn.classList.remove("is-loading");
            this.updateBackend();
          }
        });
      }

      const testBtn = qs("#backend-test-btn");
      if (testBtn) {
        testBtn.addEventListener("click", async () => {
          testBtn.classList.add("is-loading");
          try {
            const result = await NS.api.probe(true);
            if (!result.online) {
              NS.dialog.warn(
                "No Spring Boot service responded. Start it on http://127.0.0.1:8090 (or serve the app from the backend jar).",
                "Backend offline"
              );
            } else {
              const health = result.health || {};
              NS.dialog.success(
                "Spring Boot is online at " + result.base + ". MongoDB: " +
                  (health.databaseUp ? "reachable" : "unavailable") +
                  ". Execution proxy: " + ((health.executionProxy && health.executionProxy.proxy) || "ready") + ".",
                "Backend healthy"
              );
              await NS.sync.retry();
            }
          } catch (err) {
            NS.dialog.error("Backend test failed: " + err.message, "Backend error");
          } finally {
            testBtn.classList.remove("is-loading");
            this.updateBackend();
            await this.refreshData();
          }
        });
      }
    }

    bindNav() {
      const links = qsa(".settings-nav a");
      if (!links.length || !("IntersectionObserver" in window)) return;
      const sections = qsa(".settings-section");
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            links.forEach((link) => {
              link.classList.toggle("is-active", link.getAttribute("href") === "#" + entry.target.id);
            });
          });
        },
        { rootMargin: "-20% 0px -65% 0px", threshold: 0.01 }
      );
      sections.forEach((section) => observer.observe(section));
    }

    async refreshData() {
      const [stats, estimate] = await Promise.all([NS.db.stats(), NS.db.storageEstimate()]);
      const set = (selector, value) => {
        qsa(selector).forEach((node) => (node.textContent = value));
      };
      set("[data-stat-projects]", String(stats.projects));
      set("[data-stat-files]", String(stats.files));
      set("[data-stat-runs]", String(stats.executions));
      set("[data-stat-bytes]", NS.format.bytes(stats.bytes));
      set("[data-stat-languages]", String(stats.languages));
      set("[data-stat-success]", stats.executions ? stats.successRate + "%" : "—");
      const mode = qs("#storage-mode");
      if (mode) {
        const sync = NS.sync ? NS.sync.status() : null;
        const synced = sync && sync.status === "online" && sync.database === "mongodb";
        const degraded = sync && sync.status === "degraded";
        mode.textContent = synced
          ? "MongoDB · Spring Boot"
          : degraded
            ? "Backend · database unavailable"
            : NS.db.isPersistent()
              ? "IndexedDB · offline"
              : "localStorage fallback";
        mode.className = "badge " + (synced ? "badge-support" : "badge-warn");
      }
      const quota = qs("[data-storage-quota]");
      if (quota) {
        quota.textContent = estimate && estimate.quota ? NS.format.bytes(estimate.quota) + " available" : "Quota unavailable";
      }
    }
  }

  const page = new SettingsPage();
  NS.pages = NS.pages || {};
  NS.pages.settings = page;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => page.init());
  } else {
    page.init();
  }
})();
