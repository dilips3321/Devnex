/* DEVNEX — SQL executor (SQLite compiled to WebAssembly via sql.js) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  NS.executors = NS.executors || {};

  const VERSION = "1.10.3";
  const BASE = "https://cdn.jsdelivr.net/npm/sql.js@" + VERSION + "/dist/";
  const CDN = BASE + "sql-wasm.js";
  let loading = null;

  function loadSQL() {
    if (window.initSqlJs) return Promise.resolve(window.initSqlJs);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = CDN;
      script.async = true;
      script.onload = () => {
        if (window.initSqlJs) resolve(window.initSqlJs);
        else reject(new Error("sql.js did not expose initSqlJs."));
      };
      script.onerror = () => reject(new Error("Could not load sql.js from the CDN."));
      document.head.appendChild(script);
    });
    return loading;
  }

  function previewValue(value) {
    if (value === null || value === undefined) return "NULL";
    if (value instanceof Uint8Array) return "[binary]";
    if (typeof value === "object") {
      try { return JSON.stringify(value); } catch (err) { return String(value); }
    }
    return String(value);
  }

  function execute(ctx) {
    return new Promise(async (resolve) => {
      let settled = false;
      const started = performance.now();
      let db = null;
      const finish = (status) => {
        if (settled) return;
        settled = true;
        if (ctx.onStop) ctx.onStop(null);
        try {
          if (db) db.close();
        } catch (err) {
          /* already closed */
        }
        resolve({ status: status || "success", duration: performance.now() - started });
      };

      ctx.onStop(() => {
        ctx.emit("warn", "SQL execution cancelled.");
        finish("cancelled");
      });

      ctx.emit("system", "SQLite · loading the WebAssembly build…");
      const init = await loadSQL().catch((err) => {
        ctx.emit("error", err.message);
        return null;
      });
      if (!init) {
        finish("error");
        return;
      }
      if (settled) return;

      ctx.emit("system", "SQLite · creating an in-memory database for this run.");
      try {
        const SQL = await init({ locateFile: (file) => BASE + file });
        db = new SQL.Database();
        const results = db.exec(ctx.code);
        if (!results || results.length === 0) {
          ctx.emit("success", "SQL executed. No rows were returned.");
          finish("success");
          return;
        }

        results.forEach((result, index) => {
          if (results.length > 1) {
            ctx.emit("system", "Result set " + (index + 1) + " · " + result.values.length + " rows");
          } else {
            ctx.emit("system", result.values.length + " row" + (result.values.length === 1 ? "" : "s") + " returned");
          }
          ctx.emit("table", {
            columns: result.columns || [],
            values: (result.values || []).map((row) => row.map(previewValue)),
          });
        });

        const totalRows = results.reduce((sum, result) => sum + (result.values ? result.values.length : 0), 0);
        ctx.emit("success", "SQLite finished · " + totalRows + " row" + (totalRows === 1 ? "" : "s") + " in " + NS.format.duration(performance.now() - started) + ".");
        finish("success");
      } catch (err) {
        ctx.emit("error", err && err.message ? err.message : String(err));
        finish("error");
      }
    });
  }

  NS.executors.sql = { execute, load: loadSQL };
})();
