/* ============================================================
   DEVNEX — IDE workspace controller
   ============================================================ */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el, debounce, isMobile, prefersReducedMotion } = NS.dom;

  const MONACO_VERSION = "0.52.0";
  const MONACO_BASE = "https://cdn.jsdelivr.net/npm/monaco-editor@" + MONACO_VERSION + "/min/";

  const DEFAULT_EDITOR_OPTIONS = {
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    fontLigatures: true,
    fontSize: 13.5,
    lineHeight: 1.7,
    minimap: { enabled: true, scale: 1, showSlider: "mouseover" },
    wordWrap: "off",
    lineNumbers: "on",
    folding: true,
    bracketPairColorization: { enabled: true },
    guides: { bracketPairs: true, indentation: true },
    smoothScrolling: true,
    cursorBlinking: "smooth",
    cursorSmoothCaretAnimation: "on",
    renderLineHighlight: "all",
    scrollBeyondLastLine: false,
    padding: { top: 14, bottom: 18 },
    automaticLayout: true,
    tabSize: 2,
    insertSpaces: true,
    stickyScroll: { enabled: true },
    suggest: { showWords: true, preview: true },
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
    fixedOverflowWidgets: true,
    glyphMargin: true,
    renderValidationDecorations: "on",
    "semanticHighlighting.enabled": true,
  };

  const PRETTIER_VERSION = "3.3.3";
  const PRETTIER_BASE = "https://cdn.jsdelivr.net/npm/prettier@" + PRETTIER_VERSION + "/";

  class Ide {
    constructor() {
      this.project = null;
      this.models = new Map();
      this.viewStates = new Map();
      this.dirty = new Set();
      this.openTabs = [];
      this.activeFileId = null;
      this.monaco = null;
      this.editor = null;
      this.monacoLangs = new Set();
      this.autosaveTimer = null;
      this.savePromise = Promise.resolve();
      this.currentSide = "explorer";
      this.zen = false;
      this.overlayTimer = null;
      this.prettier = null;
      this.prettierPlugins = {};
      this.startupDone = false;
      this.diagTimers = new Map();
      this.diagSeq = new Map();
    }

    /* ------------------------------------------------------------
       Boot
       ------------------------------------------------------------ */
    async init() {
      this.bindShell();
      this.bindProjectMenu();
      this.bindRail();
      this.bindResizers();
      this.bindConsoleToggle();
      this.bindKeyboard();
      this.bindPrefs();
      this.bindTheme();

      this.consoleView = new NS.components.ConsoleView(qs("#ide-console"), {
        onStdinChange: this.persistStdin.bind(this),
        onProblemClick: this.handleProblemClick.bind(this),
        onHistorySelect: this.showExecution.bind(this),
        onProblems: (problems) => {
          this.statusBar.setProblems(problems.length, problems.filter((p) => p.severity === "error").length);
        },
      });
      this.statusBar = new NS.components.StatusBar(qs("#ide-statusbar"));
      this.tabsView = new NS.components.EditorTabs(qs("#editor-tabs"), {
        onSelect: (id) => this.openFile(id),
        onClose: (id) => this.closeTab(id),
        project: () => this.project,
      });
      this.explorer = new NS.components.FileExplorer(qs("#file-tree"), {
        onOpen: (id) => this.openFile(id),
        onCreateFile: (parentId) => this.createFile(parentId),
        onCreateFolder: (parentId) => this.createFolder(parentId),
        onRename: (id) => this.renameNode(id),
        onDelete: (id) => this.deleteNode(id),
        onImportFiles: (files) => this.importFiles(files),
        onPickFiles: () => this.pickFiles(),
        onRefresh: () => this.renderExplorer(),
      });
      this.explorer.bindHeader();

      this.search = new NS.components.ProjectSearch({
        getProject: () => this.project,
        onOpen: (fileId, line) => this.openFile(fileId, line),
      });

      this.historyList = new NS.components.HistoryList(qs("#side-history-list"), {
        onSelect: (run) => this.showExecution(run),
      });

      this.palette = new NS.components.QuickOpen({
        getProject: () => this.project,
        onPick: (id) => this.openFile(id),
        onRun: () => this.run(),
        onSave: () => this.saveProject({ notify: true }),
        onFormat: () => this.formatDocument(),
        onSearch: () => this.openSide("search"),
        onToggleExplorer: () => this.toggleExplorer(),
        onToggleConsole: () => this.consoleView.toggleCollapse(),
        onNewFile: () => this.createFile(null),
        onSettings: () => (window.location.href = NS.dom.basePath() + "pages/settings.html"),
      });

      try {
        await this.prepareProject();
      } catch (err) {
        console.error("[DEVNEX] project load failed", err);
        NS.dialog.error("Could not load the project: " + err.message, "Storage error");
        return;
      }

      this.renderTabs();
      this.renderExplorer();
      this.populateLanguageSelect();
      this.renderProjectChrome();
      this.prefsStdinRestore();
      this.consoleView.setRuntime(NS.runner.runtimeInfo("plaintext"));
      this.setRunning(false, null);

      try {
        await this.loadMonaco();
      } catch (err) {
        console.error("[DEVNEX] Monaco failed", err);
        this.showMonacoFallback(err.message || String(err));
        this.statusBar.setState("error", "Editor unavailable");
        return;
      }

      this.createEditor();
      this.startupDone = true;
      qs("#editor-loading").style.display = "none";
      this.openInitialFile();
      this.updateStorageUi();

      const panel = new URLSearchParams(window.location.search).get("panel");
      if (panel) this.consoleView.setTab(panel);

      // Refresh when the browser restores the page from bfcache.
      window.addEventListener("pageshow", (event) => {
        if (event.persisted && this.editor) this.editor.layout();
      });
    }

    async prepareProject() {
      const params = new URLSearchParams(window.location.search);
      const guest = params.get("guest") === "1";
      if (guest) {
        try {
          const raw = sessionStorage.getItem("devnex.guestProject");
          if (raw) {
            await NS.db.ready();
            this.project = JSON.parse(raw);
            this.guestMode = true;
            return;
          }
        } catch (_) {}
        // no stored guest project; continue in local mode without seeding
        await NS.db.ready();
        this.guestMode = true;
        const project = NS.templates.build("javascript");
        project.name = "Untitled Project";
        this.project = project;
        return;
      }
      await NS.db.ready();
      await NS.sync.boot();
      await NS.seed();
      const requested = params.get("project");
      let project = null;
      if (requested) project = await NS.db.getProject(requested);
      if (!project) {
        const last = NS.prefs.get("lastProject");
        if (last) project = await NS.db.getProject(last);
      }
      if (!project) {
        const list = await NS.db.listProjects();
        project = list[0] || null;
      }
      if (!project) {
        project = NS.templates.blank("Untitled Project");
        const javaName = "Main.java";
        const javaCode = (NS.templates && typeof NS.templates.boilerplate === "function")
          ? NS.templates.boilerplate(javaName, "java")
          : "public class Main {\n    public static void main(String[] args) {\n        System.out.println(\"Hello, DEVNEX!\");\n    }\n}\n";
        project.files.push(NS.tree.makeFile(javaName, javaCode));
        const signedIn = !!(NS.auth && NS.auth.isSignedIn && NS.auth.isSignedIn());
        if (signedIn) {
          try { await NS.db.putProject(project); } catch (_) { this.guestMode = true; }
        } else {
          // Guest: keep it in memory only.
          this.guestMode = true;
        }
      }
      this.setProject(project);
    }

    setProject(project) {
      this.project = project;
      this.dirty.clear();
      this.models.forEach((model) => model.dispose());
      this.models.clear();
      this.viewStates.clear();
      NS.prefs.set("lastProject", project.id);
      const saved = NS.prefs.get("tabs:" + project.id, null);
      const files = NS.tree.files(project);
      const valid = (id) => files.some((file) => file.id === id);
      if (saved && Array.isArray(saved.open)) {
        this.openTabs = saved.open.filter(valid);
        this.activeFileId = valid(saved.active) ? saved.active : this.openTabs[0] || null;
      } else {
        const preferred = files.find((file) => /^index\.html$/i.test(file.name)) || files[0] || null;
        this.openTabs = preferred ? [preferred.id] : [];
        this.activeFileId = preferred ? preferred.id : null;
      }
      this.saveTabsState();
    }

    /* ------------------------------------------------------------
       UI wiring
       ------------------------------------------------------------ */
    bindShell() {
      const nameBtn = qs("#project-name-btn");
      if (nameBtn) {
        nameBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          this.toggleProjectMenu();
        });
      }
      document.addEventListener("click", (event) => {
        if (!event.target.closest("#project-menu") && !event.target.closest("#project-name-btn")) {
          qs("#project-menu") && (qs("#project-menu").hidden = true);
        }
      });

      const langSelect = qs("#lang-select");
      if (langSelect) {
        langSelect.addEventListener("change", () => this.setActiveLanguage(langSelect.value));
      }

      qs("#run-btn") && qs("#run-btn").addEventListener("click", () => this.run());
      qs("#stop-btn") && qs("#stop-btn").addEventListener("click", () => this.stop());
      qs("#save-btn") && qs("#save-btn").addEventListener("click", () => this.saveProject({ notify: true }));
      qs("#format-btn") && qs("#format-btn").addEventListener("click", () => this.formatDocument());
      qs("#quick-open-btn") && qs("#quick-open-btn").addEventListener("click", () => this.palette.show());
      qs("#commands-btn") && qs("#commands-btn").addEventListener("click", () => this.palette.showCommands());
      qs("#settings-editor-btn") && qs("#settings-editor-btn").addEventListener("click", () => this.openEditorQuickSettings());
      qs("#zen-btn") && qs("#zen-btn").addEventListener("click", () => this.toggleZen());
      qs("#tabs-close-all") && qs("#tabs-close-all").addEventListener("click", () => this.closeAllTabs());
      qs("#status-zen-exit") && qs("#status-zen-exit").addEventListener("click", () => this.exitZen());
      qs("#status-problems") && qs("#status-problems").addEventListener("click", () => this.openProblems());
      qs("#status-runtime") &&
        qs("#status-runtime").addEventListener("click", () => {
          window.location.href = NS.dom.basePath() + "pages/settings.html#execution";
        });
      qs("#status-language") && qs("#status-language").addEventListener("click", () => this.openLanguagePicker());
      qs("#status-indent") && qs("#status-indent").addEventListener("click", () => this.openEditorQuickSettings());

      qs("#empty-new-file") && qs("#empty-new-file").addEventListener("click", () => this.createFile(null));
      qs("#empty-open-project") &&
        qs("#empty-open-project").addEventListener("click", () => {
          window.location.href = NS.dom.basePath() + "pages/projects.html";
        });
      qs("#monaco-retry") &&
        qs("#monaco-retry").addEventListener("click", async () => {
          qs("#editor-fallback").classList.remove("is-visible");
          qs("#editor-loading").style.display = "flex";
          try {
            await this.loadMonaco();
            this.createEditor();
            qs("#editor-loading").style.display = "none";
            this.openInitialFile();
          } catch (err) {
            this.showMonacoFallback(err.message);
          }
        });

      const fileInput = qs("#file-input");
      if (fileInput) {
        fileInput.addEventListener("change", () => {
          if (fileInput.files && fileInput.files.length) this.importFiles(fileInput.files);
          fileInput.value = "";
        });
      }

      const mobileScrim = qs("#ide-scrim");
      if (mobileScrim) {
        mobileScrim.addEventListener("click", () => this.closeMobileSide());
      }
      qsa("[data-side-close]").forEach((button) => button.addEventListener("click", () => this.closeMobileSide()));

      window.addEventListener("beforeunload", (event) => {
        if (this.dirty.size) {
          this.saveProject({ silent: true });
          event.preventDefault();
          event.returnValue = "";
        }
      });

      window.addEventListener("resize", debounce(() => this.editor && this.editor.layout(), 120));
    }

    bindProjectMenu() {
      const menu = qs("#project-menu");
      if (!menu) return;
      const bind = (selector, fn) => {
        const node = qs(selector, menu);
        if (node) {
          node.addEventListener("click", () => {
            menu.hidden = true;
            fn();
          });
        }
      };
      bind("[data-menu-rename]", () => this.renameProject());
      bind("[data-menu-duplicate]", () => this.duplicateProject());
      bind("[data-menu-export]", () => this.exportProject());
      bind("[data-menu-import]", () => this.pickFiles());
      bind("[data-menu-new-file]", () => this.createFile(null));
      bind("[data-menu-projects]", () => (window.location.href = NS.dom.basePath() + "pages/projects.html"));
      bind("[data-menu-settings]", () => (window.location.href = NS.dom.basePath() + "pages/settings.html#editor"));
      bind("[data-menu-delete]", () => this.deleteProject());
    }

    toggleProjectMenu() {
      const menu = qs("#project-menu");
      if (!menu) return;
      const button = qs("#project-name-btn");
      menu.hidden = !menu.hidden;
      if (!menu.hidden && button) {
        const rect = button.getBoundingClientRect();
        menu.style.top = rect.bottom + 6 + "px";
        menu.style.left = Math.min(rect.left, window.innerWidth - 240) + "px";
      }
    }

    bindRail() {
      qsa("#activity-rail [data-view]").forEach((button) => {
        button.addEventListener("click", () => this.openSide(button.dataset.view, true));
      });
      qsa("[data-toggle-side]").forEach((button) => {
        button.addEventListener("click", () => this.toggleExplorer());
      });
    }

    openSide(name, fromClick) {
      if (!name) return;
      const same = this.currentSide === name;
      this.currentSide = name;
      if (fromClick && same && isMobile() && qs("#ide-side").classList.contains("is-mobile-open")) {
        this.closeMobileSide();
        return;
      }
      qsa("#activity-rail [data-view]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.view === name);
      });
      qsa("[data-side-view]", qs("#ide-side")).forEach((view) => {
        view.classList.toggle("is-active", view.dataset.sideView === name);
      });
      qs("#ide-side").classList.remove("is-collapsed");
      qs("#explorer-resizer").classList.remove("is-collapsed");
      const title = qs("#side-title");
      if (title) title.textContent = name.charAt(0).toUpperCase() + name.slice(1);
      if (isMobile()) {
        qs("#ide-side").classList.add("is-mobile-open");
        qs("#ide-scrim").classList.add("is-open");
      }
      if (name === "search") this.search.focus();
      if (name === "history") this.historyList.load();
    }

    closeMobileSide() {
      qs("#ide-side").classList.remove("is-mobile-open");
      qs("#ide-scrim").classList.remove("is-open");
    }

    toggleExplorer() {
      if (isMobile()) {
        const open = qs("#ide-side").classList.contains("is-mobile-open");
        if (open) this.closeMobileSide();
        else this.openSide(this.currentSide || "explorer");
        return;
      }
      const side = qs("#ide-side");
      const resizer = qs("#explorer-resizer");
      const collapsed = side.classList.toggle("is-collapsed");
      resizer.classList.toggle("is-collapsed", collapsed);
      qsa("#activity-rail [data-view]").forEach((button) => {
        button.classList.toggle("is-active", !collapsed && button.dataset.view === this.currentSide);
      });
      if (this.editor) setTimeout(() => this.editor.layout(), 60);
    }

    bindResizers() {
      const setup = (handle, direction, getSize, apply, persistKey, min, max) => {
        if (!handle) return;
        let dragging = false;
        let start = 0;
        let base = 0;
        const onMove = (event) => {
          if (!dragging) return;
          const point = direction === "x" ? event.clientX : event.clientY;
          const delta = direction === "x" ? point - start : start - point;
          const value = NS.dom.clamp(base + delta, min, max);
          apply(value);
        };
        const onUp = () => {
          if (!dragging) return;
          dragging = false;
          handle.classList.remove("is-dragging");
          document.body.style.cursor = "";
          document.body.style.userSelect = "";
          const size = getSize();
          if (persistKey) NS.prefs.set(persistKey, size);
          if (this.editor) this.editor.layout();
        };
        handle.addEventListener("pointerdown", (event) => {
          dragging = true;
          start = direction === "x" ? event.clientX : event.clientY;
          base = getSize();
          handle.classList.add("is-dragging");
          document.body.style.cursor = direction === "x" ? "col-resize" : "row-resize";
          document.body.style.userSelect = "none";
          try { handle.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
          event.preventDefault();
        });
        handle.addEventListener("pointermove", onMove);
        handle.addEventListener("pointerup", onUp);
        handle.addEventListener("pointercancel", onUp);
      };

      const side = qs("#ide-side");
      setup(
        qs("#explorer-resizer"),
        "x",
        () => side.getBoundingClientRect().width,
        (value) => side.style.setProperty("width", value + "px"),
        "explorerWidth",
        180,
        460
      );

      const consoleEl = qs("#ide-console");
      setup(
        qs("#console-resizer"),
        "y",
        () => consoleEl.getBoundingClientRect().height,
        (value) => consoleEl.style.setProperty("height", value + "px"),
        "consoleHeight",
        90,
        Math.max(160, window.innerHeight - 220)
      );

      const width = NS.prefs.get("explorerWidth");
      if (width) side.style.width = width + "px";
      const height = NS.prefs.get("consoleHeight");
      if (height) consoleEl.style.height = height + "px";
      if (!NS.prefs.get("consoleOpen", true)) this.consoleView.toggleCollapse(true);
      if (!NS.prefs.get("explorerOpen", true)) {
        side.classList.add("is-collapsed");
        qs("#explorer-resizer").classList.add("is-collapsed");
      }
    }

    bindConsoleToggle() {
      const toggle = qs("#console-toggle-btn");
      if (toggle) {
        toggle.addEventListener("click", () => {
          this.consoleView.toggleCollapse();
          NS.prefs.set("consoleOpen", !this.consoleView.isCollapsed());
          this.editor && setTimeout(() => this.editor.layout(), 200);
        });
      }
      const outputStatus = qs("#status-output");
      if (outputStatus) {
        outputStatus.addEventListener("click", () => {
          this.consoleView.toggleCollapse();
          this.editor && setTimeout(() => this.editor.layout(), 200);
        });
      }
      NS.prefs.subscribe((key) => {
        if (key === "consoleOpen") {
          this.consoleView.toggleCollapse(!NS.prefs.get("consoleOpen"));
        }
      });
    }

    bindKeyboard() {
      document.addEventListener("keydown", (event) => {
        const mod = event.ctrlKey || event.metaKey;
        const key = event.key.toLowerCase();
        if (mod && !event.shiftKey && key === "s") {
          event.preventDefault();
          this.saveProject({ notify: true });
          return;
        }
        if (mod && event.key === "Enter") {
          event.preventDefault();
          this.run();
          return;
        }
        if (mod && event.shiftKey && key === "f") {
          event.preventDefault();
          this.openSide("search");
          return;
        }
        if (mod && !event.shiftKey && key === "p") {
          event.preventDefault();
          this.palette.show();
          return;
        }
        if (mod && event.shiftKey && key === "p") {
          event.preventDefault();
          this.palette.showCommands();
          return;
        }
        if (mod && !event.shiftKey && key === "b") {
          event.preventDefault();
          this.toggleExplorer();
          return;
        }
        if (mod && event.key === "`") {
          event.preventDefault();
          this.consoleView.toggleCollapse();
          this.editor && setTimeout(() => this.editor.layout(), 200);
          return;
        }
        if (event.altKey && event.shiftKey && key === "f") {
          event.preventDefault();
          this.formatDocument();
          return;
        }
        if (event.key === "Escape" && this.zen) {
          this.exitZen();
        }
      });
    }

    bindPrefs() {
      NS.prefs.subscribe((key) => {
        if (
          ["fontSize", "wordWrap", "minimap", "tabSize", "ligatures", "lineNumbers", "autosave", "stickyScroll"].includes(key)
        ) {
          this.applyEditorPrefs();
        }
      });
    }

    bindTheme() {
      document.addEventListener("devnex:theme", (event) => {
        if (this.monaco && this.editor) {
          const theme = event.detail && event.detail.theme === "dark" ? "devnex-dark" : "devnex-light";
          this.monaco.editor.setTheme(theme);
        }
      });
    }

    /* ------------------------------------------------------------
       Monaco
       ------------------------------------------------------------ */
    loadMonaco() {
      return new Promise((resolve, reject) => {
        if (!window.require) {
          reject(new Error("The Monaco loader did not load. Check your network connection."));
          return;
        }
        const timeout = setTimeout(() => reject(new Error("Monaco Editor took too long to load from the CDN.")), 30000);
        try {
          window.MonacoEnvironment = {
            getWorkerUrl: function () {
              const proxied = MONACO_BASE + "vs/base/worker/workerMain.js";
              const source =
                "self.MonacoEnvironment={baseUrl:'" + MONACO_BASE + "'};importScripts('" + proxied + "');";
              return "data:text/javascript;charset=utf-8," + encodeURIComponent(source);
            },
          };
          window.require.config({ paths: { vs: MONACO_BASE + "vs" } });
          window.require(
            ["vs/editor/editor.main"],
            () => {
              clearTimeout(timeout);
              this.monaco = window.monaco;
              resolve(window.monaco);
            },
            (err) => {
              clearTimeout(timeout);
              reject(new Error("Monaco Editor failed to load. " + (err && err.message ? err.message : "")));
            }
          );
        } catch (err) {
          clearTimeout(timeout);
          reject(err);
        }
      });
    }

    createEditor() {
      const monaco = this.monaco;
      this.monacoLangs = new Set(monaco.languages.getLanguages().map((item) => item.id));
      this.defineThemes();
      const options = this.editorOptions();
      this.editor = monaco.editor.create(qs("#monaco-host"), options);
      monaco.editor.setTheme(NS.theme.resolved() === "dark" ? "devnex-dark" : "devnex-light");

      this.editor.onDidChangeCursorPosition((event) => {
        this.statusBar.setCursor(event.position.lineNumber, event.position.column);
      });

      this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => this.saveProject({ notify: false }));
      this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => this.run());
      this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () => this.palette.show());
      this.editor.addCommand(monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF, () => this.formatDocument());
      this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () => this.openSide("search"));

      // TypeScript diagnostics: keep the language service honest but don't block quick demos.
      monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
        target: monaco.languages.typescript.ScriptTarget.ES2020,
        allowJs: true,
        checkJs: false,
        noEmit: true,
      });
      monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
        target: monaco.languages.typescript.ScriptTarget.ES2020,
        module: monaco.languages.typescript.ModuleKind.ESNext,
        moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
        allowNonTsExtensions: true,
        noEmit: true,
        strict: false,
      });

      this.applyEditorPrefs();
      this.statusBar.setIndent(NS.prefs.get("tabSize"), true);
      this.wireMarkerListener();
    }

    editorOptions() {
      return Object.assign({}, DEFAULT_EDITOR_OPTIONS, {
        fontSize: Number(NS.prefs.get("fontSize")) || 13.5,
        wordWrap: NS.prefs.get("wordWrap") ? "on" : "off",
        minimap: { enabled: Boolean(NS.prefs.get("minimap")), scale: 1, showSlider: "mouseover" },
        tabSize: Number(NS.prefs.get("tabSize")) || 2,
        fontLigatures: Boolean(NS.prefs.get("ligatures")),
        lineNumbers: NS.prefs.get("lineNumbers") ? "on" : "off",
        stickyScroll: { enabled: Boolean(NS.prefs.get("stickyScroll")) },
      });
    }

    applyEditorPrefs() {
      if (!this.editor) return;
      const opts = this.editorOptions();
      this.editor.updateOptions({
        fontSize: opts.fontSize,
        wordWrap: opts.wordWrap,
        minimap: opts.minimap,
        tabSize: opts.tabSize,
        fontLigatures: opts.fontLigatures,
        lineNumbers: opts.lineNumbers,
        stickyScroll: opts.stickyScroll,
      });
      this.statusBar.setIndent(opts.tabSize, true);
    }

    defineThemes() {
      const monaco = this.monaco;
      monaco.editor.defineTheme("devnex-light", {
        base: "vs",
        inherit: true,
        rules: [
          { token: "comment", foreground: "8b8f8c", fontStyle: "italic" },
          { token: "keyword", foreground: "b83a1b" },
          { token: "string", foreground: "1b7a5a" },
          { token: "number", foreground: "9a5b00" },
          { token: "regexp", foreground: "9a5b00" },
          { token: "type", foreground: "7b3f9c" },
          { token: "type.identifier", foreground: "7b3f9c" },
          { token: "function", foreground: "2d5fa5" },
          { token: "tag", foreground: "a63a2d" },
          { token: "attribute.name", foreground: "8a5a12" },
          { token: "attribute.value", foreground: "1b7a5a" },
          { token: "variable", foreground: "15181b" },
          { token: "delimiter", foreground: "6d747c" },
        ],
        colors: {
          "editor.background": "#fbfaf7",
          "editor.foreground": "#15181b",
          "editorLineNumber.foreground": "#a6a096",
          "editorLineNumber.activeForeground": "#6d747c",
          "editorCursor.foreground": "#e2522a",
          "editor.selectionBackground": "#f3d8cd",
          "editor.inactiveSelectionBackground": "#f5e3db",
          "editor.lineHighlightBackground": "#f2efe7",
          "editorIndentGuide.background1": "#ece9e1",
          "editorIndentGuide.activeBackground1": "#d8d3c8",
          "editorWidget.background": "#ffffff",
          "editorWidget.border": "#e5e1d8",
          "editorSuggestWidget.background": "#ffffff",
          "editorSuggestWidget.border": "#e5e1d8",
          "editorHoverWidget.background": "#ffffff",
          "editorHoverWidget.border": "#e5e1d8",
          "editorBracketMatch.border": "#e2b6a4",
          "editorBracketHighlight.foreground1": "#e2522a",
          "editorBracketHighlight.foreground2": "#2e5fa3",
          "editorBracketHighlight.foreground3": "#1c7a5e",
          "editorGutter.background": "#fbfaf7",
          "scrollbarSlider.background": "#d8d3c880",
          "scrollbarSlider.hoverBackground": "#c6c0b380",
          "minimap.background": "#f8f6f1",
        },
      });

      monaco.editor.defineTheme("devnex-dark", {
        base: "vs-dark",
        inherit: true,
        rules: [
          { token: "comment", foreground: "6f7a80", fontStyle: "italic" },
          { token: "keyword", foreground: "ff8a66" },
          { token: "string", foreground: "7fd6ac" },
          { token: "number", foreground: "e8c07a" },
          { token: "regexp", foreground: "e8c07a" },
          { token: "type", foreground: "c9a4ea" },
          { token: "type.identifier", foreground: "c9a4ea" },
          { token: "function", foreground: "84b4f4" },
          { token: "tag", foreground: "ff8d7e" },
          { token: "attribute.name", foreground: "eac27e" },
          { token: "attribute.value", foreground: "7fd6ac" },
          { token: "variable", foreground: "f2f0ea" },
          { token: "delimiter", foreground: "8f979c" },
        ],
        colors: {
          "editor.background": "#0f1417",
          "editor.foreground": "#f2f0ea",
          "editorLineNumber.foreground": "#5f6a70",
          "editorLineNumber.activeForeground": "#aeb7bc",
          "editorCursor.foreground": "#ff6b3d",
          "editor.selectionBackground": "#3a2419",
          "editor.inactiveSelectionBackground": "#2a1d17",
          "editor.lineHighlightBackground": "#161c20",
          "editorIndentGuide.background1": "#232a2f",
          "editorIndentGuide.activeBackground1": "#3a464d",
          "editorWidget.background": "#12171a",
          "editorWidget.border": "#242b30",
          "editorSuggestWidget.background": "#12171a",
          "editorSuggestWidget.border": "#242b30",
          "editorHoverWidget.background": "#12171a",
          "editorHoverWidget.border": "#242b30",
          "editorBracketMatch.border": "#7a3c24",
          "editorBracketHighlight.foreground1": "#ff6b3d",
          "editorBracketHighlight.foreground2": "#84b4f4",
          "editorBracketHighlight.foreground3": "#7fd6ac",
          "editorGutter.background": "#0f1417",
          "scrollbarSlider.background": "#3a464d66",
          "scrollbarSlider.hoverBackground": "#3a464d99",
          "minimap.background": "#0d1214",
        },
      });
    }

    monacoLanguage(languageId) {
      const lang = NS.languages.get(languageId);
      if (this.monacoLangs.has(lang.monaco)) return lang.monaco;
      return "plaintext";
    }

    /* ------------------------------------------------------------
       Files & tabs
       ------------------------------------------------------------ */
    ensureModel(file) {
      if (this.models.has(file.id)) return this.models.get(file.id);
      const monaco = this.monaco;
      const uri = monaco.Uri.from({
        scheme: "inmemory",
        authority: "devnex",
        path: "/" + this.project.id + "/" + file.id + "/" + file.name,
      });
      const model = monaco.editor.createModel(file.content || "", this.monacoLanguage(file.language), uri);
      model.onDidChangeContent(() => {
        const node = NS.tree.find(this.project, file.id);
        if (!node) return;
        node.content = model.getValue();
        const wasDirty = this.dirty.has(file.id);
        this.dirty.add(file.id);
        if (!wasDirty) this.renderTabs();
        this.setSaveState("dirty");
        this.scheduleAutosave();
        this.scheduleDiagnostics(file.id);
      });
      this.models.set(file.id, model);
      this.refreshDiagnostics(file.id);
      return model;
    }

    openInitialFile() {
      const active = this.activeFileId ? NS.tree.find(this.project, this.activeFileId) : null;
      if (active && active.type === "file") {
        this.openFile(active.id, null, { initial: true });
      } else if (this.openTabs.length) {
        this.openFile(this.openTabs[0], null, { initial: true });
      } else {
        this.showEmpty(true);
      }
    }

    openFile(fileId, lineNumber, options) {
      const file = NS.tree.find(this.project, fileId);
      if (!file || file.type !== "file") return;
      if (!this.editor) {
        this.activeFileId = fileId;
        this.showEmpty(true);
        return;
      }
      if (this.activeFileId && this.activeFileId !== fileId) {
        const previous = this.models.get(this.activeFileId);
        if (previous) {
          try { this.viewStates.set(this.activeFileId, this.editor.saveViewState()); } catch (err) { /* ignore */ }
        }
      }
      if (!this.openTabs.includes(fileId)) this.openTabs.push(fileId);
      let model;
      try {
        model = this.ensureModel(file);
      } catch (err) {
        NS.dialog.error("Could not open " + file.name + ": " + err.message);
        return;
      }
      this.activeFileId = fileId;
      this.showEmpty(false);
      qs("#editor-loading").style.display = "none";
      if (this.editor.getModel() !== model) this.editor.setModel(model);
      const state = this.viewStates.get(fileId);
      if (state) {
        try { this.editor.restoreViewState(state); } catch (err) { /* ignore */ }
      }
      if (lineNumber) {
        this.editor.revealLineInCenter(Number(lineNumber));
        this.editor.setPosition({ lineNumber: Number(lineNumber), column: 1 });
      }
      this.editor.focus();
      this.renderTabs();
      this.renderExplorer();
      this.updateActiveChrome();
      this.saveTabsState();
      if (!(options && options.initial)) this.closeMobileSide();
      this.setSaveState(this.dirty.has(fileId) ? "dirty" : "saved");
    }

    updateActiveChrome() {
      const file = this.activeFile();
      if (!file) {
        this.statusBar.setLanguage("plaintext");
        this.statusBar.setRuntime(NS.runner.runtimeInfo("plaintext"));
        if (this.consoleView) { this.consoleView.markerProblems = []; this.consoleView.renderProblems(); this.consoleView.updateProblemBadge(); }
        return;
      }
      this.statusBar.setLanguage(file.language);
      this.consoleView.setRuntime(NS.runner.runtimeInfo(file.language));
      const select = qs("#lang-select");
      if (select) select.value = file.language;
      this.statusBar.setRuntime(NS.runner.runtimeInfo(file.language));
      const runtime = NS.runner.runtimeInfo(file.language);
      this.statusBar.setState("ready", runtime.label === "Remote runtime" ? "Remote runtime" : "Ready");
      this.refreshDiagnostics(file.id);
      this.syncProblemsFromMarkers();
    }

    activeFile() {
      return this.activeFileId ? NS.tree.find(this.project, this.activeFileId) : null;
    }

    closeTab(fileId) {
      const finish = async () => {
        const index = this.openTabs.indexOf(fileId);
        if (index === -1) return;
        if (this.dirty.has(fileId)) {
          if (NS.prefs.get("autosave")) {
            await this.saveProject({ silent: true });
          } else {
            const discard = await NS.dialog.confirm({
              title: "Discard unsaved changes?",
              message: "This file has changes that autosave is not handling. Closing the tab will discard them.",
              confirmText: "Discard",
              danger: true,
            });
            if (!discard) return;
            this.dirty.delete(fileId);
          }
        }
        const model = this.models.get(fileId);
        if (model) {
          model.dispose();
          this.models.delete(fileId);
        }
        this.viewStates.delete(fileId);
        this.dirty.delete(fileId);
        this.openTabs.splice(index, 1);
        if (this.activeFileId === fileId) {
          this.activeFileId = this.openTabs[index] || this.openTabs[index - 1] || null;
        }
        if (this.activeFileId) {
          this.openFile(this.activeFileId, null, { initial: true });
        } else {
          if (this.editor) this.editor.setModel(null);
          this.showEmpty(true);
        }
        this.renderTabs();
        this.saveTabsState();
        this.setSaveState(this.dirty.size ? "dirty" : "saved");
      };
      finish();
    }

    closeAllTabs() {
      if (!this.openTabs.length) return;
      const close = async () => {
        if (NS.prefs.get("autosave") && this.dirty.size) await this.saveProject({ silent: true });
        this.models.forEach((model) => model.dispose());
        this.models.clear();
        this.viewStates.clear();
        this.dirty.clear();
        this.openTabs = [];
        this.activeFileId = null;
        if (this.editor) this.editor.setModel(null);
        this.showEmpty(true);
        this.renderTabs();
        this.saveTabsState();
      };
      close();
    }

    renderTabs() {
      if (!this.tabsView) return;
      const files = this.openTabs.map((id) => NS.tree.find(this.project, id)).filter(Boolean);
      this.tabsView.render(files, this.activeFileId, this.dirty);
    }

    renderExplorer() {
      if (this.explorer) this.explorer.render(this.project, this.activeFileId);
    }

    showEmpty(show) {
      const empty = qs("#editor-empty");
      if (empty) empty.classList.toggle("is-visible", Boolean(show));
    }

    saveTabsState() {
      if (!this.project) return;
      NS.prefs.set("tabs:" + this.project.id, { open: this.openTabs.slice(), active: this.activeFileId || "" });
    }

    /* ------------------------------------------------------------
       Project chrome
       ------------------------------------------------------------ */
    renderProjectChrome() {
      const name = qs("#project-name");
      if (name) name.textContent = this.project.name;
      document.title = this.project.name + " — DEVNEX IDE";
      this.renderTabs();
      this.renderExplorer();
    }

    populateLanguageSelect() {
      const select = qs("#lang-select");
      if (!select) return;
      select.replaceChildren();
      NS.languages.all.forEach((lang) => {
        const option = document.createElement("option");
        option.value = lang.id;
        option.textContent = lang.name;
        select.appendChild(option);
      });
      if (this.activeFile()) select.value = this.activeFile().language;
    }

    setActiveLanguage(languageId) {
      const file = this.activeFile();
      if (!file) return;
      const lang = NS.languages.get(languageId);
      file.language = lang.id;
      const model = this.models.get(file.id);
      if (model) this.monaco.editor.setModelLanguage(model, this.monacoLanguage(lang.id));
      this.renderTabs();
      this.renderExplorer();
      this.updateActiveChrome();
      const select = qs("#lang-select");
      if (select) select.value = lang.id;
      this.dirty.add(file.id);
      this.scheduleAutosave();
      this.setSaveState("dirty");
      NS.dialog.info("Language set to " + lang.name + ".", "File language");
    }

    openLanguagePicker() {
      const file = this.activeFile();
      if (!file) return;
      const select = el("select", { class: "select" });
      NS.languages.all.forEach((lang) => {
        const option = el("option", { value: lang.id, text: lang.name + " · " + lang.engine });
        if (lang.id === file.language) option.selected = true;
        select.appendChild(option);
      });
      const handle = NS.dialog.open({
        title: "File language",
        description: "Language controls syntax highlighting and which runtime executes the file.",
        icon: "braces",
        body: el("div", { class: "field" }, [
          el("label", { class: "field-label", text: file.name }),
          select,
          el("div", { class: "field-hint", text: "Changing the language does not rename the file." }),
        ]),
      });
      const cancel = el("button", { class: "btn", text: "Cancel" });
      const save = el("button", { class: "btn btn-primary", text: "Apply" });
      cancel.addEventListener("click", () => handle.close());
      save.addEventListener("click", () => {
        handle.close();
        this.setActiveLanguage(select.value);
      });
      handle.footer.append(cancel, save);
      NS.icons.refresh();
    }

    setSaveState(state) {
      const node = qs("#save-state");
      const label = qs("#save-state-label");
      if (!node) return;
      node.classList.remove("is-dirty", "is-saving");
      if (!label) return;
      const updated = NS.format.time(Date.now());
      if (state === "dirty") {
        node.classList.add("is-dirty");
        label.textContent = "Unsaved changes";
        const icon = node.querySelector("[data-lucide]");
        if (icon) icon.setAttribute("data-lucide", "circle");
      } else if (state === "saving") {
        node.classList.add("is-saving");
        label.textContent = "Saving…";
      } else if (state === "error") {
        label.textContent = "Save failed";
      } else {
        label.textContent = "Saved " + updated;
      }
      NS.icons.refresh();
    }

    scheduleAutosave() {
      if (!NS.prefs.get("autosave")) return;
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = setTimeout(() => {
        this.saveProject({ silent: true });
      }, 1400);
    }

    async saveProject(options) {
      if (!this.project) return;
      const opts = options || {};
      const signedIn = !!(NS.auth && NS.auth.isSignedIn && NS.auth.isSignedIn());
      if (!signedIn) {
        this.setSaveState("dirty");
        if (!opts.silent && !opts.auto) {
          NS.dialog.confirm({
            title: "Sign in to save",
            message: "You can keep editing and running code without an account. To save this project to your account (and keep it private to you), sign in or register.",
            confirmText: "Sign in / Register",
            cancelText: "Not now",
            icon: "log-in",
          }).then((go) => {
            if (go) window.location.href = NS.dom.basePath() + "pages/login.html?next=" + encodeURIComponent(window.location.pathname + window.location.search);
          });
        }
        return;
      }
      this.syncModels();
      const run = async () => {
        this.setSaveState("saving");
        try {
          await NS.db.putProject(this.project);
          this.dirty.clear();
          this.renderTabs();
          this.setSaveState("saved");
          if (opts.notify) NS.dialog.success("Project saved.", "Saved");
          if (NS.shell) NS.shell.refresh();
          await this.historyRefresh();
        } catch (err) {
          console.error("[DEVNEX] save failed", err);
          this.setSaveState("error");
          NS.dialog.error("Could not save the project: " + err.message, "Save failed");
        }
      };
      this.savePromise = this.savePromise.then(run, run);
      return this.savePromise;
    }

    syncModels() {
      this.models.forEach((model, id) => {
        const file = NS.tree.find(this.project, id);
        if (file) file.content = model.getValue();
      });
    }

    async historyRefresh() {
      if (this.consoleView) this.consoleView.loadHistory();
      if (this.historyList) this.historyList.load();
    }

    /* ------------------------------------------------------------
       Explorer operations
       ------------------------------------------------------------ */
    async createFile(parentId) {
      const target = typeof parentId === "string" ? parentId : null;
      const suggestion = this.suggestionForFile(target);
      const name = await NS.dialog.prompt({
        title: "New file",
        label: "File name",
        value: suggestion,
        description: "Extensions decide the language. You can change it later.",
        hint: "Examples: app.js, main.py, query.sql, Main.java",
        confirmText: "Create file",
        validate: (value) => {
          if (/[\\/]/.test(value)) return "File names cannot contain slashes.";
          if (!/\.[a-z0-9]+$/i.test(value) && !/^(dockerfile|makefile|license)$/i.test(value)) {
            return "Add an extension, for example .js or .py.";
          }
          return null;
        },
      });
      if (!name) return;
      if (!this.project) return;
      const unique = NS.tree.ensureUniqueName(this.project, target, name);
      const lang = (NS.languages.fromFilename ? NS.languages.fromFilename(unique) : NS.languages.fromExtension(unique));
      const langId = (lang && lang.id) || "plaintext";
      let content = "";
      try {
        if (NS.templates && typeof NS.templates.boilerplate === "function") content = NS.templates.boilerplate(unique, langId) || "";
        else if (NS.tree && typeof NS.tree.boilerplate === "function") content = NS.tree.boilerplate(unique, langId) || "";
      } catch (_) { content = ""; }
      const file = NS.tree.makeFile(unique, content, target);
      this.project.files.push(file);
      if (target) this.explorer.expanded.add(target);
      this.renderExplorer();
      this.openFile(file.id);
      try {
        const p = this.saveProject({ silent: true, auto: true });
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (_) {}
      NS.dialog.success("Created " + unique + ".");
    }

    suggestionForFile(parentId) {
      return "Main.java";
    }

    async createFolder(parentId) {
      const target = typeof parentId === "string" ? parentId : null;
      const name = await NS.dialog.prompt({
        title: "New folder",
        label: "Folder name",
        value: "src",
        confirmText: "Create folder",
        validate: (value) => (/[\\/]/.test(value) ? "Folder names cannot contain slashes." : null),
      });
      if (!name) return;
      const unique = NS.tree.ensureUniqueName(this.project, target, name);
      const folder = NS.tree.makeFolder(unique, target);
      this.project.files.push(folder);
      if (target) this.explorer.expanded.add(target);
      this.explorer.expanded.add(folder.id);
      this.explorer.persist();
      this.renderExplorer();
      await this.saveProject({ silent: true });
      NS.dialog.success("Created folder " + unique + ".");
    }

    async renameNode(id) {
      const node = NS.tree.find(this.project, id);
      if (!node) return;
      const original = node.name;
      const name = await NS.dialog.prompt({
        title: node.type === "folder" ? "Rename folder" : "Rename file",
        label: "New name",
        value: original,
        confirmText: "Rename",
        selectExtension: node.type === "file",
        validate: (value) => {
          if (/[\\/]/.test(value)) return "Names cannot contain slashes.";
          const siblings = this.project.files.filter((item) => item.parentId === node.parentId && item.id !== node.id);
          if (siblings.some((item) => item.name.toLowerCase() === value.toLowerCase())) {
            return "A file or folder with that name already exists here.";
          }
          return null;
        },
      });
      if (!name || name === original) return;
      node.name = name;
      if (node.type === "file") {
        node.language = NS.languages.fromFilename(name).id;
        const model = this.models.get(node.id);
        if (model) this.monaco && this.monaco.editor.setModelLanguage(model, this.monacoLanguage(node.language));
        this.updateActiveChrome();
      }
      if (this.activeFileId === node.id) this.updateActiveChrome();
      this.renderExplorer();
      this.renderTabs();
      await this.saveProject({ silent: true, notify: false });
      NS.dialog.success("Renamed to " + name + ".");
    }

    async deleteNode(id) {
      const node = NS.tree.find(this.project, id);
      if (!node) return;
      const ids = NS.tree.descendants(this.project, id);
      const fileCount = this.project.files.filter((item) => ids.has(item.id) && item.type === "file").length;
      const confirmed = await NS.dialog.confirm({
        title: "Delete " + (node.type === "folder" ? "folder" : "file") + "?",
        message:
          node.type === "folder"
            ? "This removes “" + node.name + "” and everything inside it (" + fileCount + " files). This cannot be undone."
            : "“" + node.name + "” will be removed from this project. This cannot be undone.",
        confirmText: "Delete",
        danger: true,
        icon: "trash-2",
      });
      if (!confirmed) return;

      ids.forEach((nodeId) => {
        const model = this.models.get(nodeId);
        if (model) {
          model.dispose();
          this.models.delete(nodeId);
        }
        this.dirty.delete(nodeId);
        this.viewStates.delete(nodeId);
      });
      NS.tree.remove(this.project, id);
      this.openTabs = this.openTabs.filter((tabId) => !ids.has(tabId));
      if (this.activeFileId && ids.has(this.activeFileId)) {
        this.activeFileId = this.openTabs[0] || null;
      }
      if (this.activeFileId) {
        this.openFile(this.activeFileId, null, { initial: true });
      } else {
        if (this.editor) this.editor.setModel(null);
        this.showEmpty(true);
      }
      this.renderExplorer();
      this.renderTabs();
      this.saveTabsState();
      await this.saveProject({ silent: true });
      NS.dialog.success("Deleted " + node.name + ".");
    }

    pickFiles() {
      const input = qs("#file-input");
      if (input) input.click();
    }

    async importFiles(fileList) {
      const list = Array.from(fileList || []);
      if (!list.length) return;
      NS.dialog.info("Importing " + NS.format.pluralize(list.length, "file") + "…");
      let imported = 0;
      let skipped = 0;
      const folderMap = new Map();

      const ensureFolder = (path) => {
        if (!path) return null;
        if (folderMap.has(path)) return folderMap.get(path).id;
        const segments = path.split("/");
        let parentId = null;
        let current = "";
        segments.forEach((segment) => {
          current = current ? current + "/" + segment : segment;
          if (folderMap.has(current)) {
            parentId = folderMap.get(current).id;
            return;
          }
          const existing = this.project.files.find(
            (node) => node.type === "folder" && node.name === segment && (node.parentId || null) === (parentId || null)
          );
          if (existing) {
            folderMap.set(current, existing);
            parentId = existing.id;
            return;
          }
          const folder = NS.tree.makeFolder(segment, parentId);
          this.project.files.push(folder);
          folderMap.set(current, folder);
          parentId = folder.id;
        });
        return folderMap.get(path).id;
      };

      for (const file of list) {
        const ext = NS.languages.extOf(file.name).toLowerCase();
        if (NS.zip.BINARY_EXT.has(ext)) {
          skipped += 1;
          continue;
        }
        const relative = file.webkitRelativePath || file.name;
        const segments = relative.split("/");
        const name = segments.pop();
        const folderId = ensureFolder(segments.join("/"));
        const unique = NS.tree.ensureUniqueName(this.project, folderId, name);
        const text = await file.text();
        const node = NS.tree.makeFile(unique, text, folderId);
        this.project.files.push(node);
        imported += 1;
      }

      if (!imported) {
        NS.dialog.warn("No readable text files were imported. Binary assets are not supported in the editor.");
        return;
      }
      this.renderExplorer();
      await this.saveProject({ silent: true });
      NS.dialog.success(
        "Imported " + imported + " file" + (imported === 1 ? "" : "s") + "." + (skipped ? " Skipped " + skipped + " binary file(s)." : ""),
        "Import complete"
      );
      const first = NS.tree.files(this.project).filter((node) => node.content && !this.openTabs.includes(node.id)).pop();
      if (first) this.openFile(first.id);
    }

    /* ------------------------------------------------------------
       Project actions
       ------------------------------------------------------------ */
    async renameProject() {
      if (!this.project) return;
      const name = await NS.dialog.prompt({
        title: "Rename project",
        label: "Project name",
        value: this.project.name,
        confirmText: "Rename",
      });
      if (!name) return;
      this.project.name = name;
      await this.saveProject({ silent: true });
      this.renderProjectChrome();
      NS.dialog.success("Project renamed.");
    }

    async duplicateProject() {
      if (!this.project) return;
      const map = new Map();
      const files = this.project.files.map((node) => {
        const next = Object.assign({}, node);
        next.id = NS.dom.uid(node.type === "folder" ? "dir" : "file");
        map.set(node.id, next.id);
        return next;
      });
      files.forEach((node) => {
        if (node.parentId) node.parentId = map.get(node.parentId) || null;
      });
      const copy = NS.tree.makeProject(this.project.name + " copy", this.project.description, files);
      await NS.db.putProject(copy);
      NS.dialog.success("Created “" + copy.name + "”.");
      if (NS.shell) NS.shell.refresh();
    }

    async deleteProject() {
      if (!this.project) return;
      const confirmed = await NS.dialog.confirm({
        title: "Delete project?",
        message: "“" + this.project.name + "” and all of its files will be permanently removed from this browser.",
        confirmText: "Delete project",
        danger: true,
        icon: "trash-2",
      });
      if (!confirmed) return;
      try {
        await NS.db.deleteProject(this.project.id);
        NS.prefs.set("lastProject", "");
        NS.dialog.success("Project deleted.");
        setTimeout(() => {
          window.location.href = NS.dom.basePath() + "pages/projects.html";
        }, 450);
      } catch (err) {
        NS.dialog.error("Could not delete the project: " + err.message);
      }
    }

    async exportProject() {
      if (!this.project) return;
      try {
        await this.saveProject({ silent: true });
        await NS.zip.exportProject(this.project);
        NS.dialog.success("ZIP archive downloaded.", "Export complete");
      } catch (err) {
        NS.dialog.error("Export failed: " + err.message);
      }
    }

    /* ------------------------------------------------------------
       Diagnostics (real-time markers)
       ------------------------------------------------------------ */
    scheduleDiagnostics(fileId) {
      const prev = this.diagTimers.get(fileId);
      if (prev) clearTimeout(prev);
      this.diagTimers.set(
        fileId,
        setTimeout(() => {
          this.diagTimers.delete(fileId);
          this.refreshDiagnostics(fileId);
        }, 350)
      );
    }

    refreshDiagnostics(fileId) {
      const file = NS.tree.find(this.project, fileId);
      const model = this.models.get(fileId);
      if (!file || !model || !this.monaco) return;
      const lang = (file.language || "plaintext").toLowerCase();
      // Monaco provides built-in diagnostics for these; don't override them.
      if (["javascript", "typescript", "json", "css", "html"].includes(lang)) return;

      const seq = (this.diagSeq.get(fileId) || 0) + 1;
      this.diagSeq.set(fileId, seq);
      const code = model.getValue();
      const markers = this.computeMarkers(code, lang, file.name);
      // Ignore stale results.
      if ((this.diagSeq.get(fileId) || 0) !== seq) return;
      this.monaco.editor.setModelMarkers(model, "devnex-lint", markers);
      if (this.activeFileId === fileId) this.syncProblemsFromMarkers();
    }

    computeMarkers(code, lang, fileName) {
      const src = String(code || "");
      const markers = [];
      const push = (lineNumber, startColumn, endColumn, message, severity) => {
        markers.push({
          startLineNumber: Math.max(1, lineNumber),
          startColumn: Math.max(1, startColumn),
          endLineNumber: Math.max(1, lineNumber),
          endColumn: Math.max(2, endColumn),
          message: String(message || "Error"),
          severity: severity || this.monaco.MarkerSeverity.Error,
        });
      };
      const S = this.monaco.MarkerSeverity;

      // Generic bracket/quote balance (real-time, lightweight).
      const stack = [];
      const pairs = { ")": "(", "]": "[", "}": "{" };
      const open = new Set(["(", "[", "{"]);
      let inS = false, inD = false, inT = false, inLine = false, inBlock = false, esc = false;
      const lines = src.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        inLine = false;
        for (let j = 0; j < line.length; j++) {
          const ch = line[j];
          const next = line[j + 1];
          if (inLine) break;
          if (inBlock) {
            if (ch === "*" && next === "/") { inBlock = false; j++; }
            continue;
          }
          if (esc) { esc = false; continue; }
          if (inS) { if (ch === "\\") esc = true; else if (ch === "'") inS = false; continue; }
          if (inD) { if (ch === "\\") esc = true; else if (ch === '"') inD = false; continue; }
          if (inT) { if (ch === "\\") esc = true; else if (ch === "`") inT = false; continue; }
          if (ch === "/" && next === "/" && !["python", "ruby", "yaml", "sql"].includes(lang)) { inLine = true; continue; }
          if (ch === "#" && ["python", "ruby", "yaml", "shell", "plaintext"].includes(lang)) { inLine = true; continue; }
          if (ch === "/" && next === "*" && !["python", "ruby", "yaml", "sql"].includes(lang)) { inBlock = true; j++; continue; }
          if (ch === "'") { inS = true; continue; }
          if (ch === '"') { inD = true; continue; }
          if (ch === "`" && ["javascript", "typescript", "go"].includes(lang)) { inT = true; continue; }
          if (open.has(ch)) stack.push({ ch, line: i + 1, col: j + 1 });
          else if (pairs[ch]) {
            const top = stack[stack.length - 1];
            if (!top || top.ch !== pairs[ch]) {
              push(i + 1, j + 1, j + 2, "Unexpected '" + ch + "'.", S.Error);
            } else {
              stack.pop();
            }
          }
        }
        if (inS || inD) { // unterminated string (single-line)
          push(i + 1, 1, Math.max(2, line.length + 1), "Unterminated string.", S.Error);
          inS = false; inD = false; esc = false;
        }
      }
      stack.forEach((it) => push(it.line, it.col, it.col + 1, "Unclosed '" + it.ch + "'.", S.Error));

      // Language-specific lightweight checks.
      if (lang === "java") {
        const base = String(fileName || "").replace(/\.[^.]+$/, "").trim();
        const m = src.match(/\bpublic\s+(?:(?:abstract|final|sealed|strictfp)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/);
        if (m && base && m[1] !== base) {
          const idx = m.index || 0;
          const before = src.slice(0, idx);
          const lineNumber = before.split(/\r?\n/).length;
          const col = (before.length - before.lastIndexOf("\n"));
          push(
            lineNumber,
            col,
            col + m[0].length,
            "Public " + (m[0].match(/\b(class|interface|enum|record)\b/) || ["type"])[0] + " '" + m[1] + "' must match file name '" + base + ".java'.",
            S.Error
          );
        }
      }

      if (lang === "python") {
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (/\t/.test(line) && /^ +/.test(line)) push(i + 1, 1, 2, "Mixed tabs and spaces in indentation.", S.Warning);
          if (/^\s*(if|elif|else|for|while|def|class|try|except|finally|with)\b[^#]*[^:\s#]\s*(#.*)?$/.test(line) &&
              !/^\s*(return|break|continue|pass|raise|import|from)\b/.test(line) &&
              !/^\s*(if|elif|while)\b.*\b:\s*.+$/.test(line)) {
            // heuristic: block header missing ':' at end
            const trimmed = line.replace(/#.*$/, "").trimEnd();
            if (trimmed && !trimmed.endsWith(":") && /^(if|elif|else|for|while|def|class|try|except|finally|with)\b/.test(trimmed)) {
              push(i + 1, Math.max(1, line.length), line.length + 2, "Missing ':' at end of block statement.", S.Error);
            }
          }
        }
      }

      if (lang === "java" || lang === "c" || lang === "cpp" || lang === "csharp" || lang === "go" || lang === "rust" || lang === "kotlin" || lang === "php") {
        for (let i = 0; i < lines.length; i++) {
          const t = lines[i].trim();
          if (!t) continue;
          if (/^(if|for|while|switch|catch|function|class|struct|enum|namespace|interface|import|package|#include|#define|#pragma|using)\b/.test(t)) continue;
          if (/[{(,;:]$/.test(t)) continue;
          if (/^(&&|\|\||\+|\-|\*|\/|\.|::|->|\?|:)/.test(t)) continue;
          if (/[})]$/.test(t)) continue;
          // likely missing semicolon for simple statement lines
          if (/^(return|break|continue|throw|int|float|double|long|short|char|bool|boolean|string|String|var|let|const|auto|System\.out\.|console\.|printf|cout|puts|echo|print)\b/.test(t) && !t.endsWith(";")) {
            // avoid false positives on lines that open/close blocks handled above
            if (!/[{}]$/.test(t)) push(i + 1, Math.max(1, lines[i].length), lines[i].length + 2, "Possible missing ';'.", S.Warning);
          }
        }
      }

      // Keep marker count reasonable.
      return markers.slice(0, 200);
    }

    syncProblemsFromMarkers() {
      const file = this.activeFile();
      const model = file ? this.models.get(file.id) : null;
      if (!file || !model || !this.monaco) {
        if (this.statusBar) this.statusBar.setProblems(0, 0);
        return;
      }
      const markers = this.monaco.editor.getModelMarkers({ resource: model.uri }) || [];
      const S = this.monaco.MarkerSeverity;
      const problems = markers
        .filter((m) => m.severity === S.Error || m.severity === S.Warning)
        .map((m) => ({
          id: (file.id || "") + ":" + m.startLineNumber + ":" + m.startColumn + ":" + (m.message || "").slice(0, 30),
          severity: m.severity === S.Error ? "error" : "warn",
          message: m.message,
          line: m.startLineNumber,
          column: m.startColumn,
          fileId: file.id,
          fileName: file.name,
        }));
      if (this.consoleView) {
        // keep console runtime problems + marker problems separate; show marker problems in Problems view
        this.consoleView.markerProblems = problems;
        if (typeof this.consoleView.renderProblems === "function") this.consoleView.renderProblems();
        if (typeof this.consoleView.updateProblemBadge === "function") this.consoleView.updateProblemBadge();
      }
      const errorCount = problems.filter((p) => p.severity === "error").length;
      if (this.statusBar) this.statusBar.setProblems(problems.length, errorCount);
    }

    wireMarkerListener() {
      if (this._markerListener || !this.monaco) return;
      this._markerListener = this.monaco.editor.onDidChangeMarkers((uris) => {
        const file = this.activeFile();
        if (!file) return;
        const model = this.models.get(file.id);
        if (!model) return;
        const match = (uris || []).some((u) => String(u) === String(model.uri));
        if (match) this.syncProblemsFromMarkers();
      });
    }

    /* ------------------------------------------------------------
       Run & format
       ------------------------------------------------------------ */
    async run() {
      if (NS.runner.isRunning()) return;
      const file = this.activeFile();
      if (!file) {
        NS.dialog.warn("Open a file before running.", "No active file");
        return;
      }
      if (file.type !== "file") return;

      this.syncModels();
      const lang = NS.languages.get(file.language);
      this.consoleView.clear();
      this.consoleView.toggleCollapse(false);
      this.consoleView.setRuntime(NS.runner.runtimeInfo(lang.id));
      this.consoleView.problems = [];
      this.consoleView.renderProblems();
      this.consoleView.updateProblemBadge();
      this.consoleView.setTab(lang.mode === "web" ? "preview" : "output");
      if (lang.mode !== "web" && lang.mode !== "typescript") {
        this.consoleView.clearPreview("Preview is used by HTML, CSS, JavaScript and TypeScript runs.");
      }
      if (lang.mode === "data") {
        this.consoleView.setTab("output");
        this.consoleView.append("error", lang.name + " files are not executable. Select a language with a runtime.");
        this.statusBar.setState("ready", "Not executable");
        NS.dialog.warn(lang.name + " is not an executable language.", "Nothing to run");
        return;
      }
      this.setRunning(true, file);
      this.showOverlay("Starting " + file.name + "…");
      let firstOutput = false;
      const started = Date.now();

      const result = await NS.runner.run({
        language: file.language,
        code: file.content || "",
        project: this.project,
        file,
        stdin: (qs("#stdin-area") || {}).value || "",
        frame: this.consoleView.frame,
        timeout: Math.max(30000, Number(NS.prefs.get("runTimeout") || 12) * 1000),
        onOutput: (type, text) => {
          if (!firstOutput && type !== "system") {
            firstOutput = true;
            this.hideOverlay();
          }
          this.consoleView.append(type, text, { fileName: file.name, fileId: file.id });
        },
        onPreview: (html) => {
          this.consoleView.setPreview(html, "sandbox://" + file.name);
        },
      });

      this.hideOverlay();
      this.setRunning(false, file);
      const duration = result.duration != null ? result.duration : Date.now() - started;
      if (result.status === "success") {
        this.statusBar.setState("ready", "Finished · " + NS.format.duration(duration));
      } else if (result.status === "cancelled") {
        this.statusBar.setState("ready", "Stopped");
      } else {
        this.statusBar.setState("error", "Execution failed");
      }
      this.statusBar.setProblems(this.consoleView.problems.length, this.consoleView.problems.filter((p) => p.severity === "error").length);

      // Persist a real execution record. No fabricated successes.
      const previewText =
        result.output
          .filter((line) => line.type === "stdout" || line.type === "log" || line.type === "success" || line.type === "error")
          .map((line) => line.text)
          .join("\n")
          .slice(0, 240) || "No output";
      await NS.db.addExecution({
        projectId: this.project.id,
        projectName: this.project.name,
        fileId: file.id,
        fileName: file.name,
        language: file.language,
        status: result.status,
        duration,
        output: result.output.map((line) => "[" + line.type + "] " + line.text).join("\n"),
        outputPreview: previewText,
        code: String(file.content || "").slice(0, 12000),
        stdin: (qs("#stdin-area") || {}).value || "",
      });
      this.historyRefresh();
    }

    stop() {
      if (!NS.runner.isRunning()) return;
      NS.runner.stop();
      this.statusBar.setState("running", "Stopping...");
    }

    setRunning(running, file) {
      const runBtn = qs("#run-btn");
      const stopBtn = qs("#stop-btn");
      if (runBtn) {
        runBtn.classList.toggle("is-loading", running);
        runBtn.disabled = running;
        runBtn.setAttribute("aria-busy", running ? "true" : "false");
      }
      if (stopBtn) stopBtn.hidden = !running;
      const runtime = NS.runner.runtimeInfo(file ? file.language : "plaintext");
      this.statusBar.setRuntime(runtime);
      if (running) {
        this.statusBar.setState("running", "Running " + (file ? file.name : "file") + "...");
      }
    }

    showOverlay(message) {
      const overlay = qs("#run-overlay");
      const text = qs("#run-overlay-text");
      if (text) text.textContent = message;
      if (overlay) {
        overlay.classList.add("is-visible");
        if (window.gsap && !prefersReducedMotion()) {
          window.gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.18 });
          window.gsap.fromTo(qs(".run-overlay-card", overlay), { y: 8, scale: 0.98, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.28, ease: "power3.out" });
        }
      }
    }

    hideOverlay() {
      const overlay = qs("#run-overlay");
      if (!overlay) return;
      if (window.gsap && !prefersReducedMotion()) {
        window.gsap.to(overlay, { opacity: 0, duration: 0.16, onComplete: () => overlay.classList.remove("is-visible") });
      } else {
        overlay.classList.remove("is-visible");
      }
      overlay.classList.remove("is-visible");
    }

    async formatDocument() {
      const file = this.activeFile();
      if (!file || !this.editor) {
        NS.dialog.warn("Open a text file before formatting.");
        return;
      }
      const parserMap = {
        javascript: "babel",
        typescript: "typescript",
        json: "json",
        css: "css",
        html: "html",
        markdown: "markdown",
      };
      const parser = parserMap[file.language];
      const button = qs("#format-btn");
      if (button) button.classList.add("is-loading");
      try {
        if (!parser) {
          NS.dialog.info("Prettier formatting is available for HTML, CSS, JavaScript, TypeScript, JSON and Markdown here. " + NS.languages.get(file.language).name + " has no formatter wired up.", "Formatter unavailable");
          return;
        }
        const formatted = await this.prettierFormat(file.content, parser, Number(NS.prefs.get("tabSize")) || 2);
        if (formatted === file.content) {
          NS.dialog.info("The file is already formatted.", "No changes");
          return;
        }
        const model = this.editor.getModel();
        const range = model.getFullModelRange();
        this.editor.pushUndoStop();
        this.editor.executeEdits("devnex-format", [{ range, text: formatted, forceMoveMarkers: true }]);
        this.editor.pushUndoStop();
        this.statusBar.setState("ready", "Formatted with Prettier");
      } catch (err) {
        console.warn("[DEVNEX] prettier failed", err);
        try {
          const action = this.editor.getAction("editor.action.formatDocument");
          if (action) {
            await action.run();
            NS.dialog.info("Formatted with the Monaco provider.", "Formatted");
          } else {
            throw err;
          }
        } catch (inner) {
          NS.dialog.error("Formatting failed: " + (err.message || err), "Formatter error");
        }
      } finally {
        if (button) button.classList.remove("is-loading");
      }
    }

    async prettierFormat(code, parser, tabWidth) {
      if (!this.prettier) {
        const standalone = await import(PRETTIER_BASE + "standalone.mjs");
        this.prettier = standalone.default || standalone;
      }
      const pluginNeeds = {
        babel: ["babel", "estree"],
        typescript: ["babel", "estree"],
        json: ["babel", "estree"],
        css: ["postcss"],
        html: ["html"],
        markdown: ["markdown"],
      };
      const names = pluginNeeds[parser] || [];
      const plugins = [];
      for (const name of names) {
        if (!this.prettierPlugins[name]) {
          const mod = await import(PRETTIER_BASE + "plugins/" + name + ".mjs");
          this.prettierPlugins[name] = mod.default || mod;
        }
        plugins.push(this.prettierPlugins[name]);
      }
      return this.prettier.format(code, {
        parser,
        plugins,
        tabWidth,
        useTabs: false,
        printWidth: 100,
        semi: true,
        singleQuote: false,
      });
    }

    /* ------------------------------------------------------------
       Panels & dialogs
       ------------------------------------------------------------ */
    openProblems() {
      this.consoleView.setTab("problems");
    }

    handleProblemClick(problem) {
      if (!problem) return;
      let file = problem.fileId ? NS.tree.find(this.project, problem.fileId) : null;
      if (!file && problem.fileName) {
        file = NS.tree.files(this.project).find((item) => item.name === problem.fileName);
      }
      if (file) {
        this.openFile(file.id, problem.line || null);
      } else {
        this.consoleView.setTab("problems");
        this.consoleView.toggleCollapse(false);
      }
    }

    async showExecution(run) {
      if (!run) return;
      const lang = NS.languages.get(run.language);
      const body = el("div", { class: "stack", style: "gap:14px;" }, [
        el("div", { class: "cluster", style: "gap:8px;" }, [
          el("span", { class: "badge " + (run.status === "success" ? "badge-support" : "badge-danger"), text: run.status }),
          el("span", { class: "badge", text: lang.name }),
          el("span", { class: "badge", text: NS.format.duration(run.duration) }),
          el("span", { class: "muted text-xs", text: NS.format.dateTime(run.timestamp) }),
        ]),
        el("div", { class: "field" }, [
          el("span", { class: "field-label", text: "File" }),
          el("div", { class: "mono text-xs muted", text: (run.projectName || "project") + " / " + (run.fileName || "unknown") }),
        ]),
        el("div", { class: "field" }, [
          el("span", { class: "field-label", text: "Code" }),
          el("pre", {
            class: "mono text-xs",
            style: "max-height:180px;overflow:auto;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;padding:10px;white-space:pre-wrap;",
            text: String(run.code || "").slice(0, 4000) || "(code not stored)",
          }),
        ]),
        el("div", { class: "field" }, [
          el("span", { class: "field-label", text: "Output" }),
          el("pre", {
            class: "mono text-xs",
            style: "max-height:220px;overflow:auto;background:var(--code-bg);border:1px solid var(--line);border-radius:8px;padding:10px;white-space:pre-wrap;",
            text: String(run.output || "No output").slice(0, 6000),
          }),
        ]),
      ]);
      const handle = NS.dialog.open({
        title: "Execution record",
        description: "Stored locally in IndexedDB. Code is truncated for history.",
        icon: "history",
        wide: true,
        body,
      });
      const copy = el("button", { class: "btn", text: "Copy output" });
      const close = el("button", { class: "btn btn-primary", text: "Close" });
      copy.addEventListener("click", () => {
        NS.dom.copy(run.output || "").then(() => NS.dialog.success("Output copied."));
      });
      close.addEventListener("click", () => handle.close());
      handle.footer.append(copy, close);
      NS.icons.refresh();
    }

    openEditorQuickSettings() {
      const body = el("div", { class: "stack", style: "gap:0;" });
      const row = (label, hint, control) =>
        el("div", { class: "setting-row", style: "padding:13px 0;" }, [
          el("div", { class: "setting-row-main" }, [
            el("strong", { text: label }),
            hint ? el("p", { text: hint }) : null,
          ]),
          el("div", { class: "setting-control" }, [control]),
        ]);

      const sizeValue = el("span", { class: "mono text-xs", text: String(NS.prefs.get("fontSize")) + "px", style: "min-width:44px;text-align:right;" });
      const size = el("input", { type: "range", class: "range", min: "11", max: "22", step: "0.5", value: String(NS.prefs.get("fontSize")) });
      size.addEventListener("input", () => {
        NS.prefs.set("fontSize", Number(size.value));
        sizeValue.textContent = size.value + "px";
      });

      const tab = el("select", { class: "select" });
      [2, 4, 8].forEach((value) => {
        const option = el("option", { value: String(value), text: value + " spaces" });
        if (Number(NS.prefs.get("tabSize")) === value) option.selected = true;
        tab.appendChild(option);
      });
      tab.addEventListener("change", () => NS.prefs.set("tabSize", Number(tab.value)));

      const makeSwitch = (key) => {
        const input = el("input", { type: "checkbox" });
        input.checked = Boolean(NS.prefs.get(key));
        input.addEventListener("change", () => NS.prefs.set(key, input.checked));
        return el("label", { class: "switch" }, [input, el("span", { class: "switch-track" })]);
      };

      body.append(
        row("Font size", "Applies instantly to the editor.", el("div", { class: "cluster", style: "gap:8px;" }, [size, sizeValue])),
        row("Tab size", "Indentation width for new files.", tab),
        row("Word wrap", "Wrap long lines instead of scrolling.", makeSwitch("wordWrap")),
        row("Minimap", "Code overview on the right edge.", makeSwitch("minimap")),
        row("Autosave", "Persist edits to IndexedDB automatically.", makeSwitch("autosave"))
      );

      const handle = NS.dialog.open({
        title: "Editor settings",
        description: "These preferences are stored in localStorage and apply immediately.",
        icon: "sliders-horizontal",
        body,
      });
      const full = el("button", { class: "btn", text: "All settings" });
      const done = el("button", { class: "btn btn-primary", text: "Done" });
      full.addEventListener("click", () => {
        handle.close();
        window.location.href = NS.dom.basePath() + "pages/settings.html#editor";
      });
      done.addEventListener("click", () => handle.close());
      handle.footer.append(full, done);
      NS.icons.refresh();
    }

    toggleZen() {
      if (this.zen) {
        this.exitZen();
        return;
      }
      this.zen = true;
      qs("#ide-app").classList.add("is-zen");
      const exit = qs("#status-zen-exit");
      if (exit) exit.hidden = false;
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      if (this.editor) setTimeout(() => this.editor.layout(), 120);
    }

    exitZen() {
      this.zen = false;
      qs("#ide-app").classList.remove("is-zen");
      const exit = qs("#status-zen-exit");
      if (exit) exit.hidden = true;
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      if (this.editor) setTimeout(() => this.editor.layout(), 120);
    }

    showMonacoFallback(message) {
      const fallback = qs("#editor-fallback");
      const detail = qs("#editor-fallback-message");
      if (detail) detail.textContent = message;
      if (fallback) fallback.classList.add("is-visible");
      qs("#editor-loading").style.display = "none";
      NS.dialog.error("Monaco Editor could not load. " + message, "Editor offline");
    }

    /* ------------------------------------------------------------
       Stdin & storage
       ------------------------------------------------------------ */
    persistStdin(value) {
      if (!this.project) return;
      NS.prefs.set("stdin:" + this.project.id, value);
    }

    prefsStdinRestore() {
      if (!this.project) return;
      const value = NS.prefs.get("stdin:" + this.project.id, "");
      this.consoleView.setStdin(value);
    }

    async updateStorageUi() {
      try {
        const stats = await NS.db.stats();
        const size = qs("#status-storage");
        if (size) size.textContent = NS.format.bytes(stats.bytes);
      } catch (err) {
        /* ignore */
      }
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    const ide = new Ide();
    NS.ide = ide;
    ide.init();
  });
})();
