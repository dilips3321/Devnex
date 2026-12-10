/* DEVNEX — Project templates & file tree helpers */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { uid } = NS.dom;

  function makeFile(name, content, parentId) {
    return {
      id: uid("file"),
      name,
      type: "file",
      parentId: parentId || null,
      content: content || "",
      language: NS.languages.fromFilename(name).id,
    };
  }

  function makeFolder(name, parentId) {
    return {
      id: uid("dir"),
      name,
      type: "folder",
      parentId: parentId || null,
    };
  }

  function makeProject(name, description, files) {
    const now = Date.now();
    return {
      id: uid("proj"),
      name,
      description: description || "",
      starred: false,
      createdAt: now,
      updatedAt: now,
      files: files || [],
    };
  }

  const WEB_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>DEVNEX · Live preview</title>
  <!-- Files are linked by name; DEVNEX inlines them into the sandbox. -->
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="stage">
    <p class="kicker">DEVNEX / LIVE PREVIEW</p>
    <h1>Build something <em>small</em> today.</h1>
    <p class="lede">
      Edit the HTML, CSS or JavaScript on the left, then press
      <strong>Run</strong> or <kbd>Ctrl</kbd> + <kbd>Enter</kbd>.
    </p>

    <form id="idea-form" class="idea-form">
      <input id="idea" name="idea" placeholder="One thing you want to build…" autocomplete="off" />
      <button type="submit">Add</button>
    </form>

    <ul id="ideas" class="ideas" aria-live="polite"></ul>
    <p class="hint">Open the Console panel to inspect logs from app.js.</p>
  </main>
  <script src="app.js"></script>
</body>
</html>
`;

  const WEB_CSS = `:root {
  --paper: #f7f5f0;
  --ink: #16181b;
  --muted: #6d747c;
  --accent: #e2522a;
  --line: #e2ded5;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 32px 20px;
  background: var(--paper);
  color: var(--ink);
  font-family: "Instrument Sans", system-ui, sans-serif;
}

.stage {
  width: min(620px, 100%);
  padding: 40px;
  border: 1px solid var(--line);
  border-radius: 24px;
  background: #fff;
  box-shadow: 0 24px 50px -30px rgba(22, 24, 27, 0.25);
}

.kicker {
  margin: 0 0 16px;
  font: 600 10px/1 ui-monospace, monospace;
  letter-spacing: 0.16em;
  color: var(--accent);
}

h1 {
  margin: 0 0 14px;
  font-size: clamp(30px, 6vw, 44px);
  line-height: 1.02;
  letter-spacing: -0.04em;
}

h1 em {
  font-family: Georgia, serif;
  font-weight: 400;
  color: var(--accent);
}

.lede {
  margin: 0 0 26px;
  color: var(--muted);
  font-size: 15px;
  line-height: 1.6;
}

kbd {
  padding: 1px 5px;
  border: 1px solid var(--line);
  border-radius: 4px;
  font: 10px ui-monospace, monospace;
  background: var(--paper);
}

.idea-form {
  display: flex;
  gap: 8px;
}

.idea-form input {
  flex: 1;
  min-width: 0;
  height: 42px;
  padding: 0 13px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--paper);
  color: var(--ink);
  font: inherit;
  font-size: 13px;
}

.idea-form input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(226, 82, 42, 0.16);
}

.idea-form button {
  height: 42px;
  padding: 0 18px;
  border: 0;
  border-radius: 9px;
  background: var(--ink);
  color: #fff;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.idea-form button:hover { background: #2b3136; }

.ideas {
  list-style: none;
  margin: 20px 0 0;
  padding: 0;
  display: grid;
  gap: 7px;
}

.ideas li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 13px;
  border: 1px solid var(--line);
  border-radius: 9px;
  font-size: 13px;
  color: var(--ink);
  animation: rise 280ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ideas li::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  flex: none;
}

@keyframes rise {
  from { opacity: 0; transform: translateY(5px); }
}

