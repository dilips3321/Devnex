/* DEVNEX — Execution orchestrator */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  NS.executors = NS.executors || {};

  const modeToExecutor = {
    web: "web",
    typescript: "typescript",
    python: "python",
    sql: "sql",
    remote: "remote",
  };

  const runner = {
    active: null,

    isRunning() {
      return Boolean(runner.active);
    },

    runtimeInfo(language) {
      const lang = NS.languages.get(language);
      if (lang.mode === "data") {
        return { label: "Not executable", kind: "none", engine: lang.engine };
      }
      if (lang.mode === "remote") {
        return { label: "Remote runtime", kind: "remote", engine: lang.engine };
      }
      return { label: "In-browser", kind: "native", engine: lang.engine };
    },

    async run(options) {
      if (runner.active) {
        return { status: "busy", message: "An execution is already running." };
      }

      const opts = options || {};
      const language = opts.language || "plaintext";
      const lang = NS.languages.get(language);
      const file = opts.file || null;
      const project = opts.project || { files: [] };
      const output = [];
      const started = performance.now();

      const emit = (type, text) => {
        const isTable = type === "table" && text && typeof text === "object";
        const value = text == null ? "" : isTable ? text : String(text);
        const summary = isTable
          ? "[" + (text.columns || []).length + " columns] " + (text.values || []).length + " rows"
          : value;
        output.push({ type, text: summary });
        if (typeof opts.onOutput === "function") {
          try {
            opts.onOutput(type, value);
          } catch (err) {
            console.warn("[DEVNEX] output handler failed", err);
          }
        }
      };

      const setPreview = (html) => {
        if (typeof opts.onPreview === "function") opts.onPreview(html);
      };

      if (lang.mode === "data") {
        emit("error", lang.name + " files are not executable. Create an HTML, Python, SQL or remote-language file to run code.");
        return { status: "error", output, language, duration: 0 };
      }

      const executorName = modeToExecutor[lang.mode];
      const executor = NS.executors[executorName];
      if (!executor) {
        emit("error", "No executor is registered for " + lang.name + ".");
        return { status: "error", output, language, duration: 0 };
      }

      let stopFn = null;
      let stopped = false;
      const cleanups = [];
      const runCleanups = () => {
        while (cleanups.length) {
          const fn = cleanups.pop();
          try {
            fn();
          } catch (err) {
            console.warn("[DEVNEX] cleanup handler failed", err);
          }
        }
      };
      const ctx = {
        language,
        code: opts.code || "",
        stdin: opts.stdin || "",
        project,
        file,
        frame: opts.frame || null,
        timeout: opts.timeout || Math.max(15000, Number(NS.prefs.get("runTimeout") || 12) * 1000),
        emit,
        setPreview,
        onStop(fn) {
          if (typeof fn === "function") stopFn = fn;
          else if (fn === null) stopFn = null;
        },
        registerCleanup(fn) {
          if (typeof fn === "function") cleanups.push(fn);
        },
      };

      const active = {
        started,
        language,
        file,
        stop() {
          if (!runner.active) return false;
          stopped = true;
          if (typeof stopFn === "function") {
            try {
              stopFn();
            } catch (err) {
              console.warn("[DEVNEX] stop handler failed", err);
            }
          } else {
            emit("warn", "Execution cancelled. This runtime cannot always be interrupted immediately.");
          }
          return true;
        },
      };
      runner.active = active;

      try {
        const result = await executor.execute(ctx);
        const duration = result && result.duration != null ? result.duration : performance.now() - started;
        if (stopped && (!result || !result.status || result.status === "success")) {
          return { status: "cancelled", output, language, duration };
        }
        return Object.assign({ status: "success" }, result, {
          output,
          language,
          duration,
        });
      } catch (err) {
        console.error("[DEVNEX] execution failed", err);
        emit("error", "Unexpected execution error: " + (err && err.message ? err.message : String(err)));
        return { status: "error", output, language, duration: performance.now() - started };
      } finally {
        if (runner.active === active) runner.active = null;
        runCleanups();
        if (opts.onCleanup) {
          try { opts.onCleanup(); } catch (err) { /* ignore */ }
        }
      }
    },

    stop() {
      if (!runner.active) return false;
      return runner.active.stop();
    },
  };

  NS.runner = runner;
})();
