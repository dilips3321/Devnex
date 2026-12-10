/* DEVNEX — Language registry */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});

  const LANGUAGES = [
    { id: "html", name: "HTML", short: "HT", monaco: "html", mode: "web", color: "#E2522A", exts: ["html", "htm"], defaultFile: "index.html", desc: "Sandboxed browser preview", engine: "Native browser" },
    { id: "css", name: "CSS", short: "CS", monaco: "css", mode: "web", color: "#2E5FA3", exts: ["css"], defaultFile: "styles.css", desc: "Live stylesheet preview", engine: "Native browser" },
    { id: "javascript", name: "JavaScript", short: "JS", monaco: "javascript", mode: "web", color: "#B7791F", exts: ["js", "mjs", "cjs", "jsx"], defaultFile: "app.js", desc: "Sandboxed iframe", engine: "Native browser" },
    { id: "typescript", name: "TypeScript", short: "TS", monaco: "typescript", mode: "typescript", color: "#3178C6", exts: ["ts", "tsx"], defaultFile: "main.ts", desc: "Transpiled in your browser", engine: "TypeScript compiler" },
    { id: "python", name: "Python", short: "PY", monaco: "python", mode: "python", color: "#3B7A9E", exts: ["py"], defaultFile: "main.py", desc: "CPython on WebAssembly", engine: "Pyodide (WASM)" },
    { id: "sql", name: "SQL", short: "SQL", monaco: "sql", mode: "sql", color: "#C9A227", exts: ["sql"], defaultFile: "query.sql", desc: "SQLite compiled to WASM", engine: "SQLite (WASM)" },
    { id: "java", name: "Java", short: "JV", monaco: "java", mode: "remote", color: "#B07219", exts: ["java"], defaultFile: "Main.java", desc: "Requires remote runtime", engine: "Remote API" },
    { id: "c", name: "C", short: "C", monaco: "c", mode: "remote", color: "#5C6BC0", exts: ["c", "h"], defaultFile: "main.c", desc: "Requires remote runtime", engine: "Remote API · GCC" },
    { id: "cpp", name: "C++", short: "C++", monaco: "cpp", mode: "remote", color: "#7B3F9C", exts: ["cpp", "cc", "cxx", "hpp", "hxx"], defaultFile: "main.cpp", desc: "Requires remote runtime", engine: "Remote API · GCC" },
    { id: "csharp", name: "C#", short: "C#", monaco: "csharp", mode: "remote", color: "#68217A", exts: ["cs"], defaultFile: "Program.cs", desc: "Requires remote runtime", engine: "Remote API · Mono" },
    { id: "go", name: "Go", short: "GO", monaco: "go", mode: "remote", color: "#0E7C86", exts: ["go"], defaultFile: "main.go", desc: "Requires remote runtime", engine: "Remote API" },
    { id: "php", name: "PHP", short: "PHP", monaco: "php", mode: "remote", color: "#6366A8", exts: ["php"], defaultFile: "index.php", desc: "Requires remote runtime", engine: "Remote API" },
    { id: "ruby", name: "Ruby", short: "RB", monaco: "ruby", mode: "remote", color: "#B02A2A", exts: ["rb"], defaultFile: "main.rb", desc: "Requires remote runtime", engine: "Remote API" },
    { id: "kotlin", name: "Kotlin", short: "KT", monaco: "kotlin", mode: "remote", color: "#A55CC8", exts: ["kt", "kts"], defaultFile: "Main.kt", desc: "Requires remote runtime", engine: "Remote API" },
    { id: "rust", name: "Rust", short: "RS", monaco: "rust", mode: "remote", color: "#B7410E", exts: ["rs"], defaultFile: "main.rs", desc: "Requires remote runtime", engine: "Remote API" },
    { id: "json", name: "JSON", short: "{}", monaco: "json", mode: "data", color: "#6D747C", exts: ["json"], defaultFile: "data.json", desc: "Data file", engine: "Parser" },
    { id: "markdown", name: "Markdown", short: "MD", monaco: "markdown", mode: "data", color: "#6D747C", exts: ["md", "markdown"], defaultFile: "README.md", desc: "Documentation", engine: "Text" },
    { id: "plaintext", name: "Plain text", short: "TXT", monaco: "plaintext", mode: "data", color: "#6D747C", exts: ["txt", "log", "env", "gitignore"], defaultFile: "notes.txt", desc: "Plain text", engine: "Text" },
  ];

  const byId = Object.fromEntries(LANGUAGES.map((lang) => [lang.id, lang]));
  const extMap = {};
  LANGUAGES.forEach((lang) => {
    lang.exts.forEach((ext) => {
      if (!extMap[ext]) extMap[ext] = lang.id;
    });
  });

  const PISTON_NAMES = {
    java: "java",
    c: "c",
    cpp: "c++",
    csharp: "csharp",
    go: "go",
    php: "php",
    ruby: "ruby",
    kotlin: "kotlin",
    rust: "rust",
  };

  const languages = {
    all: LANGUAGES,
    executable: LANGUAGES.filter((lang) => lang.mode !== "data"),
    get(id) {
      return byId[id] || byId.plaintext;
    },
    fromExtension(filename) {
      const part = String(filename || "").split(".").pop().toLowerCase();
      return byId[extMap[part]] || byId.plaintext;
    },
    fromFilename(filename) {
      const base = String(filename || "").toLowerCase();
      if (base === "dockerfile" || base === "makefile") return byId.plaintext;
      return languages.fromExtension(filename);
    },
    extOf(filename) {
      const idx = String(filename || "").lastIndexOf(".");
      return idx > -1 ? filename.slice(idx + 1) : "";
    },
    pistonName(id) {
      return PISTON_NAMES[id] || null;
    },
    colorFor(id) {
      return languages.get(id).color;
    },
    fileNameFor(id, base) {
      const lang = languages.get(id);
      return base ? base + "." + (lang.exts[0] || "txt") : lang.defaultFile;
    },
  };

  NS.languages = languages;
})();
