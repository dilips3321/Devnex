/* DEVNEX — Output console, stdin, problems, preview & history */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el } = NS.dom;

  const PREFIX = {
    log: "LOG",
    info: "INFO",
    warn: "WARN",
    error: "ERR",
    system: "SYS",
    success: "OK",
    stdout: "OUT",
    stderr: "ERR",
    result: "VAL",
    input: "IN",
  };

  class ConsoleView {
    constructor(root, handlers) {
      this.root = root;
      this.handlers = handlers || {};
      this.outputEl = qs("#console-output", root);
      this.panels = qsa("[data-panel]", root);
      this.tabs = qsa("[data-console-tab]", root);
      this.output = [];
      this.problems = [];
      this.markerProblems = [];
      this.raw = "";
      this.currentTab = "output";
      this.lastPreview = "";
      this.frame = qs("#preview-frame", root);
      this.previewPlaceholder = qs("#preview-placeholder", root);
      this.previewLabel = qs("#preview-label", root);
      this.problemsList = qs("#problems-list", root);
      this.problemsCount = qs("#problems-count");
      this.historyList = qs("#history-panel-list", root);
      this.collapsed = false;

      this.bind();
      this.loadHistory();
    }

    bind() {
      this.tabs.forEach((tab) => {
        tab.addEventListener("click", () => {
          this.setTab(tab.dataset.consoleTab);
        });
      });

      qsa("[data-console-clear]", this.root).forEach((button) => {
        button.addEventListener("click", () => this.clear());
      });

      const copyBtn = qs("[data-console-copy]", this.root);
      if (copyBtn) {
        copyBtn.addEventListener("click", () => {
          NS.dom
            .copy(this.raw || "")
            .then(() => NS.dialog.success("Console output copied."))
            .catch(() => NS.dialog.error("Could not copy output."));
        });
      }

      const collapseBtn = qs("[data-console-collapse]", this.root);
      if (collapseBtn) {
        collapseBtn.addEventListener("click", () => this.toggleCollapse());
      }

      const reloadBtn = qs("[data-preview-reload]", this.root);
      if (reloadBtn) {
        reloadBtn.addEventListener("click", () => {
          if (!this.lastPreview) return;
          this.frame.srcdoc = this.lastPreview;
          NS.dialog.info("Preview reloaded.");
        });
      }

      const historyRefresh = qs("[data-history-refresh]", this.root);
      if (historyRefresh) {
        historyRefresh.addEventListener("click", () => this.loadHistory());
      }

      const stdin = qs("#stdin-area", this.root);
      if (stdin) {
        stdin.addEventListener("input", () => {
          if (this.handlers.onStdinChange) this.handlers.onStdinChange(stdin.value);
        });
      }

      const frame = this.frame;
      if (frame) {
        frame.addEventListener("load", () => {
          // The preview itself is sandboxed; messages are handled by the executor.
          const placeholder = this.previewPlaceholder;
          if (placeholder && frame.srcdoc && frame.srcdoc !== "about:blank") placeholder.style.display = "none";
        });
      }
    }

    setTab(name) {
      if (!name) return;
      this.currentTab = name;
      this.tabs.forEach((tab) => {
        const active = tab.dataset.consoleTab === name;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
      });
      this.panels.forEach((panel) => {
        panel.classList.toggle("is-active", panel.dataset.panel === name);
      });
      if (this.collapsed) this.toggleCollapse(false);
      if (name === "history") this.loadHistory();
      if (name === "problems") this.renderProblems();
      if (name === "output") {
        this.scrollToBottom(true);
      }
    }

    toggleCollapse(force) {
      this.collapsed = typeof force === "boolean" ? force : !this.collapsed;
      this.root.classList.toggle("is-collapsed", this.collapsed);
      const collapseBtn = qs("[data-console-collapse]", this.root);
      if (collapseBtn) {
        const icon = collapseBtn.querySelector("[data-lucide]");
        if (icon) icon.setAttribute("data-lucide", this.collapsed ? "chevron-up" : "chevron-down");
        collapseBtn.setAttribute("aria-label", this.collapsed ? "Expand output panel" : "Collapse output panel");
      }
      NS.icons.refresh();
      if (this.handlers.onResize) this.handlers.onResize();
    }

    isCollapsed() {
      return this.collapsed;
    }

    clear(options) {
      this.outputEl.replaceChildren();
      this.output = [];
      this.raw = "";
      if (!options || !options.keepProblems) {
        this.problems = [];
        this.renderProblems();
        this.updateProblemBadge();
      }
      this.renderEmpty();
    }

    renderEmpty() {
      if (this.outputEl.children.length) return;
      this.outputEl.appendChild(
        el("div", { class: "console-empty" }, [
          el("i", { "data-lucide": "terminal-square" }),
          el("strong", { text: "No output yet" }),
          el("span", { text: "Press Run (Ctrl+Enter) to execute the active file." }),
        ])
      );
      NS.icons.refresh();
    }

    atBottom() {
      const node = this.outputEl;
      return node.scrollHeight - node.scrollTop - node.clientHeight < 48;
    }

    scrollToBottom(force) {
      if (force || this.atBottom()) this.outputEl.scrollTop = this.outputEl.scrollHeight;
    }

    append(type, text, meta) {
      if (type === "table" && text && typeof text === "object") {
        const stick = this.atBottom();
        const empty = this.outputEl.querySelector(".console-empty");
        if (empty) empty.remove();
        this.appendTable(text);
        this.output.push({ type: "table", text: "[" + (text.columns || []).length + " columns]" });
        this.raw += (this.raw ? "\n" : "") + (text.columns || []).join("\t");
        if (stick) this.scrollToBottom(true);
        return;
      }
      const value = text == null ? "" : String(text);
      if (!value && type === "system") return;
      const stick = this.atBottom();
      const empty = this.outputEl.querySelector(".console-empty");
      if (empty) empty.remove();

      const lines = value.split(/\r?\n/);
      if (lines.length && lines[lines.length - 1] === "") lines.pop();
      if (!lines.length) lines.push("");

      lines.forEach((line) => {
        const node = el("div", { class: "out-line out-" + type }, [
          el("span", { class: "out-prefix", text: PREFIX[type] || "LOG" }),
          el("span", { class: "out-text", text: line || " " }),
        ]);
        this.outputEl.appendChild(node);
        this.output.push({ type, text: line });
      });

      this.raw += (this.raw ? "\n" : "") + value;

      if (type === "error") {
        this.addProblemFromText(value, meta);
      }

      while (this.outputEl.children.length > 2500) {
        this.outputEl.firstElementChild.remove();
        this.output.shift();
      }

      if (stick) this.scrollToBottom(true);
      this.updateProblemBadge();
      if (!this.handlers.suppressIcons) NS.icons.refresh();
    }

    addProblemFromText(text, meta) {
      const file = (meta && meta.fileName) || null;
      let line = meta && meta.line ? meta.line : null;
      if (!line) {
        const patterns = [
          /line (\d+)/i,
          /:(\d+):\d+/,
          /\((\d+),\s*\d+\)/,
          /at .*?:(\d+)\)/,
        ];
        for (const pattern of patterns) {
          const match = String(text).match(pattern);
          if (match) {
            line = Number(match[1]);
            break;
          }
        }
      }
      const firstLine = String(text).split("\n")[0].replace(/\s+/g, " ").trim();
      if (!firstLine) return;
      const severity = /warning/i.test(firstLine) ? "warn" : "error";
      this.addProblem({
        severity,
        message: firstLine,
        detail: String(text).split("\n").slice(1, 4).join("\n"),
        fileName: file,
        line,
        fileId: meta && meta.fileId,
      });
    }

    addProblem(problem) {
      const exists = this.problems.some(
        (item) => item.message === problem.message && item.fileName === problem.fileName && item.line === problem.line
      );
      if (exists) return;
      this.problems.push(problem);
      this.renderProblems();
      this.updateProblemBadge();
    }

    allProblems() {
      const runtime = Array.isArray(this.problems) ? this.problems : [];
      const markers = Array.isArray(this.markerProblems) ? this.markerProblems : [];
      // Runtime problems first, then editor diagnostics.
      return runtime.concat(markers);
    }

    updateProblemBadge() {
      if (!this.problemsCount) return;
      const all = this.allProblems();
      const errors = all.filter((problem) => problem.severity === "error").length;
      this.problemsCount.textContent = String(all.length);
      this.problemsCount.classList.toggle("is-error", errors > 0);
      if (this.handlers.onProblems) this.handlers.onProblems(all);
    }

    renderProblems() {
      if (!this.problemsList) return;
      const all = this.allProblems();
      this.problemsList.replaceChildren();
      if (!all.length) {
        this.problemsList.appendChild(
          el("div", { class: "console-empty" }, [
            el("i", { "data-lucide": "check-circle-2" }),
            el("strong", { text: "No problems reported" }),
            el("span", { text: "Editor errors and runtime diagnostics appear here." }),
          ])
        );
        NS.icons.refresh();
        return;
      }
      all.forEach((problem) => {
        const button = el("button", { class: "problem-row " + (problem.severity || "error"), type: "button" }, [
          el("i", { "data-lucide": problem.severity === "warn" ? "alert-triangle" : problem.severity === "info" ? "info" : "alert-circle" }),
          el("span", { class: "problem-msg" }, [
            el("strong", { text: problem.message }),
            problem.detail ? el("span", { text: problem.detail }) : null,
          ]),
          el("span", { class: "problem-loc", text: (problem.fileName || "runtime") + (problem.line ? ":" + problem.line : "") }),
        ]);
        button.addEventListener("click", () => {
          if (this.handlers.onProblemClick) this.handlers.onProblemClick(problem);
        });
        this.problemsList.appendChild(button);
      });
      NS.icons.refresh();
    }

    setPreview(html, label) {
      if (!this.frame) return;
      this.lastPreview = html || "";
      this.frame.srcdoc = html || "about:blank";
      if (this.previewPlaceholder) this.previewPlaceholder.style.display = "none";
      if (this.previewLabel) this.previewLabel.textContent = label || "sandbox://preview";
    }

    clearPreview(message) {
      this.lastPreview = "";
      if (this.frame) this.frame.srcdoc = "about:blank";
      if (this.previewPlaceholder) {
        this.previewPlaceholder.style.display = "flex";
        const note = qs("#preview-placeholder-note", this.previewPlaceholder);
        if (note && message) note.textContent = message;
      }
      if (this.previewLabel) this.previewLabel.textContent = "sandbox://preview";
    }

    setPreviewMessage(message) {
      if (this.previewPlaceholder) {
        this.previewPlaceholder.style.display = "flex";
        const note = qs("#preview-placeholder-note", this.previewPlaceholder);
        if (note && message) note.textContent = message;
      }
    }

    setRuntime(info) {
      const chip = qs("#runtime-chip", this.root);
      if (!chip) return;
      const icon = info.kind === "remote" ? "cloud" : info.kind === "native" ? "cpu" : "circle-slash";
      chip.innerHTML = "";
      chip.append(el("i", { "data-lucide": icon }), document.createTextNode(info.engine || info.label || "Runtime"));
      NS.icons.refresh();
    }

    setStdin(value) {
      const area = qs("#stdin-area", this.root);
      if (area) area.value = value || "";
    }

    async loadHistory() {
      if (!this.historyList) return;
      try {
        const runs = await NS.db.listExecutions(40);
        this.historyList.replaceChildren();
        if (!runs.length) {
          this.historyList.appendChild(
            el("div", { class: "console-empty" }, [
              el("i", { "data-lucide": "history" }),
              el("strong", { text: "No executions recorded" }),
              el("span", { text: "Runs and their status are saved locally." }),
            ])
          );
          NS.icons.refresh();
          return;
        }
        runs.forEach((run) => {
          const row = el("button", { class: "history-panel-row", type: "button" }, [
            el("span", { class: "status-dot " + (run.status === "success" ? "ok" : run.status === "cancelled" ? "warn" : "fail"), text: run.status === "success" ? "OK" : run.status === "cancelled" ? "STOP" : "ERR" }),
            el("span", { class: "hp-lang", text: NS.languages.get(run.language).name }),
            el("span", { class: "hp-time", text: NS.format.dateTime(run.timestamp) }),
            el("span", { class: "hp-preview", text: (run.outputPreview || run.output || "No output").split("\n")[0] }),
            el("span", { class: "badge", text: NS.format.duration(run.duration) }),
          ]);
          row.addEventListener("click", () => {
            if (this.handlers.onHistorySelect) this.handlers.onHistorySelect(run);
          });
          this.historyList.appendChild(row);
        });
        NS.icons.refresh();
      } catch (err) {
        this.historyList.replaceChildren(el("div", { class: "history-empty", text: "History is unavailable." }));
      }
    }

    appendTable(table) {
      const stick = this.atBottom();
      const wrapper = el("div", { class: "result-table-wrap" });
      const tableEl = el("table", { class: "result-table" });
      const head = el("thead");
      const headRow = el("tr");
      (table.columns || []).forEach((column) => headRow.appendChild(el("th", { text: column })));
      head.appendChild(headRow);
      const body = el("tbody");
      (table.values || []).forEach((row) => {
        const tr = el("tr");
        row.forEach((cell) => {
          tr.appendChild(el("td", { text: cell, class: cell === "NULL" ? "null" : "" }));
        });
        body.appendChild(tr);
      });
      tableEl.append(head, body);
      wrapper.appendChild(tableEl);
      this.outputEl.appendChild(wrapper);
      while (this.outputEl.children.length > 60) this.outputEl.firstElementChild.remove();
      if (stick) this.scrollToBottom(true);
    }

    setOutputVisible(visible) {
      if (!visible) return;
    }
  }

  NS.components = NS.components || {};
  NS.components.ConsoleView = ConsoleView;
})();
