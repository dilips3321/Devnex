/* DEVNEX — Profile page */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el } = NS.dom;

  const base = NS.dom.basePath();

  function languageSplit(projects) {
    const counts = new Map();
    let total = 0;
    projects.forEach((project) => {
      NS.tree.files(project).forEach((file) => {
        counts.set(file.language, (counts.get(file.language) || 0) + 1);
        total += 1;
      });
    });
    return {
      total,
      rows: Array.from(counts.entries())
        .map(([id, count]) => ({ lang: NS.languages.get(id), count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  function achievementsFor(stats, languages) {
    return [
      {
        icon: "folder-plus",
        label: "First commit",
        hint: "Create your first project",
        earned: stats.projects >= 1,
      },
      {
        icon: "files",
        label: "Organized",
        hint: "Keep 10 files in your workspace",
        earned: stats.files >= 10,
      },
      {
        icon: "play",
        label: "Runner",
        hint: "Execute a file once",
        earned: stats.executions >= 1,
      },
      {
        icon: "zap",
        label: "Ten runs",
        hint: "Execute 10 files",
        earned: stats.executions >= 10,
      },
      {
        icon: "languages",
        label: "Polyglot",
        hint: "Use 3 different languages",
        earned: languages >= 3,
      },
      {
        icon: "trophy",
        label: "All-rounder",
        hint: "Use 6 different languages",
        earned: languages >= 6,
      },
    ];
  }

  class ProfilePage {
    async init() {
      NS.theme.init();
      NS.shell.mount();
      await NS.db.ready();
      await NS.sync.boot();
      await NS.seed();
      this.bind();
      await this.load();
      NS.icons.refresh();
      NS.anim.pageIn();
      document.addEventListener("devnex:pref", (event) => {
        if (event.detail && event.detail.key === "profile") this.renderIdentity();
      });
    }

    async load() {
      const [projects, runs, stats] = await Promise.all([
        NS.db.listProjects(),
        NS.db.listExecutions(20),
        NS.db.stats(),
      ]);
      this.projects = projects;
      this.runs = runs;
      this.stats = stats;
      this.renderIdentity();
      this.renderStats();
      this.renderLanguages();
      this.renderProjects();
      this.renderHistory();
      this.renderAchievements();
    }

    renderIdentity() {
      const profile = NS.prefs.get("profile");
      const set = (selector, value) => {
        qsa(selector).forEach((node) => (node.textContent = value));
      };
      set("[data-profile-name]", profile.name || "Devnex Developer");
      set("[data-profile-handle]", profile.handle || "@developer");
      set("[data-profile-bio]", profile.bio || "No bio yet. Add one in Settings.");
      set("[data-profile-email]", profile.email || "No email added");
      const initials = qs("[data-profile-initials]");
      if (initials) initials.textContent = NS.format.initials(profile.name);
      const joined = qs("[data-profile-joined]");
      if (joined) joined.textContent = profile.joined ? NS.format.date(profile.joined) : "—";
      document.title = (profile.name || "Profile") + " — DEVNEX";
    }

    renderStats() {
      const stats = this.stats || { projects: 0, files: 0, executions: 0, successRate: 0, languages: 0 };
      const map = {
        projects: String(stats.projects),
        files: String(stats.files),
        runs: String(stats.executions),
        success: stats.executions ? stats.successRate + "%" : "—",
      };
      Object.keys(map).forEach((key) => {
        qsa('[data-profile-stat="' + key + '"]').forEach((node) => {
          if (key === "projects" || key === "files" || key === "runs") NS.anim.count(node, Number(map[key]));
          else node.textContent = map[key];
        });
      });
    }

    renderLanguages() {
      const wrap = qs("#profile-languages");
      if (!wrap) return;
      const split = languageSplit(this.projects);
      wrap.replaceChildren();
      if (!split.rows.length) {
        wrap.appendChild(
          el("p", { class: "text-xs muted", style: "padding:4px 0;", text: "No files yet — start a project to build your language mix." })
        );
        return;
      }
      split.rows.slice(0, 6).forEach((row) => {
        const pct = split.total ? Math.round((row.count / split.total) * 100) : 0;
        wrap.appendChild(
          el("div", { class: "lang-row" }, [
            el("span", { class: "lang-name" }, [
              el("span", { style: "background:" + row.lang.color }),
              document.createTextNode(row.lang.name),
            ]),
            el("span", { class: "lang-bar" }, [
              el("i", { style: "width:" + pct + "%;background:" + row.lang.color }),
            ]),
            el("span", { class: "lang-pct", text: pct + "%" }),
          ])
        );
      });
    }

    renderProjects() {
      const list = qs("#profile-projects");
      if (!list) return;
      const recent = this.projects.slice(0, 4);
      list.replaceChildren();
      if (!recent.length) {
        list.appendChild(
          el("div", { class: "empty", style: "padding:26px 14px;" }, [
            el("div", { class: "empty-icon" }, [el("i", { "data-lucide": "folder-closed" })]),
            el("h3", { text: "No projects yet" }),
            el("p", { text: "Your projects will appear here." }),
          ])
        );
        NS.icons.refresh();
        return;
      }
      recent.forEach((project) => {
        const files = NS.tree.files(project);
        const primary = files.length ? NS.languages.get(files[0].language) : NS.languages.get("plaintext");
        list.appendChild(
          el(
            "a",
            {
              class: "recent-row",
              href: base + "pages/ide.html?project=" + encodeURIComponent(project.id),
              style: "padding-left:0;padding-right:0;",
            },
            [
              el("span", { class: "proj-icon", style: "color:" + primary.color, text: primary.short }),
              el("span", { class: "recent-main" }, [
                el("span", { class: "recent-name", text: project.name }),
                el("span", { class: "recent-meta" }, [
                  document.createTextNode(NS.format.pluralize(files.length, "file")),
                  el("i", { class: "dot" }),
                  document.createTextNode(NS.format.relative(project.updatedAt)),
                ]),
              ]),
              el("i", { "data-lucide": "arrow-up-right", style: "width:13px;height:13px;color:var(--ink-4)" }),
            ]
          )
        );
      });
      NS.icons.refresh();
    }

    renderHistory() {
      const body = qs("#profile-history-body");
      const empty = qs("#profile-history-empty");
      const wrap = qs("#profile-history-wrap");
      if (!body) return;
      const runs = this.runs.slice(0, 10);
      body.replaceChildren();
      if (!runs.length) {
        if (wrap) wrap.hidden = true;
        if (empty) empty.hidden = false;
        return;
      }
      if (wrap) wrap.hidden = false;
      if (empty) empty.hidden = true;
      runs.forEach((run) => {
        const lang = NS.languages.get(run.language);
        const row = el("tr", {}, [
          el("td", {}, [el("span", { class: "status-dot " + (run.status === "success" ? "ok" : run.status === "cancelled" ? "warn" : "fail"), text: run.status === "success" ? "Success" : run.status === "cancelled" ? "Cancelled" : "Failed" })]),
          el("td", {}, [el("span", { class: "history-lang" }, [el("i", { style: "background:" + lang.color }), document.createTextNode(lang.name)])]),
          el("td", {}, [el("span", { class: "mono text-xs", text: (run.fileName || "untitled") + " · " + (run.projectName || "project") })]),
          el("td", { class: "mono text-xs muted", text: NS.format.duration(run.duration) }),
          el("td", { class: "mono text-xs muted", text: NS.format.dateTime(run.timestamp) }),
        ]);
        body.appendChild(row);
      });
      NS.icons.refresh();
    }

    renderAchievements() {
      const grid = qs("#achievements-list");
      if (!grid) return;
      const split = languageSplit(this.projects);
      const items = achievementsFor(this.stats || {}, split.rows.length);
      const earned = items.filter((item) => item.earned).length;
      const count = qs("[data-achievement-count]");
      if (count) count.textContent = earned + " / " + items.length;
      grid.replaceChildren();
      items.forEach((item) => {
        grid.appendChild(
          el("div", { class: "achievement" + (item.earned ? " is-earned" : ""), title: item.hint }, [
            el("span", { class: "achievement-icon" }, [el("i", { "data-lucide": item.icon })]),
            el("span", {}, [el("strong", { text: item.label }), el("small", { text: item.hint })]),
          ])
        );
      });
      NS.icons.refresh();
    }

    bind() {
      const edit = qs("#profile-edit-btn");
      if (edit) edit.setAttribute("href", base + "pages/settings.html#profile");

      const share = qs("#profile-share-btn");
      if (share) {
        share.addEventListener("click", async () => {
          const profile = NS.prefs.get("profile");
          const stats = this.stats || { projects: 0, files: 0, executions: 0 };
          const text =
            profile.name + " (" + profile.handle + ") — DEVNEX\n" +
            profile.bio + "\n" +
            NS.format.pluralize(stats.projects, "project") + " · " +
            NS.format.pluralize(stats.files, "file") + " · " +
            NS.format.pluralize(stats.executions, "execution") + " stored locally.";
          try {
            await NS.dom.copy(text);
            NS.dialog.success("Profile summary copied to the clipboard.", "Copied");
          } catch (err) {
            NS.dialog.error("Could not copy the profile summary.");
          }
        });
      }

      const backup = qs("#profile-backup-btn");
      if (backup) backup.setAttribute("href", base + "pages/settings.html#data");

      const viewHistory = qs("#profile-view-history");
      if (viewHistory) viewHistory.setAttribute("href", base + "pages/ide.html?panel=history");
    }
  }

  const page = new ProfilePage();
  NS.pages = NS.pages || {};
  NS.pages.profile = page;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => page.init());
  } else {
    page.init();
  }
})();