.hint {
  margin: 22px 0 0;
  font-size: 11px;
  color: #8b9197;
}

@media (max-width: 520px) {
  .stage { padding: 26px 22px; }
  .idea-form { flex-direction: column; }
}
`;

  const WEB_JS = `// Runs inside a sandboxed iframe. Console output is streamed back to DEVNEX.
console.log("DEVNEX sandbox ready");

const form = document.getElementById("idea-form");
const input = document.getElementById("idea");
const list = document.getElementById("ideas");

const seed = ["Ship a tiny side project", "Read one RFC end to end"];
seed.forEach(addIdea);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = input.value.trim();
  if (!value) return;
  addIdea(value);
  console.log("Added idea:", value);
  input.value = "";
  input.focus();
});

function addIdea(text) {
  const item = document.createElement("li");
  item.textContent = text;
  list.appendChild(item);
}

console.table(seed.map((idea, index) => ({ index, idea })));
`;

  const PYTHON = `"""DEVNEX Python demo.

Runs on Pyodide: CPython compiled to WebAssembly, loaded on demand.
Add lines to the Input panel before running to feed stdin.
"""

from datetime import date


def fib(count):
    a, b = 0, 1
    for _ in range(count):
        yield a
        a, b = b, a + b


print("DEVNEX / Python runtime")
print("Date:", date.today().isoformat())
print("Fibonacci:", list(fib(10)))

# Standard input example:
# name = input("What should I call you? ")
# print(f"Hello, {name}!")

for i in range(1, 6):
    print(f"Square of {i} is {i * i}")
`;

  const SQL = `-- DEVNEX SQL demo. SQLite runs entirely in WebAssembly.
CREATE TABLE IF NOT EXISTS languages (
  id       INTEGER PRIMARY KEY,
  name     TEXT NOT NULL,
  runtime  TEXT NOT NULL,
  native   INTEGER NOT NULL
);

INSERT INTO languages (name, runtime, native) VALUES
  ('JavaScript', 'Browser', 1),
  ('Python', 'Pyodide (WASM)', 1),
  ('SQL', 'SQLite (WASM)', 1),
  ('Java', 'Remote API', 0),
  ('Rust', 'Remote API', 0);

SELECT name, runtime,
       CASE WHEN native = 1 THEN 'in-browser' ELSE 'remote' END AS where_it_runs
FROM languages
ORDER BY native DESC, name ASC;

SELECT COUNT(*) AS total,
       SUM(native) AS in_browser
FROM languages;
`;

  const TYPESCRIPT = `// Compiled in your browser, then executed in a sandboxed iframe.
interface Runtime {
  name: string;
  engine: string;
  native: boolean;
}

const runtimes: Runtime[] = [
  { name: "JavaScript", engine: "Browser", native: true },
  { name: "Python", engine: "Pyodide", native: true },
  { name: "SQL", engine: "SQLite WASM", native: true },
  { name: "Java", engine: "Remote API", native: false },
];

