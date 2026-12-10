/* DEVNEX — Pyodide worker. Runs Python off the main thread so the IDE stays responsive. */
"use strict";

let pyodide = null;
let booting = null;

const PYODIDE_VERSION = "0.26.4";
const INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v" + PYODIDE_VERSION + "/full/";

function post(type, payload) {
  self.postMessage(Object.assign({ type }, payload || {}));
}

function normalize(text) {
  const value = String(text == null ? "" : text);
  return value.endsWith("\n") ? value : value + "\n";
}

async function boot() {
  if (pyodide) return pyodide;
  if (booting) return booting;
  booting = (async () => {
    post("status", { phase: "loading", message: "Loading the Python runtime (WebAssembly)…" });
    try {
      importScripts(INDEX_URL + "pyodide.js");
    } catch (err) {
      throw new Error("Could not download the Pyodide runtime. Check your connection or CSP settings.");
    }
    pyodide = await loadPyodide({ indexURL: INDEX_URL });
    post("status", { phase: "ready", message: "Python " + pyodide.version + " ready." });
    return pyodide;
  })();
  try {
    return await booting;
  } finally {
    booting = null;
  }
}

self.onmessage = async (event) => {
  const data = event.data || {};

  if (data.type === "ping") {
    post("pong");
    return;
  }

  if (data.type !== "run") return;

  const started = Date.now();
  try {
    const py = await boot();
    const inputLines = String(data.stdin || "").split(/\r?\n/);
    let inputIndex = 0;

    if (typeof py.setStdin === "function") {
      py.setStdin({
        stdin: () => {
          if (inputIndex >= inputLines.length) return "";
          const line = inputLines[inputIndex];
          inputIndex += 1;
          return line;
        },
        isatty: false,
      });
    }

    if (typeof py.setStdout === "function") {
      py.setStdout({
        batched: (text) => post("stdout", { text: normalize(text) }),
      });
    }

    if (typeof py.setStderr === "function") {
      py.setStderr({
        batched: (text) => post("stderr", { text: normalize(text) }),
      });
    }

    post("status", { phase: "running", message: "Executing Python…" });
    let result;
    try {
      result = await py.runPythonAsync(String(data.code || ""));
    } catch (err) {
      post("error", {
        message: err && err.message ? err.message : String(err),
        traceback: err && err.stack ? err.stack : "",
      });
      post("done", { duration: Date.now() - started, status: "error" });
      return;
    }

    if (result !== undefined && result !== null && typeof result !== "function") {
      try {
        post("result", { text: String(result) });
      } catch (err) {
        /* proxy values are not printable */
      }
    }
    if (result && typeof result.destroy === "function") {
      try { result.destroy(); } catch (err) { /* ignore */ }
    }

    post("done", { duration: Date.now() - started, status: "success" });
  } catch (err) {
    post("error", {
      message: err && err.message ? err.message : String(err),
      traceback: err && err.stack ? err.stack : "",
    });
    post("done", { duration: Date.now() - started, status: "error" });
  }
};

self.addEventListener("error", (event) => {
  post("fatal", { message: event.message || "Python worker error" });
});
