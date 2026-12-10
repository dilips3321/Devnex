/* DEVNEX — Search across project files */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { el, qs, debounce } = NS.dom;

  class ProjectSearch {
    constructor(handlers) {
      this.handlers = handlers || {};
      this.input = qs("#project-search");
      this.results = qs("#search-results");
      this.meta = qs("#search-meta");
      this.clearBtn = qs("#search-clear");
      this.maxHits = 120;

      if (this.input) {
        const run = debounce(() => this.run(), 180);
        this.input.addEventListener("input", run);
        this.input.addEventListener("keydown", (event) => {
          if (event.key === "Enter") this.run();
          if (event.key === "Escape") {
            this.input.value = "";
            this.run();
          }
        });
      }
      if (this.clearBtn) {
        this.clearBtn.addEventListener("click", () => {
          if (this.input) this.input.value = "";
          this.run();
          if (this.input) this.input.focus();
        });
      }
      this.run();
    }

    focus() {
      if (this.input) {
        this.input.focus();
        this.input.select();
      }
    }

    highlight(text, query) {
      const fragment = document.createDocumentFragment();
      if (!query) {
        fragment.appendChild(document.createTextNode(text));
        return fragment;
      }
      const lower = text.toLowerCase();
      const needle = query.toLowerCase();
      let index = 0;
      let found = lower.indexOf(needle, index);
      while (found > -1) {
        if (found > index) fragment.appendChild(document.createTextNode(text.slice(index, found)));
        const mark = el("mark", { text: text.slice(found, found + query.length) });
        fragment.appendChild(mark);
        index = found + query.length;
        found = lower.indexOf(needle, index);
      }
      fragment.appendChild(document.createTextNode(text.slice(index)));
      return fragment;
    }

    run() {
      if (!this.results) return;
      const project = this.handlers.getProject ? this.handlers.getProject() : null;
      const query = this.input ? this.input.value.trim() : "";
      this.results.replaceChildren();

      if (!project) {
        if (this.meta) this.meta.textContent = "No project open";
        return;
      }

      if (query.length < 2) {
        if (this.meta) this.meta.textContent = "Type at least 2 characters";
        this.results.appendChild(
          el("div", { class: "history-empty", text: "Search file contents across the open project." })
        );
        return;
      }

      const files = NS.tree.files(project);
      let total = 0;
      let fileMatches = 0;
      const needle = query.toLowerCase();
      const started = performance.now();

      for (const file of files) {
        if (file.language === "plaintext" && !file.content) continue;
        const lines = String(file.content || "").split("\n");
        const hits = [];
        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i];
          const at = line.toLowerCase().indexOf(needle);
          if (at === -1) continue;
          hits.push({ lineNumber: i + 1, text: line.length > 220 ? line.slice(0, 220) : line });
          total += 1;
          if (total >= this.maxHits) break;
        }
        if (!hits.length) continue;
        fileMatches += 1;

        const group = el("div", { class: "search-file" }, [
          el("div", { class: "search-file-name" }, [
            el("i", { "data-lucide": "file-code" }),
            document.createTextNode(file.name),
            el("span", { style: "margin-left:auto;font-family:var(--font-mono);font-weight:400;", text: hits.length + "" }),
          ]),
        ]);

        hits.forEach((hit) => {
          const button = el("button", { class: "search-hit", type: "button", title: file.name + ":" + hit.lineNumber }, [
            el("span", { class: "line-no", text: String(hit.lineNumber) }),
            el("span", { class: "hit-text" }, [this.highlight(hit.text.trim(), query)]),
          ]);
          button.addEventListener("click", () => {
            if (this.handlers.onOpen) this.handlers.onOpen(file.id, hit.lineNumber);
          });
          group.appendChild(button);
        });
        this.results.appendChild(group);
        if (total >= this.maxHits) break;
      }

      const elapsed = Math.round(performance.now() - started);
      if (this.meta) {
        this.meta.textContent = total
          ? total + (total >= this.maxHits ? "+" : "") + " results in " + fileMatches + " files · " + elapsed + "ms"
          : "No matches for “" + query + "”";
      }
      if (!total) {
        this.results.appendChild(el("div", { class: "history-empty", text: "No matches found. Search is case-insensitive." }));
      }
      NS.icons.refresh();
    }
  }

  NS.components = NS.components || {};
  NS.components.ProjectSearch = ProjectSearch;
})();