function summarize(items: Runtime[]): string {
  const local = items.filter((item) => item.native).length;
  return \`\${local} of \${items.length} runtimes execute in this tab.\`;
}

console.log(summarize(runtimes));
console.table(runtimes);

const heading = document.createElement("h1");
heading.textContent = "TypeScript is running.";
heading.style.cssText = "font-family:system-ui;padding:24px";
document.body.appendChild(heading);
`;

  const JAVA = `public class Main {
    public static void main(String[] args) {
        System.out.println("DEVNEX / Java runtime (remote execution)");
        int[] values = {3, 6, 9, 12};
        for (int value : values) {
            System.out.printf("square(%d) = %d%n", value, value * value);
        }
        System.out.println("Execution handled by the configured remote endpoint.");
    }
}
`;

  const CPP = `#include <iostream>
#include <vector>
#include <string>

int main() {
    std::cout << "DEVNEX / C++ runtime (remote execution)" << std::endl;

    std::vector<std::string> runtimes = {"Python", "SQL", "JavaScript"};
    for (const auto& runtime : runtimes) {
        std::cout << "browser-native: " << runtime << std::endl;
    }

    for (int i = 1; i <= 5; ++i) {
        std::cout << i << " squared is " << i * i << std::endl;
    }
    return 0;
}
`;

  const README = `# Welcome to DEVNEX

This project is a working tour of the workspace.

## Try it

1. Open \`index.html\` and press **Run** (\`Ctrl + Enter\`).
2. Switch to the **Preview** tab in the output panel.
3. Open \`main.py\` and run it. Pyodide loads on demand.
4. Open \`query.sql\` and run it. SQLite runs in WebAssembly.
5. Open the **Console** to see output and errors.

## Languages

- **In the browser:** HTML, CSS, JavaScript, TypeScript, Python, SQL.
- **External runtime:** Java, C, C++, C#, Go, PHP, Ruby, Kotlin, Rust.

Remote languages use the Piston-compatible execution endpoint configured in
**Settings → Execution**, with a keyless Judge0 CE fallback. You can point
DEVNEX at your own compatible endpoint. No results are simulated: if the
service is down, DEVNEX says so.

## Files

- \`index.html\`, \`styles.css\`, \`app.js\` — sandboxed web demo
- \`main.py\` — Python via Pyodide
- \`query.sql\` — SQLite via sql.js
- \`main.ts\` — TypeScript demo
- \`Main.java\`, \`main.cpp\` — remote runtime demos
`;

  function createWebProject(name) {
    return makeProject(name || "Untitled Web App", "Sandboxed HTML, CSS and JavaScript demo.", [
      makeFile("index.html", WEB_HTML),
      makeFile("styles.css", WEB_CSS),
      makeFile("app.js", WEB_JS),
    ]);
  }

  const templates = {
    boilerplate,
    list: [
      {
        id: "web",
        name: "Web app",
        description: "HTML + CSS + JS",
        short: "WEB",
        build: (name) => createWebProject(name),
      },
      {
        id: "python",
        name: "Python",
        description: "Pyodide runtime",
        short: "PY",
        build: (name) =>
          makeProject(name || "Python Workspace", "Python running on WebAssembly via Pyodide.", [
            makeFile("main.py", PYTHON),
          ]),
      },
      {
        id: "sql",
        name: "SQL database",
        description: "SQLite in the browser",
        short: "SQL",
        build: (name) =>
          makeProject(name || "SQL Workspace", "Queries against SQLite compiled to WebAssembly.", [
            makeFile("query.sql", SQL),
          ]),
      },
      {
        id: "typescript",
        name: "TypeScript",
        description: "Compiled in-tab",
        short: "TS",
        build: (name) =>
          makeProject(name || "TypeScript Workspace", "Compiled in the browser and executed in a sandbox.", [
            makeFile("main.ts", TYPESCRIPT),
          ]),
      },
      {
        id: "java",
        name: "Java",
        description: "Remote execution",
        short: "JAVA",
        build: (name) =>
          makeProject(name || "Java Workspace", "Java via the configured remote execution endpoint.", [
            makeFile("Main.java", JAVA),
          ]),
      },
      {
        id: "cpp",
        name: "C++",
        description: "Remote execution",
        short: "C++",
        build: (name) =>
          makeProject(name || "C++ Workspace", "C++ compiled and run by the remote execution service.", [
            makeFile("main.cpp", CPP),
          ]),
      },
    ],
    createWebProject,
    blank(name) {
      return makeProject(name || "Blank Project", "A clean workspace.", [
        makeFile("README.md", "# " + (name || "Blank Project") + "\n\nDescribe your project here.\n"),
      ]);
    },
    get(id) {
      return templates.list.find((item) => item.id === id) || templates.list[0];
    },
  };

  function boilerplate(fileName, languageId) {
    const name = String(fileName || "main").trim();
    const ext = (name.includes(".") ? name.split(".").pop() : "").toLowerCase();
    const base = name.replace(/\.[^.]+$/, "") || "Main";
    const safe = base.replace(/[^A-Za-z0-9_$]/g, "_") || "Main";
    const className = /^[A-Za-z_$]/.test(safe) ? safe : ("Main" + safe);
    const pyName = (base.replace(/[^A-Za-z0-9_]/g, "_") || "main").toLowerCase();
    const lang = (languageId || "").toLowerCase();

    const byExt = {
      html: "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n  <title>Document</title>\n  <link rel=\"stylesheet\" href=\"styles.css\" />\n</head>\n<body>\n  <h1>Hello, DEVNEX</h1>\n\n  <script src=\"app.js\"></script>\n</body>\n</html>\n",
      htm: null,
      css: "/* Styles */\n\n* {\n  box-sizing: border-box;\n}\n\nbody {\n  margin: 0;\n  font-family: system-ui, sans-serif;\n}\n",
      js: "// JavaScript\n\nfunction main() {\n  console.log(\"Hello, DEVNEX!\");\n}\n\nmain();\n",
      jsx: "import React from \"react\";\n\nexport default function App() {\n  return (\n    <div>\n      <h1>Hello, DEVNEX!</h1>\n    </div>\n  );\n}\n",
      ts: "// TypeScript\n\nfunction main(): void {\n  console.log(\"Hello, DEVNEX!\");\n}\n\nmain();\n",
      tsx: "import React from \"react\";\n\nexport default function App(): JSX.Element {\n  return (\n    <div>\n      <h1>Hello, DEVNEX!</h1>\n    </div>\n  );\n}\n",
      py: "def main():\n    print(\"Hello, DEVNEX!\")\n\n\nif __name__ == \"__main__\":\n    main()\n",
      java: "public class " + className + " {\n    public static void main(String[] args) {\n        System.out.println(\"Hello, DEVNEX!\");\n    }\n}\n",
      c: "#include <stdio.h>\n\nint main(void) {\n    printf(\"Hello, DEVNEX!\\n\");\n    return 0;\n}\n",
      h: "#ifndef " + safe.toUpperCase() + "_H\n#define " + safe.toUpperCase() + "_H\n\n/* Declarations */\n\n#endif\n",
      cpp: "#include <iostream>\n\nint main() {\n    std::cout << \"Hello, DEVNEX!\" << std::endl;\n    return 0;\n}\n",
      cc: null,
      cxx: null,
      hpp: "#pragma once\n\n// Declarations\n",
      cs: "using System;\n\nclass " + className + " {\n    static void Main(string[] args) {\n        Console.WriteLine(\"Hello, DEVNEX!\");\n    }\n}\n",
      go: "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(\"Hello, DEVNEX!\")\n}\n",
      php: "<?php\n\necho \"Hello, DEVNEX!\\n\";\n",
      rb: "def main\n  puts \"Hello, DEVNEX!\"\nend\n\nmain\n",
      kt: "fun main() {\n    println(\"Hello, DEVNEX!\")\n}\n",
      kts: "fun main() {\n    println(\"Hello, DEVNEX!\")\n}\n",
      rs: "fn main() {\n    println!(\"Hello, DEVNEX!\");\n}\n",
      sql: "-- SQL\n\nSELECT 'Hello, DEVNEX!' AS message;\n",
      json: "{\n  \n}\n",
      md: "# " + base + "\n\n",
      txt: "",
      xml: "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<root>\n  \n</root>\n",
      yaml: "name: " + base + "\n",
      yml: "name: " + base + "\n",
      sh: "#!/usr/bin/env bash\nset -e\n\necho \"Hello, DEVNEX!\"\n",
    };
    byExt.htm = byExt.html;
    byExt.cc = byExt.cpp;
    byExt.cxx = byExt.cpp;

    if (byExt.hasOwnProperty(ext) && byExt[ext] !== null) return byExt[ext];

    const byLang = {
      html: byExt.html,
      css: byExt.css,
      javascript: byExt.js,
      typescript: byExt.ts,
      python: byExt.py,
      java: byExt.java,
      c: byExt.c,
      cpp: byExt.cpp,
      csharp: byExt.cs,
      go: byExt.go,
      php: byExt.php,
      ruby: byExt.rb,
      kotlin: byExt.kt,
      rust: byExt.rs,
      sql: byExt.sql,
      json: byExt.json,
      markdown: byExt.md,
      plaintext: "",
    };
    if (byLang.hasOwnProperty(lang)) return byLang[lang];
    return "";
  }

  const tree = {
    makeFile,
    makeFolder,
    makeProject,
    boilerplate,
    find(project, id) {
      return (project.files || []).find((node) => node.id === id) || null;
    },
    children(project, parentId) {
      return (project.files || [])
        .filter((node) => (node.parentId || null) === (parentId || null))
        .sort((a, b) => {
          if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
          return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        });
    },
    pathOf(project, nodeOrId) {
      const node = typeof nodeOrId === "string" ? tree.find(project, nodeOrId) : nodeOrId;
      if (!node) return "";
      const parts = [node.name];
      let parentId = node.parentId;
      let safety = 0;
      while (parentId && safety < 50) {
        const parent = tree.find(project, parentId);
        if (!parent) break;
        parts.unshift(parent.name);
        parentId = parent.parentId;
        safety += 1;
      }
      return parts.join("/");
    },
    descendants(project, folderId) {
      const ids = new Set([folderId]);
      let changed = true;
      while (changed) {
        changed = false;
        (project.files || []).forEach((node) => {
          if (node.parentId && ids.has(node.parentId) && !ids.has(node.id)) {
            ids.add(node.id);
            changed = true;
          }
        });
      }
      return ids;
    },
    remove(project, id) {
      const ids = tree.descendants(project, id);
      project.files = (project.files || []).filter((node) => !ids.has(node.id));
    },
    files(project) {
      return (project.files || []).filter((node) => node.type === "file");
    },
    findByName(project, name) {
      return (project.files || []).find((node) => node.name.toLowerCase() === String(name).toLowerCase() && node.type === "file");
    },
    ensureUniqueName(project, parentId, desired, excludeId) {
      const siblings = (project.files || []).filter((node) => node.parentId === parentId && node.id !== excludeId);
      const taken = new Set(siblings.map((node) => node.name.toLowerCase()));
      if (!taken.has(desired.toLowerCase())) return desired;
      const dot = desired.lastIndexOf(".");
      const base = dot > 0 ? desired.slice(0, dot) : desired;
      const ext = dot > 0 ? desired.slice(dot) : "";
      let i = 2;
      while (taken.has((base + "-" + i + ext).toLowerCase())) i += 1;
      return base + "-" + i + ext;
    },
  };

  const seed = async function (force) {
    if (!NS.db) return null;
    const signedIn = !!(NS.auth && NS.auth.isSignedIn && NS.auth.isSignedIn());
    if (!signedIn && !force) return null;
    if (!force && NS.prefs.get("seeded", false)) return null;
    const existing = await NS.db.listProjects();
    if (existing.length && !force) {
      NS.prefs.set("seeded", true);
      return null;
    }

    const project = makeProject(
      "Welcome to DEVNEX",
      "A working tour: web preview, Python, SQL, TypeScript and remote runtimes.",
      [
        makeFile("index.html", WEB_HTML),
        makeFile("styles.css", WEB_CSS),
        makeFile("app.js", WEB_JS),
        makeFile("main.py", PYTHON),
        makeFile("query.sql", SQL),
        makeFile("main.ts", TYPESCRIPT),
        makeFile("Main.java", JAVA),
        makeFile("main.cpp", CPP),
        makeFile("README.md", README),
      ]
    );
    await NS.db.putProject(project);
    NS.prefs.set("seeded", true);
    return project;
  };

  NS.templates = templates;
  NS.tree = tree;
  NS.seed = seed;
})();
