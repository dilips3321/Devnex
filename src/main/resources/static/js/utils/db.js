/* DEVNEX — IndexedDB persistence for projects & execution history */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});

  const DB_VERSION = 1;
  const STORE_PROJECTS = "projects";
  const STORE_RUNS = "executions";

  function ownerScope() {
    try {
      const raw = localStorage.getItem("devnex.authUser") || sessionStorage.getItem("devnex.authUser") || "null";
      const user = JSON.parse(raw);
      if (user && user.id) return "user_" + String(user.id);
    } catch (_) {}
    return "guest";
  }
  function dbName() { return "devnex__" + ownerScope(); }
  function fallbackProjectsKey() { return "devnex.fallback.projects." + ownerScope(); }
  function fallbackRunsKey() { return "devnex.fallback.executions." + ownerScope(); }
  const MAX_HISTORY = 200;

  let dbPromise = null;
  let usingFallback = false;
  let opened = false;

  let currentScope = null;
  function ensureScope() {
    const scope = ownerScope();
    if (currentScope && currentScope !== scope) {
      dbPromise = null;
      usingFallback = false;
      opened = false;
    }
    currentScope = scope;
  }

  function openDatabase() {
    ensureScope();
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      let settled = false;
      const settle = (db) => {
        if (settled) return;
        settled = true;
        opened = true;
        resolve(db);
      };

      if (!("indexedDB" in window)) {
        usingFallback = true;
        settle(null);
        return;
      }

      let request;
      try {
        request = indexedDB.open(dbName(), DB_VERSION);
      } catch (err) {
        usingFallback = true;
        settle(null);
        return;
      }

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          const store = db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
          store.createIndex("updatedAt", "updatedAt");
        }
        if (!db.objectStoreNames.contains(STORE_RUNS)) {
          const runStore = db.createObjectStore(STORE_RUNS, { keyPath: "id" });
          runStore.createIndex("timestamp", "timestamp");
          runStore.createIndex("projectId", "projectId");
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        settle(db);
      };

      request.onerror = () => {
        usingFallback = true;
        settle(null);
      };

      request.onblocked = () => {
        // Another tab holds the previous version open. Fall back for this session.
        usingFallback = true;
        settle(null);
      };

      // Safety net for environments where IndexedDB never responds (file://).
      setTimeout(() => {
        if (!settled) {
          usingFallback = true;
          settle(null);
        }
      }, 1800);
    });
    return dbPromise;
  }

  function tx(storeName, mode) {
    return openDatabase().then((db) => {
      if (!db) throw new Error("IndexedDB unavailable");
      const transaction = db.transaction(storeName, mode);
      return transaction.objectStore(storeName);
    });
  }

  function requestToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("IndexedDB request failed"));
    });
  }

  function readLocal(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function writeLocal(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn("[DEVNEX] local fallback storage is full", err);
      return false;
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function markSyncDirty() {
    if (NS.sync && NS.sync.noteChange) {
      try {
        NS.sync.noteChange();
      } catch (err) {
        /* sync is optional */
      }
    }
  }

  function signedIn() {
    try { return !!(NS.auth && NS.auth.isSignedIn && NS.auth.isSignedIn()); } catch (_) { return false; }
  }
  function requireAuthForSave() {
    if (signedIn()) return true;
    return false;
  }

  const db = {
    async ready() {
      await openDatabase();
      return { mode: usingFallback ? "local" : "indexeddb", persistent: !usingFallback };
    },

    mode() {
      return usingFallback ? "local" : "indexeddb";
    },

    isPersistent() {
      return !usingFallback;
    },

    async listProjects() {
      await openDatabase();
      if (usingFallback) {
        return readLocal(fallbackProjectsKey()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      }
      try {
        const store = await tx(STORE_PROJECTS, "readonly");
        const items = await requestToPromise(store.getAll());
        return items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      } catch (err) {
        usingFallback = true;
        return readLocal(fallbackProjectsKey()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      }
    },

    async getProject(id) {
      await openDatabase();
      if (usingFallback) {
        return readLocal(fallbackProjectsKey()).find((p) => p.id === id) || null;
      }
      const store = await tx(STORE_PROJECTS, "readonly");
      return requestToPromise(store.get(id));
    },

    async putProject(project) {
      if (!signedIn()) { const err = new Error('AUTH_REQUIRED'); err.code='AUTH_REQUIRED'; throw err; }
      await openDatabase();
      const next = clone(project);
      next.updatedAt = Date.now();
      next.createdAt = next.createdAt || next.updatedAt;
      if (usingFallback) {
        const all = readLocal(FALLBACK_PROJECTS);
        const idx = all.findIndex((p) => p.id === next.id);
        if (idx > -1) all[idx] = next;
        else all.push(next);
        const ok = writeLocal(fallbackProjectsKey(), all);
        if (!ok) throw new Error("Local storage is full. Export and remove a project to free space.");
        markSyncDirty();
        return next;
      }
      const store = await tx(STORE_PROJECTS, "readwrite");
      await requestToPromise(store.put(next));
      markSyncDirty();
      return next;
    },

    async deleteProject(id) {
      if (!signedIn()) { const err = new Error('AUTH_REQUIRED'); err.code='AUTH_REQUIRED'; throw err; }
      await openDatabase();
      if (usingFallback) {
        writeLocal(fallbackProjectsKey(), readLocal(FALLBACK_PROJECTS).filter((p) => p.id !== id));
        markSyncDirty();
        return true;
      }
      const store = await tx(STORE_PROJECTS, "readwrite");
      await requestToPromise(store.delete(id));
      markSyncDirty();
      return true;
    },

    async addExecution(entry) {
      if (!signedIn()) return null;
      await openDatabase();
      const record = Object.assign(
        {
          id: "run_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
          timestamp: Date.now(),
          status: "success",
          duration: 0,
          output: "",
          language: "plaintext",
          projectId: null,
          projectName: "",
          fileName: "",
        },
        entry
      );
      record.output = String(record.output || "").slice(0, 4000);

      if (usingFallback) {
        const all = readLocal(fallbackRunsKey());
        all.unshift(record);
        writeLocal(fallbackRunsKey(), all.slice(0, MAX_HISTORY));
        markSyncDirty();
        return record;
      }
      const store = await tx(STORE_RUNS, "readwrite");
      await requestToPromise(store.put(record));
      markSyncDirty();

      // Prune old entries without blocking the caller.
      try {
        const all = await requestToPromise(store.getAll());
        if (all.length > MAX_HISTORY) {
          all.sort((a, b) => b.timestamp - a.timestamp);
          const remove = all.slice(MAX_HISTORY);
          const cleanup = await tx(STORE_RUNS, "readwrite");
          remove.forEach((item) => cleanup.delete(item.id));
        }
      } catch (err) {
        /* non-fatal */
      }
      return record;
    },

    async listExecutions(limit) {
      await openDatabase();
      const max = limit || 60;
      if (usingFallback) {
        return readLocal(fallbackRunsKey()).sort((a, b) => b.timestamp - a.timestamp).slice(0, max);
      }
      try {
        const store = await tx(STORE_RUNS, "readonly");
        const all = await requestToPromise(store.getAll());
        return all.sort((a, b) => b.timestamp - a.timestamp).slice(0, max);
      } catch (err) {
        usingFallback = true;
        return readLocal(fallbackRunsKey()).sort((a, b) => b.timestamp - a.timestamp).slice(0, max);
      }
    },

    async countExecutions() {
      const list = await db.listExecutions(MAX_HISTORY);
      return list.length;
    },

    async clearExecutions() {
      if (!signedIn()) { const err = new Error('AUTH_REQUIRED'); err.code='AUTH_REQUIRED'; throw err; }
      await openDatabase();
      if (usingFallback) {
        writeLocal(fallbackRunsKey(), []);
        markSyncDirty();
        return;
      }
      const store = await tx(STORE_RUNS, "readwrite");
      await requestToPromise(store.clear());
      markSyncDirty();
    },

    async stats() {
      const projects = await db.listProjects();
      const executions = await db.listExecutions(MAX_HISTORY);
      const languages = new Set();
      let fileCount = 0;
      projects.forEach((project) => {
        (project.files || []).forEach((file) => {
          if (file.type === "file") {
            fileCount += 1;
            languages.add(file.language || "plaintext");
          }
        });
      });
      return {
        projects: projects.length,
        files: fileCount,
        executions: executions.length,
        languages: languages.size,
        languageList: Array.from(languages),
        successRate: executions.length
          ? Math.round((executions.filter((e) => e.status === "success").length / executions.length) * 100)
          : 0,
        bytes: new Blob([JSON.stringify(projects)]).size,
        executions_raw: executions,
        projects_raw: projects,
      };
    },

    async storageEstimate() {
      let estimate = null;
      try {
        if (navigator.storage && navigator.storage.estimate) {
          estimate = await navigator.storage.estimate();
        }
      } catch (err) {
        estimate = null;
      }
      return estimate;
    },

    async clearProjects() {
      if (!signedIn()) { const err = new Error('AUTH_REQUIRED'); err.code='AUTH_REQUIRED'; throw err; }
      await openDatabase();
      if (usingFallback) {
        writeLocal(fallbackProjectsKey(), []);
        markSyncDirty();
        return;
      }
      const store = await tx(STORE_PROJECTS, "readwrite");
      await requestToPromise(store.clear());
      markSyncDirty();
    },

    async hydrate(payload) {
      await openDatabase();
      const projects = Array.isArray(payload && payload.projects) ? payload.projects : [];
      const executions = Array.isArray(payload && payload.executions) ? payload.executions : [];
      const replace = !payload || payload.replace !== false;

      if (usingFallback) {
        if (replace) {
          writeLocal(fallbackProjectsKey(), projects.map(clone));
          writeLocal(fallbackRunsKey(), executions.map(clone));
        } else {
          const incoming = new Map(readLocal(FALLBACK_PROJECTS).map((item) => [item.id, item]));
          projects.forEach((item) => incoming.set(item.id, clone(item)));
          writeLocal(fallbackProjectsKey(), Array.from(incoming.values()));
          const runs = new Map(readLocal(fallbackRunsKey()).map((item) => [item.id, item]));
          executions.forEach((item) => runs.set(item.id, clone(item)));
          writeLocal(fallbackRunsKey(), Array.from(runs.values()).slice(0, MAX_HISTORY));
        }
        return { projects: projects.length, executions: executions.length };
      }

      const projectStore = await tx(STORE_PROJECTS, "readwrite");
      if (replace) await requestToPromise(projectStore.clear());
      for (const project of projects) {
        if (project && project.id) await requestToPromise(projectStore.put(clone(project)));
      }

      const runStore = await tx(STORE_RUNS, "readwrite");
      if (replace) await requestToPromise(runStore.clear());
      for (const run of executions) {
        if (run && run.id) await requestToPromise(runStore.put(clone(run)));
      }
      return { projects: projects.length, executions: executions.length };
    },

    async exportAll() {
      return {
        app: "DEVNEX",
        version: 1,
        exportedAt: new Date().toISOString(),
        projects: await db.listProjects(),
        executions: await db.listExecutions(MAX_HISTORY),
      };
    },

    async importAll(payload) {
      if (!payload || !Array.isArray(payload.projects)) {
        throw new Error("Invalid DEVNEX backup file.");
      }
      for (const project of payload.projects) {
        await db.putProject(project);
      }

      let executions = 0;
      if (Array.isArray(payload.executions) && payload.executions.length) {
        const existing = new Set((await db.listExecutions(MAX_HISTORY)).map((run) => run.id));
        for (const run of payload.executions) {
          if (!run || typeof run !== "object" || existing.has(run.id)) continue;
          await db.addExecution(run);
          existing.add(run.id);
          executions += 1;
        }
      }

      return { projects: payload.projects.length, executions };
    },
  };

  NS.db = db;
})();
