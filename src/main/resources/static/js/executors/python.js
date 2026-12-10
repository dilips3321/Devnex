/* DEVNEX — Python executor (Pyodide in a dedicated worker) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  NS.executors = NS.executors || {};

  let worker = null;
  let workerBroken = false;

  function workerUrl() {
    return NS.dom.basePath() + "js/executors/python-worker.js";
  }

  function ensureWorker() {
    if (worker) return worker;
    if (workerBroken) throw new Error("The Python worker failed to start. Reload the page to try again.");
    worker = new Worker(workerUrl());
    worker.addEventListener("error", () => {
      workerBroken = true;
    });
    return worker;
  }

  function execute(ctx) {
    return new Promise((resolve) => {
      let settled = false;
      let runTimer = null;
      let loadTimer = null;
      let startedAt = performance.now();
      let current;

      try {
        current = ensureWorker();
      } catch (err) {
        ctx.emit("error", err.message);
        resolve({ status: "error" });
        return;
      }

      const finish = (status, duration) => {
        if (settled) return;
        settled = true;
        clearTimeout(runTimer);
        clearTimeout(loadTimer);
        current.removeEventListener("message", onMessage);
        current.removeEventListener("error", onError);
        resolve({ status: status || "success", duration: duration == null ? performance.now() - startedAt : duration });
      };

      const onError = (event) => {
        workerBroken = true;
        ctx.emit("error", "Python worker error: " + (event.message || "unknown error"));
        if (worker) {
          worker.terminate();
          worker = null;
        }
        finish("error");
      };

      const onMessage = (event) => {
        const data = event.data || {};
        switch (data.type) {
          case "status":
            if (data.phase === "loading") {
              ctx.emit("system", data.message || "Loading Python…");
              loadTimer = setTimeout(() => {
                ctx.emit("error", "The Python runtime took too long to load. Check your connection and try again.");
                if (worker) {
                  worker.terminate();
                  worker = null;
                }
                finish("error");
              }, 120000);
            } else if (data.phase === "ready") {
              clearTimeout(loadTimer);
              ctx.emit("system", data.message || "Python ready.");
            } else if (data.phase === "running") {
              clearTimeout(loadTimer);
              runTimer = setTimeout(() => {
                ctx.emit("error", "Execution exceeded " + Math.round(ctx.timeout / 1000) + "s. The Python worker was terminated.");
                if (worker) {
                  worker.terminate();
                  worker = null;
                }
                finish("error");
              }, ctx.timeout || 20000);
            }
            break;
          case "stdout":
            ctx.emit("stdout", data.text || "");
            break;
          case "stderr":
            ctx.emit("stderr", data.text || "");
            break;
          case "result":
            if (data.text) ctx.emit("result", data.text);
            break;
          case "error":
            ctx.emit("error", data.message || "Python error");
            if (data.traceback) ctx.emit("stderr", data.traceback);
            break;
          case "fatal":
            workerBroken = true;
            ctx.emit("error", data.message || "Python runtime failed.");
            finish("error");
            break;
          case "done":
            if (data.status === "success") ctx.emit("success", "Python finished in " + NS.format.duration(data.duration || (performance.now() - startedAt)) + ".");
            finish(data.status || "success", data.duration);
            break;
          default:
            break;
        }
      };

      current.addEventListener("message", onMessage);
      current.addEventListener("error", onError);

      ctx.onStop(() => {
        ctx.emit("warn", "Python execution stopped. The runtime was terminated.");
        if (worker) {
          worker.terminate();
          worker = null;
        }
        finish("cancelled");
      });

      ctx.emit("system", "Python · starting Pyodide worker (first run downloads the runtime).");
      current.postMessage({ type: "run", code: ctx.code, stdin: ctx.stdin || "" });
    });
  }

  NS.executors.python = { execute };
})();
