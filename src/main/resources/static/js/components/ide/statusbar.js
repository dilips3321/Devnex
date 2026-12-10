/* DEVNEX — Status bar */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs } = NS.dom;

  class StatusBar {
    constructor(root) {
      this.root = root;
      this.nodes = {
        language: qs("#status-language", root),
        cursor: qs("#status-cursor", root),
        indent: qs("#status-indent", root),
        encoding: qs("#status-encoding", root),
        runtime: qs("#status-runtime", root),
        runtimeDot: qs("#status-runtime-dot", root),
        runtimeLabel: qs("#status-runtime-label", root),
        status: qs("#status-message", root),
        problems: qs("#status-problems", root),
      };
    }

    setLanguage(language) {
      if (!this.nodes.language) return;
      const lang = NS.languages.get(language);
      this.nodes.language.textContent = lang.name;
      this.nodes.language.title = lang.engine;
    }

    setCursor(line, column) {
      if (this.nodes.cursor) this.nodes.cursor.textContent = "Ln " + line + ", Col " + column;
    }

    setIndent(tabSize, spaces) {
      if (!this.nodes.indent) return;
      this.nodes.indent.textContent = spaces ? "Spaces: " + tabSize : "Tab Size: " + tabSize;
    }

    setRuntime(info) {
      if (this.nodes.runtimeLabel) this.nodes.runtimeLabel.textContent = info.label;
      if (this.nodes.runtime) this.nodes.runtime.title = info.engine;
      if (this.nodes.runtimeDot) {
        this.nodes.runtimeDot.classList.toggle("is-error", info.kind === "none");
        this.nodes.runtimeDot.classList.toggle("is-running", info.kind === "remote");
      }
    }

    setState(state, label) {
      if (this.nodes.status) this.nodes.status.textContent = label;
      if (this.nodes.runtimeDot) {
        this.nodes.runtimeDot.classList.toggle("is-running", state === "running");
        this.nodes.runtimeDot.classList.toggle("is-error", state === "error");
      }
    }

    setProblems(count, errors) {
      if (!this.nodes.problems) return;
      this.nodes.problems.textContent = count ? count + (count === 1 ? " problem" : " problems") : "No problems";
      this.nodes.problems.title = errors ? errors + " error(s)" : "No errors";
    }
  }

  NS.components = NS.components || {};
  NS.components.StatusBar = StatusBar;
})();
