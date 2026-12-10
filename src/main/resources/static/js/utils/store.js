/* DEVNEX — Lightweight preferences (localStorage only) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const BASE_PREFIX = "devnex.";
  const USER_SCOPED = new Set(["profile", "lastProject", "recentFiles", "projectsView", "projectsSort", "onboarded", "seeded"]);

  function scopeId() {
    try {
      const raw = localStorage.getItem("devnex.authUser") || sessionStorage.getItem("devnex.authUser") || "null";
      const user = JSON.parse(raw);
      if (user && user.id) return "user_" + user.id;
    } catch (_) {}
    return "guest";
  }
  function prefixFor(key) {
    return BASE_PREFIX + (USER_SCOPED.has(key) ? (scopeId() + ".") : "");
  }

  const DEFAULTS = {
    theme: "system",
    fontSize: 13.5,
    tabSize: 2,
    wordWrap: false,
    minimap: true,
    ligatures: true,
    lineNumbers: true,
    autosave: true,
    formatOnSave: false,
    bracketPairs: true,
    stickyScroll: true,
    explorerWidth: 250,
    consoleHeight: 238,
    explorerOpen: true,
    consoleOpen: true,
    remoteEndpoint: "https://emkc.org/api/v2/piston",
    remoteToken: "",
    runTimeout: 12,
    lastProject: "",
    recentFiles: [],
    profile: {
      name: "Devnex Developer",
      handle: "@developer",
      email: "",
      bio: "Building things for the web, one language at a time.",
      joined: Date.now(),
    },
    projectsView: "grid",
    projectsSort: "updated",
    sidebarCollapsed: false,
    onboarded: false,
  };

  const listeners = new Set();
  const cache = {};

  function readRaw(key) {
    try {
      return localStorage.getItem(prefixFor(key) + key);
    } catch (err) {
      return null;
    }
  }

  function writeRaw(key, value) {
    try {
      localStorage.setItem(prefixFor(key) + key, value);
      return true;
    } catch (err) {
      return false;
    }
  }

  function get(key, fallback) {
    if (Object.prototype.hasOwnProperty.call(cache, key)) return cache[key];
    const raw = readRaw(key);
    let value;
    if (raw === null) {
      value = DEFAULTS[key] !== undefined ? clone(DEFAULTS[key]) : fallback;
    } else {
      try {
        value = JSON.parse(raw);
      } catch (err) {
        value = raw;
      }
    }
    cache[key] = value;
    return value;
  }

  function set(key, value) {
    cache[key] = value;
    const ok = writeRaw(key, JSON.stringify(value));
    listeners.forEach((fn) => {
      try {
        fn(key, value);
      } catch (err) {
        console.warn("[DEVNEX] preference listener failed", err);
      }
    });
    if (ok) {
      document.dispatchEvent(new CustomEvent("devnex:pref", { detail: { key, value } }));
    }
    return ok;
  }

  function update(patch) {
    Object.keys(patch).forEach((key) => set(key, patch[key]));
    return all();
  }

  function all() {
    const result = Object.assign({}, DEFAULTS);
    Object.keys(DEFAULTS).forEach((key) => {
      result[key] = get(key);
    });
    return result;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function reset(keys) {
    const list = keys || Object.keys(DEFAULTS);
    list.forEach((key) => {
      cache[key] = clone(DEFAULTS[key]);
      try {
        localStorage.removeItem(PREFIX + key);
      } catch (err) {
        /* ignore */
      }
    });
  }

  function clone(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (err) {
      return value;
    }
  }

  function theme() {
    const pref = get("theme");
    if (pref === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return pref === "dark" ? "dark" : "light";
  }

  function clearScope() { for (const k of Object.keys(cache)) delete cache[k]; }
  const prefs = { get, set, update, all, subscribe, reset, theme, defaults: DEFAULTS, clearScope };

  NS.prefs = prefs;

  // Keep system theme in sync when the user follows the OS.
  try {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (get("theme") === "system") {
        document.dispatchEvent(new CustomEvent("devnex:theme", { detail: { theme: theme(), source: "system" } }));
      }
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  } catch (err) {
    /* no matchMedia */
  }
})();
