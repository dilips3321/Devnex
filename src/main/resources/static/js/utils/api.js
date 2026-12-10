/* DEVNEX — Spring Boot API client */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});

  const OVERRIDE_KEY = "devnex.apiBase";
  const PROBE_TIMEOUT = 2000;
  let base = null;
  let online = false;
  let health = null;
  let lastProbe = 0;
  let probePromise = null;

  function override() {
    try {
      return (localStorage.getItem(OVERRIDE_KEY) || "").replace(/\/+$/, "");
    } catch (err) {
      return "";
    }
  }

  function isLocalHost() {
    return /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);
  }

  function candidates() {
    const list = [];
    const configured = override();
    if (configured) return [configured];

    if (isLocalHost()) {
      // The static dev server runs on a different port from Spring Boot. Do not
      // probe same-origin there, because a 404 probe pollutes the browser console.
      const port = window.location.port;
      if (/^https?:$/i.test(window.location.protocol) && port === "8090") {
        list.push(window.location.origin.replace(/\/+$/, "") + "/api");
      }
      // Only the documented local port. A different port is an explicit
      // Devnex.api.setBase(...) choice, so unrelated localhost services are
      // never probed and never produce stray 401s.
      list.push("http://127.0.0.1:8090/api");
    } else if (/^https?:$/i.test(window.location.protocol)) {
      list.push(window.location.origin.replace(/\/+$/, "") + "/api");
    }

    return list.filter((value, index, all) => value && all.indexOf(value) === index);
  }

  function timeoutSignal(ms, external) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    let onAbort = null;
    if (external) {
      if (external.aborted) controller.abort();
      else {
        onAbort = () => controller.abort();
        external.addEventListener("abort", onAbort, { once: true });
      }
    }
    return {
      signal: controller.signal,
      done() {
        clearTimeout(timer);
        if (external && onAbort) external.removeEventListener("abort", onAbort);
      },
    };
  }

  async function probe(force) {
    if (!force && online && Date.now() - lastProbe < 5000) {
      return { online: true, base, health };
    }
    if (probePromise && !force) return probePromise;

    probePromise = (async () => {
      const list = candidates();

      // Probe every candidate at once. Sequential probes made an offline boot
      // wait for the full timeout of each address, which delayed local render.
      const attempts = list.map(async (candidate) => {
        const timed = timeoutSignal(PROBE_TIMEOUT);
        try {
          const response = await fetch(candidate + "/health", {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: timed.signal,
          });
          if (!response.ok) throw new Error("HTTP " + response.status);
          const type = response.headers.get("content-type") || "";
          if (!type.includes("json")) throw new Error("Not JSON");
          const data = await response.json();
          if (!data || data.status !== "ok" || data.service !== "devnex-server") throw new Error("Not DEVNEX");
          return { candidate, data };
        } finally {
          timed.done();
        }
      });

      try {
        const found = await Promise.any(attempts);
        base = found.candidate;
        online = true;
        health = found.data;
        lastProbe = Date.now();
        return { online: true, base, health };
      } catch (err) {
        base = null;
        online = false;
        health = null;
        lastProbe = Date.now();
        return { online: false, base: null, health: null };
      }
    })();

    try {
      return await probePromise;
    } finally {
      probePromise = null;
    }
  }

  function authToken() {
    try { return (NS.auth && NS.auth.getToken && NS.auth.getToken()) || localStorage.getItem("devnex.authToken") || ""; } catch (_) { return ""; }
  }

  async function request(path, options) {
    const opts = options || {};
    if (!base || !online) {
      const next = await probe(false);
      if (!next.online) throw new Error("The Spring Boot backend is offline.");
    }
    const timed = timeoutSignal(opts.timeout || 20000, opts.signal);
    const headers = Object.assign({ Accept: "application/json" }, opts.headers || {});
    const token = authToken();
    if (token && !headers.Authorization) headers.Authorization = "Bearer " + token;
    let body;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }

    try {
      const response = await fetch(base + path, {
        method: opts.method || "GET",
        headers,
        body,
        cache: "no-store",
        signal: timed.signal,
      });
      const text = await response.text();
      let payload = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch (err) {
          payload = { message: text.slice(0, 240) };
        }
      }
      if (!response.ok) {
        const error = new Error((payload && (payload.message || payload.error)) || "HTTP " + response.status);
        error.status = response.status;
        error.payload = payload;
        throw error;
      }
      return payload;
    } catch (err) {
      if (err.name === "AbortError" && !(opts.signal && opts.signal.aborted)) {
        online = false;
      } else if (err.name !== "AbortError" && !opts.signal) {
        online = false;
      }
      throw err;
    } finally {
      timed.done();
    }
  }

  function get(path, options) {
    return request(path, Object.assign({}, options, { method: "GET" }));
  }

  function post(path, body, options) {
    return request(path, Object.assign({}, options, { method: "POST", body }));
  }

  function put(path, body, options) {
    return request(path, Object.assign({}, options, { method: "PUT", body }));
  }

  function del(path, options) {
    return request(path, Object.assign({}, options, { method: "DELETE" }));
  }

  function execute(payload, options) {
    return post("/execute", payload, Object.assign({ timeout: 70000 }, options));
  }

  async function authRegister(payload) {
    const next = await probe(true);
    if (!next.online) throw new Error("The Spring Boot backend is offline.");
    return post("/auth/register", payload);
  }

  async function authLogin(payload) {
    const next = await probe(true);
    if (!next.online) throw new Error("The Spring Boot backend is offline.");
    return post("/auth/login", payload);
  }

  const api = {
    probe,
    request,
    get,
    post,
    put,
    del,
    execute,
    authRegister,
    authLogin,
    base() {
      return base;
    },
    health() {
      return health;
    },
    isOnline() {
      return online;
    },
    markOffline() {
      online = false;
    },
    candidates,
    override,
    setBase(value) {
      try {
        if (value) localStorage.setItem(OVERRIDE_KEY, String(value).replace(/\/+$/, ""));
        else localStorage.removeItem(OVERRIDE_KEY);
      } catch (err) {
        /* ignore */
      }
      base = null;
      online = false;
      lastProbe = 0;
    },
  };

  NS.api = api;
})();
