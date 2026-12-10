/* DEVNEX — Remote executor (Piston-compatible API, no keys shipped) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  NS.executors = NS.executors || {};

  const CACHE_TTL = 6 * 60 * 60 * 1000;
  const JUDGE0_BASE = "https://ce.judge0.com";
  const JUDGE0_IDS = {
    java: 62,
    c: 50,
    cpp: 54,
    csharp: 51,
    go: 60,
    php: 68,
    ruby: 72,
    kotlin: 78,
    rust: 73,
  };

  function isDefaultPiston(base) {
    try {
      return /(^|\.)emkc\.org$/i.test(new URL(base).hostname);
    } catch (err) {
      return false;
    }
  }

  function encodeBase64(text) {
    const bytes = new TextEncoder().encode(text == null ? "" : String(text));
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function decodeBase64(text) {
    if (!text) return "";
    try {
      const binary = atob(text);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new TextDecoder("utf-8").decode(bytes);
    } catch (err) {
      return "";
    }
  }

  function endpoint() {
    return String(NS.prefs.get("remoteEndpoint") || "https://emkc.org/api/v2/piston").replace(/\/+$/, "");
  }

  function headers() {
    const list = { "Content-Type": "application/json" };
    const token = NS.prefs.get("remoteToken");
    if (token) list.Authorization = "Bearer " + token;
    return list;
  }

  function cacheKey(base) {
    return "devnex.piston.runtimes." + base.replace(/[^a-z0-9]/gi, "_");
  }

  function readCache(base) {
    try {
      const raw = sessionStorage.getItem(cacheKey(base));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.time || Date.now() - parsed.time > CACHE_TTL) return null;
      return parsed.runtimes;
    } catch (err) {
      return null;
    }
  }

  function writeCache(base, runtimes) {
    try {
      sessionStorage.setItem(cacheKey(base), JSON.stringify({ time: Date.now(), runtimes }));
    } catch (err) {
      /* ignore quota */
    }
  }

  async function fetchRuntimes(ctx) {
    const base = endpoint();
    const cached = readCache(base);
    if (cached) return cached;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    if (ctx && ctx.onStop) ctx.onStop(() => controller.abort());
    try {
      const response = await fetch(base + "/runtimes", {
        headers: headers(),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(httpMessage(response.status));
      }
      const list = await response.json();
      if (!Array.isArray(list)) throw new Error("The execution endpoint returned an unexpected runtimes payload.");
      writeCache(base, list);
      return list;
    } finally {
      clearTimeout(timer);
      if (ctx && ctx.onStop) ctx.onStop(null);
    }
  }

  function httpMessage(status) {
    if (status === 401 || status === 403) return "The execution service rejected the request (HTTP " + status + "). Check the API token in Settings.";
    if (status === 429) return "The execution service rate limit was reached (HTTP 429). Wait a moment and try again.";
    if (status === 413) return "The code or input is too large for the execution service (HTTP 413).";
    if (status >= 500) return "The execution service is unavailable (HTTP " + status + "). Try again later.";
    return "The execution service returned HTTP " + status + ".";
  }

  function findRuntime(runtimes, id) {
    const wanted = NS.languages.pistonName(id);
    if (!wanted) return null;
    const target = wanted.toLowerCase();
    let match = runtimes.find((runtime) => String(runtime.language).toLowerCase() === target);
    if (!match) {
      match = runtimes.find((runtime) =>
        (runtime.aliases || []).some((alias) => String(alias).toLowerCase() === target)
      );
    }
    // Prefer a stable, non-experimental runtime.
    if (Array.isArray(match)) match = match[0];
    return match || null;
  }

  async function runJudge0(ctx, notice) {
    const lang = ctx.language;
    const id = JUDGE0_IDS[lang];
    const started = performance.now();

    ctx.emit("system", "Remote execution · Judge0 CE · " + JUDGE0_BASE);
    if (notice) ctx.emit("warn", notice);
    ctx.emit("system", "No code is simulated. Requests leave this browser only for languages that need a server runtime.");

    if (!id) {
      ctx.emit("error", "The Judge0 fallback does not provide a runtime for " + NS.languages.get(lang).name + ".");
      return { status: "error" };
    }

    if (!navigator.onLine) {
      ctx.emit("error", "You appear to be offline. Remote runtimes require a network connection.");
      return { status: "error" };
    }

    const runTimeout = Math.max(1000, Math.min(30000, Number(NS.prefs.get("runTimeout") || 12) * 1000));
    const controller = new AbortController();
    let abortedByUser = false;
    const hardTimeout = setTimeout(() => controller.abort(), runTimeout + 20000);
    if (ctx.onStop) {
      ctx.onStop(() => {
        abortedByUser = true;
        controller.abort();
      });
    }

    let response;
    try {
      ctx.emit("system", "Sending request to Judge0 CE…");
      response = await fetch(JUDGE0_BASE + "/submissions?base64_encoded=true&wait=true", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_code: encodeBase64(ctx.code),
          language_id: id,
          stdin: encodeBase64(ctx.stdin || ""),
        }),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(hardTimeout);
      if (err.name === "AbortError") {
        ctx.emit("warn", abortedByUser ? "Remote execution cancelled." : "The Judge0 fallback timed out.");
        return { status: abortedByUser ? "cancelled" : "error" };
      }
      ctx.emit("error", "The request to the Judge0 fallback failed: " + err.message);
      return { status: "error" };
    } finally {
      clearTimeout(hardTimeout);
      if (ctx.onStop) ctx.onStop(null);
    }

    if (!response.ok) {
      let detail = "";
      try {
        const body = await response.json();
        if (body && body.error) detail = " " + body.error;
        else if (body && body.message) detail = " " + body.message;
      } catch (err) {
        /* non-JSON */
      }
      ctx.emit("error", "The Judge0 fallback returned HTTP " + response.status + "." + detail);
      return { status: "error" };
    }

    let result;
    try {
      result = await response.json();
    } catch (err) {
      ctx.emit("error", "The Judge0 fallback returned a response that could not be parsed.");
      return { status: "error" };
    }

    const stdout = decodeBase64(result.stdout);
    const stderr = decodeBase64(result.stderr);
    const compileOutput = decodeBase64(result.compile_output);
    const message = decodeBase64(result.message);

    if (compileOutput) ctx.emit("stderr", compileOutput.trimEnd());
    if (stdout) ctx.emit("stdout", stdout.trimEnd());
    if (stderr) ctx.emit("stderr", stderr.trimEnd());
    if (message) ctx.emit("warn", message);

    const status = result.status || {};
    const statusId = Number(status.id);
    const duration = result.time ? Math.max(1, parseFloat(result.time) * 1000) : performance.now() - started;

    if (statusId === 3) {
      ctx.emit("success", "Judge0 CE finished in " + NS.format.duration(duration) + ".");
      return { status: "success", duration };
    }
    if (statusId === 6) {
      ctx.emit("error", "Compilation failed.");
      if (lang === "java" && /should be declared in a file named/i.test(compileOutput)) {
        ctx.emit(
          "system",
          "Judge0 CE submits Java as Main.java. Rename the public class to Main, remove the public modifier, or use a Piston endpoint that preserves file names."
        );
      }
      return { status: "error", duration };
    }
    if (statusId === 5) {
      ctx.emit("error", "Time limit exceeded on the Judge0 runtime.");
      return { status: "error", duration };
    }
    if (statusId === 13) {
      ctx.emit("error", "The Judge0 runtime reported an internal error.");
      return { status: "error", duration };
    }

    ctx.emit("error", "Process exited with status: " + (status.description || "unknown") + ".");
    if (!stdout && !stderr && !compileOutput) {
      ctx.emit("system", "No output was captured. The program may require input or environment resources that are unavailable.");
    }
    return { status: "error", duration };
  }

  async function runBackend(ctx) {
    const started = performance.now();
    const runTimeout = Math.max(1000, Math.min(30000, Number(NS.prefs.get("runTimeout") || 12) * 1000));
    const controller = new AbortController();
    let abortedByUser = false;
    const hardTimeout = setTimeout(() => controller.abort(), runTimeout + 45000);
    if (ctx.onStop) {
      ctx.onStop(() => {
        abortedByUser = true;
        controller.abort();
      });
    }

    ctx.emit("system", "Remote execution · DEVNEX Spring Boot proxy · " + NS.api.base());
    ctx.emit("system", "No code is simulated. The proxy sends the request to the configured runtime; the browser never needs the server token.");

    let result;
    try {
      result = await NS.api.execute(
        {
          language: ctx.language,
          code: ctx.code,
          stdin: ctx.stdin || "",
          fileName: (ctx.file && ctx.file.name) || NS.languages.get(ctx.language).defaultFile,
          compileTimeout: 10000,
          runTimeout: runTimeout,
        },
        { signal: controller.signal }
      );
    } catch (err) {
      if (err.name === "AbortError") {
        ctx.emit("warn", abortedByUser ? "Remote execution cancelled." : "The Spring Boot execution proxy timed out.");
        return { status: abortedByUser ? "cancelled" : "error" };
      }
      ctx.emit("error", "Spring Boot execution proxy failed: " + err.message);
      if (err.status === 502) {
        ctx.emit("system", "Check the Piston/Judge0 configuration on the backend, or set a reachable endpoint in Settings.");
      }
      return { status: "error" };
    } finally {
      clearTimeout(hardTimeout);
      if (ctx.onStop) ctx.onStop(null);
    }

    const compile = result.compile;
    const run = result.run || {};
    if (compile && compile.output) {
      ctx.emit("system", "Compiler output");
      ctx.emit(compile.code === 0 ? "stdout" : "stderr", compile.output.trim());
    }
    if (compile && compile.code !== 0) {
      ctx.emit("error", "Compilation failed with exit code " + compile.code + ".");
      return { status: "error", duration: performance.now() - started };
    }

    if (run.stdout) ctx.emit("stdout", run.stdout.trimEnd());
    if (run.stderr) ctx.emit("stderr", run.stderr.trimEnd());
    if (result.message) ctx.emit("warn", result.message);

    const duration = performance.now() - started;
    const engineLabel = result.engine === "judge0" ? "Judge0 CE" : result.engine === "piston" ? "Piston" : "Spring Boot proxy";
    if (run.code === 0 || run.code == null) {
      ctx.emit("success", engineLabel + " via Spring Boot finished in " + NS.format.duration(duration) + (run.signal ? " · " + run.signal : "") + ".");
      return { status: "success", duration };
    }

    ctx.emit("error", "Process exited with code " + run.code + (run.signal ? " (" + run.signal + ")" : "") + ".");
    if (!run.stdout && !run.stderr && !(compile && compile.output)) {
      ctx.emit("system", "No output was captured. The program may require input or environment resources that are unavailable.");
    }
    return { status: "error", duration };
  }

  async function execute(ctx) {
    if (NS.api && NS.api.isOnline()) {
      return runBackend(ctx);
    }

    const base = endpoint();
    const lang = ctx.language;
    const pistonName = NS.languages.pistonName(lang);
    const started = performance.now();

    if (!pistonName) {
      ctx.emit("error", "No remote runtime is mapped for " + NS.languages.get(lang).name + ".");
      return { status: "error" };
    }

    if (isDefaultPiston(base) && !NS.prefs.get("remoteToken")) {
      return runJudge0(
        ctx,
        "The public Piston API at emkc.org is whitelist-only since February 2026, so DEVNEX uses its keyless Judge0 CE fallback. Set a Piston-compatible endpoint (and a token if your host requires one) in Settings to use Piston."
      );
    }

    ctx.emit("system", "Remote execution · " + base);
    ctx.emit("system", "No code is simulated. Requests leave this browser only for languages that need a server runtime.");

    let runtimes;
    try {
      runtimes = await fetchRuntimes(ctx);
    } catch (err) {
      if (err.name === "AbortError") {
        ctx.emit("warn", "Request cancelled.");
        return { status: "cancelled" };
      }
      if (isDefaultPiston(base)) {
        return runJudge0(ctx, "Piston could not be reached (" + err.message + "), so DEVNEX switched to the Judge0 CE fallback.");
      }
      ctx.emit("error", "Could not reach the execution service: " + err.message);
      ctx.emit("system", "Configure a Piston-compatible endpoint in Settings → Execution. DEVNEX never ships secret keys.");
      return { status: "error" };
    }

    const runtime = findRuntime(runtimes, lang);
    if (!runtime) {
      const available = runtimes
        .slice(0, 40)
        .map((item) => item.language)
        .filter((value, index, arr) => arr.indexOf(value) === index)
        .join(", ");
      ctx.emit("error", "The endpoint does not provide a runtime for " + NS.languages.get(lang).name + ".");
      ctx.emit("system", "Available runtimes include: " + (available || "none reported") + ".");
      return { status: "error" };
    }

    ctx.emit("system", "Runtime: " + runtime.language + " " + runtime.version + (runtime.runtime ? " (" + runtime.runtime + ")" : ""));

    const runTimeout = Math.max(1000, Math.min(30000, Number(NS.prefs.get("runTimeout") || 12) * 1000));
    const compileTimeout = 10000;
    const controller = new AbortController();
    let abortedByUser = false;
    const hardTimeout = setTimeout(() => controller.abort(), runTimeout + compileTimeout + 15000);
    if (ctx.onStop) {
      ctx.onStop(() => {
        abortedByUser = true;
        controller.abort();
      });
    }

    const payload = {
      language: runtime.language,
      version: runtime.version,
      files: [
        {
          name: (ctx.file && ctx.file.name) || NS.languages.get(lang).defaultFile,
          content: ctx.code,
        },
      ],
      stdin: ctx.stdin || "",
      args: [],
      compile_timeout: compileTimeout,
      run_timeout: runTimeout,
    };

    if (!navigator.onLine) {
      clearTimeout(hardTimeout);
      ctx.emit("error", "You appear to be offline. Remote runtimes require a network connection.");
      return { status: "error" };
    }

    let response;
    try {
      ctx.emit("system", "Sending request to the remote runtime…");
      response = await fetch(base + "/execute", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(hardTimeout);
      if (err.name === "AbortError") {
        ctx.emit("warn", "Remote execution cancelled.");
        return { status: "cancelled" };
      }
      ctx.emit("error", "The request to the execution service failed: " + err.message);
      return { status: "error" };
    } finally {
      clearTimeout(hardTimeout);
      if (ctx.onStop) ctx.onStop(null);
    }

    if (!response.ok) {
      let detail = "";
      try {
        const body = await response.json();
        if (body && body.message) detail = " " + body.message;
      } catch (err) {
        /* non-JSON */
      }
      if (isDefaultPiston(base) && (response.status === 401 || response.status === 403)) {
        return runJudge0(ctx, "Piston rejected the request (HTTP " + response.status + "). Using the keyless Judge0 CE fallback.");
      }
      ctx.emit("error", httpMessage(response.status) + detail);
      return { status: "error" };
    }

    let result;
    try {
      result = await response.json();
    } catch (err) {
      ctx.emit("error", "The execution service returned a response that could not be parsed.");
      return { status: "error" };
    }

    const compile = result.compile;
    const run = result.run || {};

    if (compile && compile.output) {
      ctx.emit("system", "Compiler output");
      ctx.emit(compile.code === 0 ? "stdout" : "stderr", compile.output.trim());
    }

    if (compile && compile.code !== 0) {
      ctx.emit("error", "Compilation failed with exit code " + compile.code + ".");
      return { status: "error", duration: performance.now() - started };
    }

    if (run.stdout) ctx.emit("stdout", run.stdout.trimEnd());
    if (run.stderr) ctx.emit("stderr", run.stderr.trimEnd());

    if (result.message) {
      ctx.emit("warn", result.message);
    }

    const duration = performance.now() - started;
    if (run.code === 0 || run.code == null) {
      ctx.emit("success", "Remote process finished in " + NS.format.duration(duration) + (run.signal ? " · " + run.signal : "") + ".");
      return { status: "success", duration };
    }

    ctx.emit("error", "Process exited with code " + run.code + (run.signal ? " (" + run.signal + ")" : "") + ".");
    if (!run.stdout && !run.stderr) {
      ctx.emit("system", "No output was captured. The program may require input or environment resources that are unavailable.");
    }
    return { status: "error", duration };
  }

  NS.executors.remote = { execute, runBackend, runJudge0, fetchRuntimes, findRuntime, endpoint, JUDGE0_BASE, JUDGE0_IDS };
})();
