/* DEVNEX — Projects page */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el, uid, escapeHTML } = NS.dom;

  const base = NS.dom.basePath();

  function primaryLanguage(project) {
    const files = NS.tree.files(project);
    if (!files.length) return NS.languages.get("plaintext");
    const counts = new Map();
    files.forEach((file) => counts.set(file.language, (counts.get(file.language) || 0) + 1));
    const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
    return NS.languages.get(top ? top[0] : files[0].language);
  }

  function totalFiles(project) {
    return NS.tree.files(project).length;
  }

  class ProjectsPage {
    constructor() {
      this.projects = [];
      this.view = NS.prefs.get("projectsView") || "grid";
      this.sort = NS.prefs.get("projectsSort") || "updated";
      this.query = "";
      this.menu = null;
    }

    async init() {
      NS.theme.init();
      NS.shell.mount();
      await NS.db.ready();
      await NS.sync.boot();
      await NS.seed();
      this.bind();
      const params = new URLSearchParams(window.location.search);
      const search = qs("#projects-search");
      if (search && params.get("focus") === "search") {
        setTimeout(() => search.focus(), 120);
      }
      await this.load();
      NS.icons.refresh();
      NS.anim.pageIn();
    }

    async load() {
      this.projects = await NS.db.listProjects();
      this.render();
    }

    bind() {
      qsa("[data-new-project]").forEach((button) => button.addEventListener("click", () => this.createProject()));

      const search = qs("#projects-search");
      if (search) {
        search.addEventListener("input", () => {
          this.query = search.value.trim().toLowerCase();
          this.render();
        });
        search.addEventListener("keydown", (event) => {
          if (event.key === "Escape") {
            search.value = "";
            this.query = "";
            this.render();
          }
        });
      }

      const sort = qs("#projects-sort");
      if (sort) {
        sort.value = this.sort;
        sort.addEventListener("change", () => {
          this.sort = sort.value;
          NS.prefs.set("projectsSort", this.sort);
          this.render();
        });
      }

      qsa("[data-view]").forEach((button) => {
        button.addEventListener("click", () => {
          this.view = button.dataset.view;
          NS.prefs.set("projectsView", this.view);
          this.render();
        });
      });

      const importBtn = qs("#import-project-btn");
      const importInput = qs("#import-zip-input");
      if (importBtn && importInput) {
        importBtn.addEventListener("click", () => {
          if (!(NS.auth && NS.auth.isSignedIn && NS.auth.isSignedIn())) {
            NS.dialog.info("Sign in or register to import and save projects.", "Sign in required");
            return;
          }
          importInput.click();
        });
        importInput.addEventListener("change", async () => {
          const file = importInput.files && importInput.files[0];
          importInput.value = "";
          if (!file) return;
          if (!(NS.auth && NS.auth.isSignedIn && NS.auth.isSignedIn())) { NS.dialog.info("Sign in or register to import projects.", "Sign in required"); return; }
          importBtn.classList.add("is-loading");
          try {
            const result = await NS.zip.importZip(file);
            await NS.db.putProject(result.project);
            NS.prefs.set("lastProject", result.project.id);
            NS.dialog.success(
              "Imported “" + result.project.name + "”" + (result.skipped.length ? " and skipped " + result.skipped.length + " binary file(s)." : "."),
              "ZIP imported"
            );
            await this.load();
            if (NS.shell) NS.shell.refresh();
          } catch (err) {
            NS.dialog.error("Import failed: " + err.message, "Could not import ZIP");
          } finally {
            importBtn.classList.remove("is-loading");
          }
        });
      }

      document.addEventListener("click", (event) => {
        if (this.menu && !event.target.closest("#projects-menu") && !event.target.closest("[data-project-menu]")) this.closeMenu();
      });
      window.addEventListener("resize", () => this.closeMenu());
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") this.closeMenu();
      });
    }

    filtered() {
      let items = this.projects.slice();
      if (this.query) {
        items = items.filter((project) => {
          const haystack = (project.name + " " + (project.description || "")).toLowerCase();
          if (haystack.includes(this.query)) return true;
          return NS.tree.files(project).some((file) => file.name.toLowerCase().includes(this.query));
        });
      }
      const sort = this.sort;
      items.sort((a, b) => {
        if (sort === "name") return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        if (sort === "created") return (b.createdAt || 0) - (a.createdAt || 0);
        if (sort === "files") return totalFiles(b) - totalFiles(a);
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
      return items;
    }

    render() {
      const container = qs("#projects-container");
      if (!container) return;
      container.className = this.view === "list" ? "projects-list" : "projects-grid";

      qsa("[data-view]").forEach((button) => {
        const active = button.dataset.view === this.view;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });

      const count = qs("#projects-count");
      if (count) {
        const value = this.filtered().length;
        count.textContent = this.query
          ? value + " of " + this.projects.length + " projects"
          : this.projects.length + (this.projects.length === 1 ? " project" : " projects");
      }

      const items = this.filtered();
      container.replaceChildren();

      if (!items.length) {
        container.className = "";
        container.appendChild(
          el("div", { class: "empty", style: "border:1px dashed var(--line-2);border-radius:var(--r-lg);background:var(--surface);" }, [
            el("div", { class: "empty-icon" }, [el("i", { "data-lucide": this.query ? "search-x" : "folder-closed" })]),
            el("h3", { text: this.query ? "No matching projects" : "Your workspace is empty" }),
            el("p", {
              text: this.query
                ? "Try a different name, description or file name."
                : "Create a new project from a template or import a ZIP archive to get started.",
            }),
            el("div", { class: "cluster", style: "margin-top:12px;" }, [
              this.query
                ? el("button", { class: "btn", type: "button", onclick: () => this.clearSearch() }, [el("i", { "data-lucide": "x" }), document.createTextNode("Clear search")])
                : el("button", { class: "btn btn-primary", type: "button", onclick: () => this.createProject() }, [el("i", { "data-lucide": "plus" }), document.createTextNode("New project")]),
            ]),
          ])
        );
        NS.icons.refresh();
        return;
      }

      items.forEach((project) => {
        container.appendChild(this.view === "list" ? this.listRow(project) : this.card(project));
      });
      NS.icons.refresh();
    }

    card(project) {
      const lang = primaryLanguage(project);
      const fileCount = totalFiles(project);
      const card = el("article", {
        class: "project-card",
        dataset: { anim: "card", projectId: project.id },
        tabindex: "0",
        role: "link",
        "aria-label": "Open " + project.name,
      }, [
        el("div", { class: "project-card-top" }, [
          el("span", { class: "project-card-icon", style: "color:" + lang.color, text: lang.short }),
          el("button", { class: "project-menu-btn", type: "button", "aria-label": "Project actions", dataset: { projectMenu: project.id } }, [
            el("i", { "data-lucide": "more-horizontal" }),
          ]),
        ]),
        el("h3", {}, [document.createTextNode(project.name)]),
        el("p", { text: project.description || "No description yet." }),
        el("div", { class: "project-card-foot" }, [
          el("span", { class: "badge", text: lang.name }),
          document.createTextNode(fileCount + (fileCount === 1 ? " file" : " files")),
          el("time", { text: NS.format.relative(project.updatedAt) }),
        ]),
      ]);

      card.addEventListener("click", (event) => {
        if (event.target.closest("[data-project-menu]")) return;
        this.open(project);
      });
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this.open(project);
        }
      });
      const menuBtn = card.querySelector("[data-project-menu]");
      menuBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.openMenu(project, menuBtn);
      });
      return card;
    }

    listRow(project) {
      const lang = primaryLanguage(project);
      const fileCount = totalFiles(project);
      const row = el("div", {
        class: "projects-list-row",
        dataset: { anim: "card", projectId: project.id },
        tabindex: "0",
        role: "link",
        "aria-label": "Open " + project.name,
      }, [
        el("span", { class: "project-card-icon", style: "width:34px;height:34px;color:" + lang.color, text: lang.short }),
        el("span", { class: "grow" }, [
          el("span", { style: "display:block;font-size:var(--text-sm);font-weight:600;color:var(--ink);", text: project.name }),
          el("span", { style: "display:block;font-size:10.5px;color:var(--ink-3);", text: project.description || "No description yet." }),
        ]),
        el("span", { class: "proj-meta" }, [
          el("span", {}, [el("i", { "data-lucide": "file-code" }), document.createTextNode(String(fileCount))]),
          el("span", {}, [el("i", { "data-lucide": "clock" }), document.createTextNode(NS.format.relative(project.updatedAt))]),
        ]),
        el("span", { class: "badge", text: lang.name }),
        el("button", { class: "icon-btn", type: "button", "aria-label": "Project actions", dataset: { projectMenu: project.id } }, [
          el("i", { "data-lucide": "more-horizontal" }),
        ]),
      ]);

      row.addEventListener("click", (event) => {
        if (event.target.closest("[data-project-menu]")) return;
        this.open(project);
      });
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter") this.open(project);
      });
      const menuBtn = row.querySelector("[data-project-menu]");
      menuBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.openMenu(project, menuBtn);
      });
      return row;
    }

    clearSearch() {
      const search = qs("#projects-search");
      if (search) search.value = "";
      this.query = "";
      this.render();
    }

    open(project) {
      window.location.href = base + "pages/ide.html?project=" + encodeURIComponent(project.id);
    }

    openMenu(project, anchor) {
      this.closeMenu();
      const menu = el("div", {
        class: "menu",
        id: "projects-menu",
        style: "position:fixed;min-width:200px;transform-origin:top right;",
      }, [
        el("div", { class: "menu-label", text: project.name }),
        el("button", { class: "menu-item", type: "button", dataset: { action: "open" } }, [el("i", { "data-lucide": "square-arrow-out-up-right" }), document.createTextNode("Open in IDE")]),
        el("button", { class: "menu-item", type: "button", dataset: { action: "rename" } }, [el("i", { "data-lucide": "pencil" }), document.createTextNode("Rename")]),
        el("button", { class: "menu-item", type: "button", dataset: { action: "duplicate" } }, [el("i", { "data-lucide": "copy" }), document.createTextNode("Duplicate")]),
        el("button", { class: "menu-item", type: "button", dataset: { action: "export" } }, [el("i", { "data-lucide": "download" }), document.createTextNode("Export ZIP")]),
        el("div", { class: "menu-sep" }),
        el("button", { class: "menu-item danger", type: "button", dataset: { action: "delete" } }, [el("i", { "data-lucide": "trash-2" }), document.createTextNode("Delete project")]),
      ]);
      document.body.appendChild(menu);
      const rect = anchor.getBoundingClientRect();
      menu.style.top = Math.min(window.innerHeight - menu.offsetHeight - 8, rect.bottom + 6) + "px";
      menu.style.left = Math.min(window.innerWidth - menu.offsetWidth - 10, rect.right - menu.offsetWidth) + "px";
      this.menu = menu;

      menu.addEventListener("click", (event) => {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        const action = button.dataset.action;
        this.closeMenu();
        if (action === "open") this.open(project);
        if (action === "rename") this.rename(project);
        if (action === "duplicate") this.duplicate(project);
        if (action === "export") this.export(project);
        if (action === "delete") this.remove(project);
      });

      NS.icons.refresh();
    }

    closeMenu() {
      if (this.menu) {
        this.menu.remove();
        this.menu = null;
      }
    }

    async rename(project) {
      const name = await NS.dialog.prompt({
        title: "Rename project",
        label: "Project name",
        value: project.name,
        confirmText: "Rename",
      });
      if (!name || name === project.name) return;
      project.name = name;
      await NS.db.putProject(project);
      await this.load();
      if (NS.shell) NS.shell.refresh();
      NS.dialog.success("Project renamed.");
    }

    async duplicate(project) {
      const map = new Map();
      const files = (project.files || []).map((node) => {
        const next = Object.assign({}, node);
        next.id = uid(node.type === "folder" ? "dir" : "file");
        map.set(node.id, next.id);
        return next;
      });
      files.forEach((node) => {
        if (node.parentId) node.parentId = map.get(node.parentId) || null;
      });
      const copy = NS.tree.makeProject(project.name + " copy", project.description, files);
      await NS.db.putProject(copy);
      await this.load();
      if (NS.shell) NS.shell.refresh();
      NS.dialog.success("Created “" + copy.name + "”.");
    }

    async export(project) {
      try {
        await NS.zip.exportProject(project);
        NS.dialog.success("ZIP archive downloaded.", "Export complete");
      } catch (err) {
        NS.dialog.error("Export failed: " + err.message);
      }
    }

    async remove(project) {
      const confirmed = await NS.dialog.confirm({
        title: "Delete project?",
        message: "“" + project.name + "” and all of its files will be permanently removed from this browser.",
        confirmText: "Delete project",
        danger: true,
        icon: "trash-2",
      });
      if (!confirmed) return;
      await NS.db.deleteProject(project.id);
      if (NS.prefs.get("lastProject") === project.id) NS.prefs.set("lastProject", "");
      await this.load();
      if (NS.shell) NS.shell.refresh();
      NS.dialog.success("Project deleted.");
    }

    async createProject() {
      const project = await NS.newProject.open();
      if (!project) return;
      this.open(project);
    }
  }

  const page = new ProjectsPage();
  NS.pages = NS.pages || {};
  NS.pages.projects = page;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => page.init());
  } else {
    page.init();
  }
})();
