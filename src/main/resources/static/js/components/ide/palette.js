/* DEVNEX — Quick open palette (Ctrl/Cmd+P) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el } = NS.dom;

  class QuickOpen {
    constructor(handlers) {
      this.handlers = handlers || {};
      this.overlay = qs("#palette-overlay");
      this.input = qs("#palette-input");
      this.list = qs("#palette-list");
      this.empty = qs("#palette-empty");
      this.items = [];
      this.filtered = [];
      this.index = 0;
      this.open = false;

      if (this.input) {
        this.input.addEventListener("input", () => this.filter(this.input.value));
        this.input.addEventListener("keydown", (event) => this.onKey(event));
      }
      if (this.overlay) {
        this.overlay.addEventListener("mousedown", (event) => {
          if (event.target === this.overlay) this.close();
        });
      }
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && this.open) this.close();
      });
    }

    build() {
      const project = this.handlers.getProject ? this.handlers.getProject() : null;
      this.items = project
        ? NS.tree.files(project).map((file) => ({
            file,
            path: NS.tree.pathOf(project, file),
            language: NS.languages.get(file.language),
          }))
        : [];
    }

    show() {
      if (!this.overlay) return;
      this.build();
      this.open = true;
      this.input.oninput = null;
      this.input.onkeydown = null;
      this.input.placeholder = "Search files by name or path…";
      this.overlay.classList.add("is-open");
      this.input.value = "";
      this.filter("");
      NS.icons.refresh();
      setTimeout(() => this.input.focus(), 20);
      if (window.gsap && NS.anim.gsapReady()) {
        window.gsap.fromTo(this.overlay, { opacity: 0 }, { opacity: 1, duration: 0.18, ease: "power1.out" });
        window.gsap.fromTo(qs(".palette", this.overlay), { y: -14, opacity: 0, scale: 0.985 }, { y: 0, opacity: 1, scale: 1, duration: 0.32, ease: "power3.out" });
      }
    }

    close() {
      if (!this.overlay) return;
      this.open = false;
      this.overlay.classList.remove("is-open");
    }

    toggle() {
      if (this.open) this.close();
      else this.show();
    }

    filter(query) {
      const q = String(query || "").toLowerCase().trim();
      this.filtered = this.items.filter((item) => {
        if (!q) return true;
        return item.path.toLowerCase().includes(q) || item.language.name.toLowerCase().includes(q);
      });
      this.filtered = this.filtered.slice(0, 80);
      this.index = 0;
      this.render();
    }

    render() {
      if (!this.list) return;
      this.list.replaceChildren();
      if (!this.filtered.length) {
        if (this.empty) this.empty.hidden = false;
        return;
      }
      if (this.empty) this.empty.hidden = true;
      this.filtered.forEach((item, index) => {
        const button = el("button", {
          class: "palette-item" + (index === this.index ? " is-selected" : ""),
          type: "button",
          dataset: { index: String(index) },
        }, [
          el("span", { class: "pi-icon", style: "color:" + item.language.color, html: (NS.languages.iconSvg ? NS.languages.iconSvg(item.language.id) : NS.dom.escapeHTML(item.language.short || "")), title: item.language.name }),
          el("span", { text: item.file.name }),
          el("span", { class: "pi-path", text: item.path }),
        ]);
        button.addEventListener("click", () => this.pick(item));
        this.list.appendChild(button);
      });
      NS.icons.refresh();
    }

    onKey(event) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        this.index = Math.min(this.filtered.length - 1, this.index + 1);
        this.scrollSelected();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        this.index = Math.max(0, this.index - 1);
        this.scrollSelected();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (this.filtered[this.index]) this.pick(this.filtered[this.index]);
      }
      this.render();
    }

    scrollSelected() {
      const node = qs('.palette-item[data-index="' + this.index + '"]', this.list);
      if (node) node.scrollIntoView({ block: "nearest" });
    }

    pick(item) {
      this.close();
      if (this.handlers.onPick) this.handlers.onPick(item.file.id);
    }

    // Command palette (Ctrl/Cmd+Shift+P)
    showCommands() {
      if (!this.overlay) return;
      this.build();
      const commands = [
        { label: "Run active file", key: "Ctrl+Enter", run: () => this.handlers.onRun && this.handlers.onRun() },
        { label: "Save project", key: "Ctrl+S", run: () => this.handlers.onSave && this.handlers.onSave() },
        { label: "Format document", key: "Alt+Shift+F", run: () => this.handlers.onFormat && this.handlers.onFormat() },
        { label: "Search project", key: "Ctrl+Shift+F", run: () => this.handlers.onSearch && this.handlers.onSearch() },
        { label: "Toggle explorer", key: "Ctrl+B", run: () => this.handlers.onToggleExplorer && this.handlers.onToggleExplorer() },
        { label: "Toggle output panel", key: "Ctrl+`", run: () => this.handlers.onToggleConsole && this.handlers.onToggleConsole() },
        { label: "New file", key: "", run: () => this.handlers.onNewFile && this.handlers.onNewFile() },
        { label: "Open settings", key: "", run: () => this.handlers.onSettings && this.handlers.onSettings() },
      ];
      this.open = true;
      this.overlay.classList.add("is-open");
      this.input.value = "";
      this.input.placeholder = "Run a command…";
      const render = (query) => {
        const q = String(query || "").toLowerCase();
        const filtered = commands.filter((cmd) => cmd.label.toLowerCase().includes(q));
        this.list.replaceChildren();
        filtered.forEach((command, index) => {
          const button = el("button", { class: "palette-item" + (index === 0 ? " is-selected" : ""), type: "button" }, [
            el("span", { class: "pi-icon", text: "›" }),
            el("span", { text: command.label }),
            command.key ? el("span", { class: "pi-path", text: command.key }) : null,
          ]);
          button.addEventListener("click", () => {
            this.close();
            command.run();
          });
          this.list.appendChild(button);
        });
        this.commandFiltered = filtered;
      };
      const inputHandler = () => render(this.input.value);
      this.input.oninput = inputHandler;
      this.input.onkeydown = (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          const first = (this.commandFiltered || [])[0];
          if (first) {
            this.close();
            first.run();
          }
        }
      };
      render("");
      NS.icons.refresh();
      setTimeout(() => this.input.focus(), 20);
    }
  }

  NS.components = NS.components || {};
  NS.components.QuickOpen = QuickOpen;
})();
