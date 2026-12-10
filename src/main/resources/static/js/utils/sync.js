/* DEVNEX — Local-first sync with the Spring Boot + MongoDB backend */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});

  function scope() {
    try { const u = JSON.parse(localStorage.getItem("devnex.authUser")||sessionStorage.getItem("devnex.authUser")||"null"); return (u&&u.id) ? ("user_"+u.id) : "guest"; } catch(_) { return "guest"; }
  }
  function dirtyKey() { return "devnex.sync.dirty." + scope(); }
  function initKey() { return "devnex.sync.initialized." + scope(); }
  const PUSH_DELAY = 1000;
  const RETRY_MS = 30000;

  const SYNCED_PREFS = [
    "theme",
    "fontSize",
    "tabSize",
    "wordWrap",
    "minimap",
    "ligatures",
    "lineNumbers",
    "autosave",
    "formatOnSave",
    "bracketPairs",
    "stickyScroll",
    "remoteEndpoint",
    "runTimeout",
    "projectsView",
    "projectsSort",
    "sidebarCollapsed",
    "onboarded",
  ];

  let state = {
    status: "checking",
    database: "unknown",
    message: "Checking for the Spring Boot backend…",
    lastSync: 0,
    base: null,
  };
  let bootPromise = null;
  let applying = false;
  let pushing = false;
  let revision = 0;
  let pushTimer = null;
  let retryTimer = null;
  let subscribed = false;

  function emit() {
    state.base = state.base || (NS.api && NS.api.base()) || null;
    NS.backend = Object.assign({}, state, {
      online: state.status === "online" || state.status === "syncing",
      synced: state.status === "online" && state.database === "mongodb",
      label: labelFor(state),
    });
    document.dispatchEvent(new CustomEvent("devnex:backend", { detail: NS.backend }));
  }

  function labelFor(next) {
    if (next.status === "signedout") return "Local only - sign in to save";
    if (next.status === "online" && next.database === "mongodb") return "MongoDB synced";
    if (next.status === "syncing") return "Syncing...";
    if (next.status === "degraded") return "Backend online - sync unavailable";
    if (next.status === "offline") return "Offline - local browser only";
    return "Checking backend...";
  }

  function readDirty() {
    try {
      return localStorage.getItem(dirtyKey()) === "1";
    } catch (err) {
      return false;
    }
  }

  function setDirty(value) {
    try {
      if (value) localStorage.setItem(dirtyKey(), "1");
      else localStorage.removeItem(dirtyKey());
    } catch (err) {
      /* ignore */
    }
  }

  function initialized() {
    try {
      return localStorage.getItem(initKey()) === "1";
    } catch (err) {
      return false;
    }
  }

  function markInitialized() {
    try {
      localStorage.setItem(initKey(), "1");
    } catch (err) {
      /* ignore */
    }
  }

  function collectSettings() {
    const prefs = {};
    SYNCED_PREFS.forEach((key) => {
      prefs[key] = NS.prefs.get(key);
    });
    return {
      profile: NS.prefs.get("profile"),
      prefs,
      updatedAt: Date.now(),
    };
  }

  function applySettings(settings) {
    if (!settings || typeof settings !== "object") return;
    if (settings.profile && typeof settings.profile === "object" && Object.keys(settings.profile).length) {
      NS.prefs.set("profile", Object.assign({}, NS.prefs.get("profile"), settings.profile));
    }
    if (settings.prefs && typeof settings.prefs === "object") {
      SYNCED_PREFS.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(settings.prefs, key)) {
          NS.prefs.set(key, settings.prefs[key]);
        }
      });
    }
  }

  async function hydrate(workspace) {
    const projects = Array.isArray(workspace.projects) ? workspace.projects : [];
    const executions = Array.isArray(workspace.executions) ? workspace.executions : [];
    applying = true;
    try {
      await NS.db.hydrate({ projects, executions, replace: true });
      applySettings(workspace.settings);
      const last = NS.prefs.get("lastProject");
      if (last && !projects.some((project) => project.id === last)) {
        NS.prefs.set("lastProject", projects[0] ? projects[0].id : "");
      }
    } finally {
      applying = false;
    }
  }

  function signedIn() {
    return !!(NS.auth && NS.auth.isSignedIn && NS.auth.isSignedIn());
  }

  async function pushNow(force) {
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    if (!signedIn()) {
      state = { status: "signedout", database: "none", message: "Sign in or register to save and sync your projects to your account.", lastSync: state.lastSync, base: null };
      emit();
      return false;
    }
    if (!NS.api || !NS.api.isOnline()) {
      const next = await boot();
      if (!next || !NS.api.isOnline()) return false;
    }
    if (!force && !readDirty()) return false;
    if (pushing) return false;
    pushing = true;
    const snapshotRevision = revision;
    try {
      const local = await NS.db.exportAll();
      const payload = {
        projects: local.projects,
        executions: local.executions,
        settings: collectSettings(),
      };
      const result = await NS.api.put("/workspace", payload, { timeout: 25000 });
      if (snapshotRevision === revision) setDirty(false);
      else schedulePush();
      markInitialized();
      state = {
        status: "online",
        database: "mongodb",
        message: "Projects, history and profile settings are saved to your account.",
        lastSync: (result && result.syncedAt) || Date.now(),
        base: NS.api.base(),
      };
      emit();
      return true;
    } catch (err) {
      state = {
        status: "degraded",
        database: state.database || "unknown",
        message: "Save/sync failed: " + (err.message || "unknown error") + ". Your local browser copy is still here.",
        lastSync: state.lastSync,
        base: NS.api.base(),
      };
      emit();
      scheduleRetry();
      return false;
    } finally {
      pushing = false;
    }
  }

  function schedulePush() {
    if (applying || !NS.api || !NS.api.isOnline()) return;
    setDirty(true);
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      pushNow(false).catch(() => {});
    }, PUSH_DELAY);
  }

  function noteChange() {
    if (applying) return;
    revision++;
    if (!NS.api || !NS.api.isOnline()) {
      setDirty(true);
      return;
    }
    schedulePush();
  }

  function scheduleRetry() {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      bootPromise = null;
      boot().catch(() => {});
    }, RETRY_MS);
  }

  function subscribePrefs() {
    if (subscribed) return;
    subscribed = true;
    NS.prefs.subscribe((key) => {
      if (applying) return;
      if (key === "profile" || SYNCED_PREFS.includes(key)) noteChange();
    });
  }

  async function runBoot() {
    state = {
      status: "checking",
      database: "unknown",
      message: "Checking backend...",
      lastSync: state.lastSync,
      base: null,
    };
    emit();

    if (!signedIn()) {
      state = {
        status: "signedout",
        database: "none",
        message: "You can use the IDE without an account. Sign in or register to save projects to your account.",
        lastSync: state.lastSync,
        base: null,
      };
      emit();
      return state;
    }

    const health = await NS.api.probe(true);
    if (!health.online) {
      state = {
        status: "offline",
        database: "unknown",
        message: "Backend is offline. Projects stay in this browser until you sign in and the server is available.",
        lastSync: state.lastSync,
        base: null,
      };
      emit();
      scheduleRetry();
      return state;
    }

    if (health.health && health.health.databaseUp === false) {
      state = {
        status: "degraded",
        database: "unavailable",
        message: "Server is running, but MongoDB is unavailable. Projects stay local for now.",
        lastSync: state.lastSync,
        base: health.base,
      };
      emit();
      scheduleRetry();
      return state;
    }

    state = {
      status: "syncing",
      database: "mongodb",
      message: "Reading the MongoDB workspace…",
      lastSync: state.lastSync,
      base: health.base,
    };
    emit();

    let workspace;
    try {
      workspace = await NS.api.get("/workspace", { timeout: 25000 });
    } catch (err) {
      state = {
        status: "degraded",
        database: "unavailable",
        message: "Could not load account workspace: " + (err.message || "unknown error") + ". Using local browser data.",
        lastSync: state.lastSync,
        base: health.base,
      };
      emit();
      scheduleRetry();
      return state;
    }

    const local = await NS.db.exportAll();
    const backendProjects = Array.isArray(workspace.projects) ? workspace.projects : [];

    if (!backendProjects.length && !workspace.executions?.length && !workspace.settings?.updatedAt &&
        (local.projects.length || local.executions.length || readDirty())) {
      state = {
        status: "syncing",
        database: "mongodb",
        message: "Seeding MongoDB from this browser…",
        lastSync: state.lastSync,
        base: health.base,
      };
      emit();
      await pushNow(true);
      return state;
    }

    if (readDirty()) {
      if (!initialized()) {
        // Import offline work on first connection without dropping server-only IDs.
        const merge = (server, browser) =>
          Array.from(new Map([...server, ...browser].map(item => [item.id, item])).values());
        await NS.db.hydrate({
          projects: merge(backendProjects, local.projects),
          executions: merge(workspace.executions || [], local.executions)
            .sort((a, b) => b.timestamp - a.timestamp).slice(0, 200),
          replace: true,
        });
      }
      await pushNow(true);
      return state;
    }

    await hydrate(workspace);
    setDirty(false);
    markInitialized();
    state = {
      status: "online",
      database: "mongodb",
      message: "Projects, history and profile settings are saved to your account.",
      lastSync: workspace.syncedAt || Date.now(),
      base: health.base,
    };
    emit();
    return state;
  }

  async function boot() {
    if (bootPromise) return bootPromise;
    subscribePrefs();
    bootPromise = runBoot().catch((err) => {
      state = {
        status: "degraded",
        database: "unknown",
        message: "Backend sync failed: " + (err.message || "unknown error") + ". Using IndexedDB.",
        lastSync: state.lastSync,
        base: NS.api ? NS.api.base() : null,
      };
      emit();
      scheduleRetry();
      return state;
    });
    const result = await bootPromise;
    if (!result || result.status === "offline" || result.status === "degraded") {
      bootPromise = null;
    }
    return result;
  }

  function retry() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    bootPromise = null;
    return boot();
  }

  window.addEventListener("online", () => {
    bootPromise = null;
    boot().catch(() => {});
  });

  const sync = {
    boot,
    retry,
    pushNow,
    noteChange,
    status() {
      return Object.assign({}, state);
    },
    isOnline() {
      return state.status === "online" || state.status === "syncing";
    },
    isSynced() {
      return state.status === "online" && state.database === "mongodb";
    },
    base() {
      return state.base;
    },
    settingsKeys: SYNCED_PREFS.slice(),
  };

  NS.sync = sync;
})();
