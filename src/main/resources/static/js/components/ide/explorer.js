/* DEVNEX — File explorer tree */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { el, escapeHTML, qs } = NS.dom;

  class FileExplorer {
    constructor(container, handlers) {
      this.container = container;
      this.handlers = handlers || {};
      this.expanded = new Set();
      this.selectedId = null;
      this.project = null;
      this.activeId = null;
      this.menu = null;

      this.bindStatic();
    }

    bindStatic() {
      this.container.addEventListener("contextmenu", (event) => {
        if (!event.target.closest(".tree-row")) {
          event.preventDefault();
          this.openMenu(event.clientX, event.clientY, null);
        }
      });

      this.container.addEventListener("dragover", (event) => {
        if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        this.container.classList.add("is-over");
      });
      this.container.addEventListener("dragleave", (event) => {
        if (event.target === this.container) this.container.classList.remove("is-over");
      });
      this.container.addEventListener("drop", (event) => {
        if (!event.dataTransfer || !event.dataTransfer.files || !event.dataTransfer.files.length) return;
        event.preventDefault();
        this.container.classList.remove("is-over");
        if (this.handlers.onImportFiles) this.handlers.onImportFiles(event.dataTransfer.files);
      });

      document.addEventListener("click", (event) => {
        if (this.menu && !event.target.closest(".explorer-menu")) this.closeMenu();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") this.closeMenu();
      });
      window.addEventListener("resize", () => this.closeMenu());
    }

    bindHeader() {
      const actions = {
        "[data-explorer-new-file]": () => this.handlers.onCreateFile && this.handlers.onCreateFile(this.folderTarget()),
        "[data-explorer-new-folder]": () => this.handlers.onCreateFolder && this.handlers.onCreateFolder(this.folderTarget()),
        "[data-explorer-collapse]": () => this.collapseAll(),
        "[data-explorer-refresh]": () => this.handlers.onRefresh && this.handlers.onRefresh(),
        "[data-explorer-import]": () => this.handlers.onPickFiles && this.handlers.onPickFiles(),
      };
      Object.keys(actions).forEach((selector) => {
        const node = qs(selector);
        if (node) node.addEventListener("click", actions[selector]);
      });
    }

    folderTarget() {
      if (!this.project) return null;
      const node = this.selectedId ? NS.tree.find(this.project, this.selectedId) : null;
      if (!node) return null;
      if (node.type === "folder") return node.id;
      return node.parentId || null;
    }

    key(project) {
      return "explorer:" + (project ? project.id : "none");
    }

    restoreExpanded(project) {
      if (this.project && this.project.id === project.id) return;
      this.project = project;
      this.expanded = new Set();
      const saved = NS.prefs.get(this.key(project), []);
      if (Array.isArray(saved)) saved.forEach((id) => this.expanded.add(id));
      // Expand the path to the active file.
      const active = project.files.find((node) => node.id === this.activeId);
      let parentId = active ? active.parentId : null;
      let guard = 0;
      while (parentId && guard < 20) {
        this.expanded.add(parentId);
        const parent = NS.tree.find(project, parentId);
        parentId = parent ? parent.parentId : null;
        guard += 1;
      }
    }

    persist() {
      if (!this.project) return;
      NS.prefs.set(this.key(this.project), Array.from(this.expanded));
    }

    collapseAll() {
      this.expanded.clear();
      this.persist();
      this.render();
    }

    render(project, activeId) {
      this.activeId = activeId;
      if (project) this.restoreExpanded(project);
      const target = this.project || project;
      if (!target) return;
      this.project = target;

      // Keep the active file visible.
      const active = target.files.find((node) => node.id === activeId);
      let parentId = active ? active.parentId : null;
      let guard = 0;
      while (parentId && guard < 20) {
        this.expanded.add(parentId);
        const parent = NS.tree.find(target, parentId);
        parentId = parent ? parent.parentId : null;
        guard += 1;
      }

      const fragment = document.createDocumentFragment();
      const rootFiles = NS.tree.children(target, null);
      if (!rootFiles.length) {
        fragment.appendChild(
          el("div", { class: "tree-empty" }, [
            "No files yet. ",
            el("button", { class: "section-link", type: "button", dataset: { emptyNew: "1" }, text: "Create a file" }),
          ])
        );
      } else {
        this.renderLevel(target, null, 0, fragment);
      }

      const drop = el("div", { class: "explorer-drop", text: "Drop files here to import" });
      fragment.appendChild(drop);
      this.container.replaceChildren(fragment);
      NS.icons.refresh();

      const empty = qs("[data-empty-new]", this.container);
      if (empty) {
        empty.addEventListener("click", () => this.handlers.onCreateFile && this.handlers.onCreateFile(null));
      }
    }

    renderLevel(project, parentId, depth, fragment) {
      const children = NS.tree.children(project, parentId);
      children.forEach((node) => {
        const isFolder = node.type === "folder";
        const isOpen = isFolder && this.expanded.has(node.id);
        const isActive = node.id === this.activeId;
        const lang = isFolder ? null : NS.languages.get(node.language);
        const row = el("div", {
          class: "tree-row" + (isActive ? " is-active" : "") + (isOpen ? " is-open" : ""),
          style: "--depth:" + depth,
          dataset: { id: node.id, type: node.type },
          role: "treeitem",
          tabindex: "0",
          "aria-expanded": isFolder ? (isOpen ? "true" : "false") : undefined,
          title: NS.tree.pathOf(project, node),
        }, [
          isFolder
            ? el("span", { class: "tree-chevron" }, [el("i", { "data-lucide": "chevron-right" })])
            : el("span", { class: "tree-chevron" }),
          isFolder
            ? el("span", { class: "tree-icon" }, [el("i", { "data-lucide": isOpen ? "folder-open" : "folder" })])
            : el("span", {
                class: "tree-icon lang-icon",
                style: "color:" + lang.color,
                html: (NS.languages.iconSvg ? NS.languages.iconSvg(lang.id) : NS.dom.escapeHTML(lang.short || "")),
                title: lang.name,
                "aria-label": lang.name,
              }),
          el("span", { class: "tree-label", text: node.name }),
          el("button", { class: "tree-action", type: "button", "aria-label": "More actions for " + node.name }, [
            el("i", { "data-lucide": "ellipsis" }),
          ]),
        ]);

        row.addEventListener("click", (event) => {
          if (event.target.closest(".tree-action")) return;
          this.selectedId = node.id;
          if (isFolder) {
            if (this.expanded.has(node.id)) this.expanded.delete(node.id);
            else this.expanded.add(node.id);
            this.persist();
            this.render(this.project, this.activeId);
          } else if (this.handlers.onOpen) {
            this.handlers.onOpen(node.id);
          }
        });

        row.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            row.click();
          }
        });

        row.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.selectedId = node.id;
          this.openMenu(event.clientX, event.clientY, node);
        });

        row.querySelector(".tree-action").addEventListener("click", (event) => {
          event.stopPropagation();
          this.selectedId = node.id;
          const rect = event.currentTarget.getBoundingClientRect();
          this.openMenu(rect.left, rect.bottom + 4, node);
        });

        fragment.appendChild(row);

        if (isFolder && isOpen) {
          this.renderLevel(project, node.id, depth + 1, fragment);
        }
      });
    }

    openMenu(x, y, node) {
      this.closeMenu();
      const menu = el("div", {
        class: "menu explorer-menu",
        style: "position:fixed;left:" + Math.min(x, window.innerWidth - 210) + "px;top:" + Math.min(y, window.innerHeight - 250) + "px;",
        role: "menu",
      });

      const add = (icon, label, action, opts) => {
        const item = el("button", { class: "menu-item" + (opts && opts.danger ? " danger" : ""), type: "button", role: "menuitem" }, [
          el("i", { "data-lucide": icon }),
          document.createTextNode(label),
        ]);
        item.addEventListener("click", () => {
          this.closeMenu();
          action();
        });
        menu.appendChild(item);
      };

      if (node && node.type === "folder") {
        add("file-plus", "New file here", () => this.handlers.onCreateFile && this.handlers.onCreateFile(node.id));
        add("folder-plus", "New folder here", () => this.handlers.onCreateFolder && this.handlers.onCreateFolder(node.id));
        menu.appendChild(el("div", { class: "menu-sep" }));
      } else if (!node) {
        add("file-plus", "New file", () => this.handlers.onCreateFile && this.handlers.onCreateFile(null));
        add("folder-plus", "New folder", () => this.handlers.onCreateFolder && this.handlers.onCreateFolder(null));
        add("upload", "Import files", () => this.handlers.onPickFiles && this.handlers.onPickFiles());
        menu.appendChild(el("div", { class: "menu-sep" }));
      }

      if (node) {
        if (node.type === "file") {
          add("pencil", "Rename", () => this.handlers.onRename && this.handlers.onRename(node.id));
        } else {
          add("pencil", "Rename folder", () => this.handlers.onRename && this.handlers.onRename(node.id));
        }
        add("copy", "Copy path", () => {
          const path = NS.tree.pathOf(this.project, node);
          NS.dom.copy(path).then(() => NS.dialog.success("Path copied: " + path)).catch(() => NS.dialog.error("Could not copy path."));
        });
        if (node.type === "file") {
          add("download", "Download file", () => {
            const blob = new Blob([node.content || ""], { type: "text/plain;charset=utf-8" });
            NS.dom.download(blob, node.name);
          });
        }
        menu.appendChild(el("div", { class: "menu-sep" }));
        add("trash-2", node.type === "folder" ? "Delete folder" : "Delete file", () => this.handlers.onDelete && this.handlers.onDelete(node.id), { danger: true });
      }

      this.menu = menu;
      document.body.appendChild(menu);
      NS.icons.refresh();
      if (window.gsap && NS.anim.gsapReady()) {
        window.gsap.fromTo(menu, { opacity: 0, y: -4, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.16, ease: "power2.out" });
      }
    }

    closeMenu() {
      if (this.menu) {
        this.menu.remove();
        this.menu = null;
      }
    }

    focusActive() {
      const row = qs(".tree-row.is-active", this.container);
      if (row) row.scrollIntoView({ block: "nearest" });
    }
  }

  NS.components = NS.components || {};
  NS.components.FileExplorer = FileExplorer;
})();
