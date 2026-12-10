/* DEVNEX — TypeScript executor (compiled in the browser) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  NS.executors = NS.executors || {};

  const CDN = "https://cdn.jsdelivr.net/npm/typescript@5.4.5/lib/typescript.js";
  let loading = null;

  function loadTypeScript() {
    if (window.ts && window.ts.transpileModule) return Promise.resolve(window.ts);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = CDN;
      script.async = true;
      script.onload = () => (window.ts ? resolve(window.ts) : reject(new Error("TypeScript failed to initialise.")));
      script.onerror = () => reject(new Error("Could not load the TypeScript compiler from the CDN."));
      document.head.appendChild(script);
    });
    return loading;
  }

  async function execute(ctx) {
    const ts = await loadTypeScript().catch((err) => {
      ctx.emit("error", err.message);
      return null;
    });
    if (!ts) return { status: "error" };

    ctx.emit("system", "TypeScript " + ts.version + " · compiling in this tab.");

    let result;
    try {
      result = ts.transpileModule(ctx.code, {
        fileName: ctx.file && ctx.file.name ? ctx.file.name : "main.ts",
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2020,
          module: ts.ModuleKind.None,
          strict: false,
          esModuleInterop: true,
          removeComments: false,
          inlineSourceMap: false,
          sourceMap: false,
        },
      });
    } catch (err) {
      ctx.emit("error", "Compilation failed: " + err.message);
      return { status: "error" };
    }

    const diagnostics = result.diagnostics || [];
    if (diagnostics.length) {
      diagnostics.forEach((diagnostic) => {
        const text = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
        const type = diagnostic.category === ts.DiagnosticCategory.Error ? "error" : "warn";
        ctx.emit(type, "TypeScript " + (type === "error" ? "error" : "warning") + ": " + text);
      });
    }

    if (!result.outputText || !result.outputText.trim()) {
      ctx.emit("error", "TypeScript produced no JavaScript output.");
      return { status: "error" };
    }

    ctx.emit("system", "Compilation finished · executing in a sandboxed frame.");
    const web = NS.executors.web;
    return web.execute(Object.assign({}, ctx, { script: result.outputText }));
  }

  NS.executors.typescript = { execute, load: loadTypeScript };
})();
