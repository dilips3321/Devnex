/* DEVNEX — Web executor (HTML / CSS / JavaScript in a sandboxed iframe) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  NS.executors = NS.executors || {};

  const BRIDGE = `<script>
(function () {
  var serialize = function (value) {
    try {
      if (value instanceof Error) return value.name + ": " + value.message;
      if (value === null) return "null";
      if (value === undefined) return "undefined";
      if (typeof value === "string") return value;
      if (typeof value === "function") return "[Function " + (value.name || "anonymous") + "]";
      if (typeof value === "object") {
        try { return JSON.stringify(value, null, 2); } catch (e) { return Object.prototype.toString.call(value); }
      }
      return String(value);
    } catch (e) { return String(value); }
  };
  var send = function (type, args) {
    try {
      parent.postMessage({ __devnex: true, type: type, args: (args || []).map(serialize) }, "*");
    } catch (e) { /* sandboxed parent unavailable */ }
  };
  ["log", "info", "warn", "error", "debug"].forEach(function (kind) {
    var original = console[kind];
    console[kind] = function () {
      var args = Array.prototype.slice.call(arguments);
      try { original.apply(console, args); } catch (e) {}
      send(kind === "debug" ? "log" : kind, args);
    };
  });
  window.addEventListener("error", function (event) {
    send("error", [event.message + (event.filename ? " (" + event.lineno + ":" + event.colno + ")" : "")]);
  });
  window.addEventListener("unhandledrejection", function (event) {
    send("error", ["Unhandled promise rejection: " + serialize(event.reason)]);
  });
  window.addEventListener("load", function () { send("__ready", ["Preview ready"]); });
})();
</script>`;

  function escapeScript(code) {
    return String(code || "").replace(/<\/script/gi, "<\\/script");
  }

  function normalizeRef(ref) {
    return String(ref || "")
      .split("?")[0]
      .split("#")[0]
      .replace(/^\.\//, "")
      .replace(/^\/+/, "");
  }

  function fileIndex(project) {
    const map = new Map();
    (project.files || []).forEach((node) => {
      if (node.type !== "file") return;
      const path = NS.tree.pathOf(project, node).toLowerCase();
      map.set(path, node);
      const base = node.name.toLowerCase();
      if (!map.has(base)) map.set(base, node);
    });
    return map;
  }

  function resolveAsset(project, index, ref) {
    const clean = normalizeRef(ref).toLowerCase();
    if (!clean) return null;
    if (index.has(clean)) return index.get(clean);
    const base = clean.split("/").pop();
    if (index.has(base)) return index.get(base);
    // Allow resolution relative to the active file's directory.
    const parts = clean.split("/");
    for (let i = 0; i < parts.length; i += 1) {
      const partial = parts.slice(i).join("/");
      if (index.has(partial)) return index.get(partial);
    }
    return null;
  }

  function inlineAssets(html, project, activeFile, warnings) {
    const index = fileIndex(project);
    let result = html;

    // Inline local stylesheets.
    result = result.replace(/<link\b[^>]*href\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi, (match, dq, sq) => {
      const href = dq || sq;
      if (/^(https?:)?\/\//i.test(href) || href.startsWith("data:")) return match;
      if (!/stylesheet/i.test(match)) return match;
      const asset = resolveAsset(project, index, href);
      if (!asset) {
        warnings.push("Could not resolve stylesheet: " + href);
        return match;
      }
      return "<style data-devnex-file=\"" + NS.dom.escapeHTML(asset.name) + "\">\n" + asset.content + "\n</style>";
    });

    // Inline local scripts.
    result = result.replace(/<script\b([^>]*)\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')([^>]*)>\s*<\/script>/gi, (match, pre, dq, sq, post) => {
      const src = dq || sq;
      if (/^(https?:)?\/\//i.test(src) || src.startsWith("data:")) return match;
      const asset = resolveAsset(project, index, src);
      if (!asset) {
        warnings.push("Could not resolve script: " + src);
        return match;
      }
      const attrs = (pre + " " + post).trim();
      const typeMatch = attrs.match(/type\s*=\s*["']([^"']+)["']/i);
      const type = typeMatch ? ' type="' + typeMatch[1] + '"' : "";
      return "<script" + type + " data-devnex-file=\"" + NS.dom.escapeHTML(asset.name) + "\">\n" + escapeScript(asset.content) + "\n</script>";
    });

    return result;
  }

  function isReferenced(html, file) {
    if (!file) return false;
    const name = file.name.toLowerCase();
    const path = normalizeRef(file.name).toLowerCase();
    const lower = html.toLowerCase();
    return lower.includes("src=\"" + name) || lower.includes("src='" + name) || lower.includes('href="' + name) ||
      lower.includes("href='" + name + "'") || lower.includes(path);
  }

  function allStyles(project) {
    return (project.files || [])
      .filter((node) => node.type === "file" && node.language === "css")
      .map((node) => "/* " + node.name + " */\n" + (node.content || ""))
      .join("\n\n");
  }

  function allScripts(project, excludeId) {
    return (project.files || [])
      .filter((node) => node.type === "file" && node.language === "javascript" && node.id !== excludeId)
      .map((node) => "/* " + node.name + " */\n" + (node.content || ""))
      .join("\n\n");
  }

  function buildDocument(options) {
    const project = options.project;
    const activeFile = options.file;
    const warnings = [];
    const files = (project.files || []).filter((node) => node.type === "file");
    let entry = null;

    if (activeFile && activeFile.language === "html") {
      entry = activeFile;
    } else if (activeFile && activeFile.language === "css" && !options.forceShell) {
      entry = files.find((file) => /^index\.html?$/i.test(file.name)) || files.find((file) => file.language === "html") || null;
    } else {
      entry = files.find((file) => /^index\.html?$/i.test(file.name)) || files.find((file) => file.language === "html") || null;
    }

    if (entry) {
      let html = inlineAssets(entry.content || "", project, activeFile, warnings);
      let extra = "";

      if (options.script != null) {
        extra += "<script>\n" + escapeScript(options.script) + "\n</script>\n";
      } else if (
        activeFile &&
        (activeFile.language === "javascript" || activeFile.language === "typescript") &&
        activeFile.id !== entry.id &&
        !isReferenced(html, activeFile)
      ) {
        extra += "<script>\n" + escapeScript(activeFile.content || "") + "\n</script>\n";
      }

      if (options.style != null) {
        extra += "<style>\n" + String(options.style || "") + "\n</style>\n";
      }

      if (extra) {
        if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, extra + "</body>");
        else html += extra;
      }

      if (!/__devnexBridge/i.test(html)) {
        const bridge = BRIDGE.replace("<script>", '<script data-devnex-bridge="__devnexBridge">');
        if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + "\n" + bridge);
        else html = bridge + html;
      }
      return { html, warnings, entry };
    }

    const css = allStyles(project);
    let js = "";
    if (options.script != null) js = options.script;
    else if (activeFile && (activeFile.language === "javascript" || activeFile.language === "typescript")) js = activeFile.content || "";
    else js = allScripts(project, null);

    const title = activeFile ? activeFile.name : "Preview";
    const styleBlock = options.style != null ? options.style : css;
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${NS.dom.escapeHTML(title)}</title>
${BRIDGE.replace("<script>", '<script data-devnex-bridge="__devnexBridge">')}
<style>
${styleBlock || "body{font-family:system-ui,sans-serif;padding:32px;color:#111;}"}
</style>
</head>
<body>
${options.script != null || js ? "<script>\n" + escapeScript(js) + "\n</script>" : ""}
</body>
</html>`;
    return { html, warnings, entry: null };
  }

  function execute(ctx) {
    return new Promise((resolve) => {
      const frame = ctx.frame;
      if (!frame) {
        ctx.emit("error", "Preview frame is not available.");
        resolve({ status: "error" });
        return;
      }

      const built = buildDocument({
        project: ctx.project,
        file: ctx.file,
        script: ctx.script,
        style: ctx.style,
        forceShell: ctx.forceShell,
      });

      built.warnings.forEach((warning) => ctx.emit("warn", warning));
      if (built.warnings.some((warning) => warning.includes("Could not resolve"))) {
        ctx.emit("system", "Unresolved local assets were left untouched. DEVNEX inlines project files into the preview.");
      }

      let settled = false;
      let ready = false;
      const started = performance.now();

      const finish = (status) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ status: status || "success", duration: performance.now() - started });
      };

      const onMessage = (event) => {
        if (!event.data || event.data.__devnex !== true) return;
        if (event.source !== frame.contentWindow) return;
        const args = Array.isArray(event.data.args) ? event.data.args : [];
        const text = args.join(" ");
        if (event.data.type === "__ready") {
          ready = true;
          ctx.emit("success", "Preview compiled and running.");
          finish("success");
          return;
        }
        ctx.emit(event.data.type || "log", text);
      };

      window.addEventListener("message", onMessage);

      const cleanup = () => {
        window.removeEventListener("message", onMessage);
      };

      ctx.registerCleanup(cleanup);

      if (typeof ctx.onStop === "function") {
        ctx.onStop(() => {
          cleanup();
          try {
            frame.srcdoc = "<!doctype html><title>Preview stopped</title><body style='font-family:system-ui;padding:24px;color:#6d747c'>Preview stopped.</body>";
          } catch (err) {
            /* ignore */
          }
          finish("cancelled");
        });
      }

      try {
        frame.srcdoc = built.html;
        ctx.setPreview(built.html);
      } catch (err) {
        ctx.emit("error", "Unable to start the preview: " + err.message);
        finish("error");
        return;
      }

      ctx.emit("system", built.entry ? "Running " + built.entry.name + " in a sandboxed frame." : "Running in a sandboxed frame.");

      // The load event also acts as a fallback when the bridge cannot run.
      frame.onload = () => {
        if (!ready) {
          setTimeout(() => {
            if (!settled) {
              ctx.emit("success", "Preview loaded.");
              finish("success");
            }
          }, 280);
        }
      };

      setTimeout(() => {
        if (!settled) {
          ctx.emit("system", "The preview is still running. Console output continues below.");
          finish("success");
        }
      }, 6000);
    });
  }

  NS.executors.web = { execute, buildDocument, BRIDGE, inlineAssets };
})();
