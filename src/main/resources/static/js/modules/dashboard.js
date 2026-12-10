/* DEVNEX — Dashboard page */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el, escapeHTML } = NS.dom;

  const base = NS.dom.basePath();

  function greeting() {
    const hour = new Date().getHours();
    if (hour < 5) return "Working late";
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  }

  function firstProjectLanguage(project) {
    const files = NS.tree.files(project);
    if (!files.length) return NS.languages.get("plaintext");
    const counts = new Map();
    files.forEach((file) => counts.set(file.language, (counts.get(file.language) || 0) + 1));
    const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
    return NS.languages.get(top ? top[0] : files[0].language);
  }

  function chartColors() {
    const styles = getComputedStyle(document.documentElement);
    const read = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
    return {
      ink: read("--ink", "#15181b"),
      ink3: read("--ink-3", "#6d747c"),
      line: read("--line", "#e5e1d8"),
      accent: read("--accent", "#e2522a"),
      paper: read("--surface", "#ffffff"),
    };
  }

  class Dashboard {
    constructor() {
      this.projects = [];
      this.runs = [];
      this.stats = null;
      this.charts = [];
    }

    async init() {
      NS.theme.init();
      NS.shell.mount();
      await NS.db.ready();
      await NS.sync.boot();
      await NS.seed();
      await this.load();
      this.bind();
      NS.icons.refresh();
      NS.anim.pageIn();
      document.addEventListener("devnex:theme", () => this.renderCharts());
    }

    async load() {
      const [projects, runs, stats] = await Promise.all([
        NS.db.listProjects(),
        NS.db.listExecutions(200),
        NS.db.stats(),
      ]);
      this.projects = projects;
      this.runs = runs;
      this.stats = stats;
      this.renderGreeting();
      this.renderStats();
      this.renderRecent();
      this.renderQuickStart();
      this.renderLanguages();
      this.renderRuntimes();
      this.renderCharts();
    }

    renderGreeting() {
      const profile = NS.prefs.get("profile");
      const name = qs("[data-greet-name]");
      if (name) name.textContent = profile.name.split(" ")[0] || "developer";
      const hello = qs("[data-greet-time]");
      if (hello) hello.textContent = greeting();
    }

    renderStats() {
      const projects = this.stats ? this.stats.projects : 0;
      const files = this.stats ? this.stats.files : 0;
      const runs = this.stats ? this.stats.executions : 0;
      const rate = this.stats ? this.stats.successRate : 0;

      const values = {
        projects: projects,
        files: files,
        runs: runs,
        success: rate,
      };
      Object.keys(values).forEach((key) => {
        const node = qs('[data-stat="' + key + '"]');
        if (!node) return;
        if (key === "success") NS.anim.count(node, values[key], { suffix: "%" });
        else NS.anim.count(node, values[key]);
      });

      const footProjects = qs('[data-stat-foot="projects"]');
      if (footProjects) {
        const recent = this.projects.filter((project) => Date.now() - (project.updatedAt || 0) < 7 * 86400000).length;
        footProjects.textContent = recent ? recent + " updated this week" : "Your first project is waiting";
      }
      const footFiles = qs('[data-stat-foot="files"]');
      if (footFiles) {
        const langs = this.stats ? this.stats.languages : 0;
        footFiles.textContent = langs + (langs === 1 ? " language in use" : " languages in use");
      }
      const footRuns = qs('[data-stat-foot="runs"]');
      if (footRuns) {
        footRuns.textContent = this.runs.length ? "Last: " + NS.format.relative(this.runs[0].timestamp) : "Nothing executed yet";
      }
      const footSuccess = qs('[data-stat-foot="success"]');
      if (footSuccess) {
        const succeeded = this.runs.filter((run) => run.status === "success").length;
        footSuccess.textContent = runs ? succeeded + " of " + runs + " runs succeeded" : "Run something to measure";
      }
    }

    renderRecent() {
      const list = qs("#recent-projects");
      if (!list) return;
      const recent = this.projects.slice(0, 5);
      list.replaceChildren();
      if (!recent.length) {
        list.appendChild(
          el("div", { class: "empty", style: "padding:28px 22px;" }, [
            el("div", { class: "empty-icon" }, [el("i", { "data-lucide": "folder-closed" })]),
            el("h3", { text: "No projects yet" }),
            el("p", { text: "Create a project to start writing and running code." }),
            el("button", { class: "btn btn-primary btn-sm", type: "button", style: "margin-top:8px;", onclick: () => this.createProject() }, [
              el("i", { "data-lucide": "plus" }),
              document.createTextNode("New project"),
            ]),
          ])
        );
        NS.icons.refresh();
        return;
      }

      recent.forEach((project) => {
        const lang = firstProjectLanguage(project);
        const fileCount = NS.tree.files(project).length;
        const row = el("a", {
          class: "recent-row",
          href: base + "pages/ide.html?project=" + encodeURIComponent(project.id),
          dataset: { anim: "card" },
        }, [
          el("span", { class: "proj-icon", style: "color:" + lang.color, text: lang.short }),
          el("span", { class: "recent-main" }, [
            el("span", { class: "recent-name", text: project.name }),
            el("span", { class: "recent-meta" }, [
              document.createTextNode(fileCount + (fileCount === 1 ? " file" : " files")),
              el("i", { class: "dot" }),
              document.createTextNode("Updated " + NS.format.relative(project.updatedAt)),
            ]),
          ]),
          el("span", { class: "badge", text: lang.name }),
          el("i", { "data-lucide": "arrow-up-right", class: "recent-open", style: "width:14px;height:14px;color:var(--ink-4)" }),
        ]);
        list.appendChild(row);
      });
      NS.icons.refresh();
    }

    renderQuickStart() {
      const grid = qs("#quick-start");
      if (!grid) return;
      const icons = {
        web: "globe",
        python: "binary",
        sql: "database",
        typescript: "file-type-2",
        java: "coffee",
        cpp: "braces",
      };
      grid.replaceChildren();
      NS.templates.list.forEach((template) => {
        const tile = el("button", { class: "quick-tile", type: "button" }, [
          el("i", { "data-lucide": icons[template.id] || "file-plus" }),
          el("span", { class: "grow", text: template.name }),
          el("span", { class: "quick-key", text: template.short }),
        ]);
        tile.addEventListener("click", () => this.createProject(template.id));
        grid.appendChild(tile);
      });
      NS.icons.refresh();
    }

    renderLanguages() {
      const wrap = qs("#language-bars");
      const legend = qs("#language-legend");
      if (!wrap) return;
      const counts = new Map();
      let total = 0;
      this.projects.forEach((project) => {
        NS.tree.files(project).forEach((file) => {
          counts.set(file.language, (counts.get(file.language) || 0) + 1);
          total += 1;
        });
      });
      const rows = Array.from(counts.entries())
        .map(([id, count]) => ({ lang: NS.languages.get(id), count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6);

      wrap.replaceChildren();
      if (!rows.length) {
        wrap.appendChild(el("p", { class: "text-xs muted", text: "No files yet. Create or import a project to see the split." }));
      } else {
        rows.forEach((row) => {
          const pct = total ? Math.round((row.count / total) * 100) : 0;
          wrap.appendChild(
            el("div", { class: "lang-row" }, [
              el("span", { class: "lang-name" }, [
                el("span", { style: "background:" + row.lang.color }),
                document.createTextNode(row.lang.name),
              ]),
              el("span", { class: "lang-bar" }, [el("i", { style: "width:" + pct + "%;background:" + row.lang.color })]),
              el("span", { class: "lang-pct", text: pct + "%" }),
            ])
          );
        });
      }

      if (legend) {
        legend.replaceChildren();
        rows.slice(0, 4).forEach((row) => {
          legend.appendChild(
            el("div", { class: "legend-row" }, [
              el("span", { class: "legend-swatch", style: "background:" + row.lang.color }),
              document.createTextNode(row.lang.name),
              el("span", { text: String(row.count) }),
            ])
          );
        });
      }
    }

    renderRuntimes() {
      const list = qs("#runtime-status");
      if (!list) return;
      const groups = [
        { label: "HTML / CSS / JS", icon: "globe", badge: "Browser", cls: "badge-support" },
        { label: "TypeScript", icon: "file-type-2", badge: "Compiler", cls: "badge-support" },
        { label: "Python (Pyodide)", icon: "binary", badge: "WASM", cls: "badge-support" },
        { label: "SQLite (sql.js)", icon: "database", badge: "WASM", cls: "badge-support" },
        { label: "Java, C, C++, Go, Rust…", icon: "cloud", badge: "Remote", cls: "badge-warn" },
      ];
      list.replaceChildren();
      groups.forEach((group) => {
        list.appendChild(
          el("div", { class: "runtime-row" }, [
            el("i", { "data-lucide": group.icon, style: "width:14px;height:14px;color:var(--ink-4)" }),
            el("span", { class: "runtime-name", text: group.label }),
            el("span", { class: "badge " + group.cls, text: group.badge }),
          ])
        );
      });
      NS.icons.refresh();
    }

    activitySeries() {
      const days = [];
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      for (let i = 6; i >= 0; i -= 1) {
        const start = now.getTime() - i * 86400000;
        const end = start + 86400000;
        days.push({
          label: new Date(start).toLocaleDateString(undefined, { weekday: "short" }),
          count: this.runs.filter((run) => run.timestamp >= start && run.timestamp < end).length,
        });
      }
      return days;
    }

    renderCharts() {
      if (!window.Chart) return;
      this.charts.forEach((chart) => {
        try { chart.destroy(); } catch (err) { /* ignore */ }
      });
      this.charts = [];
      const colors = chartColors();
      const global = window.Chart.defaults;
      global.font.family = "'Instrument Sans', system-ui, sans-serif";
      global.color = colors.ink3;

      const activityCanvas = qs("#activity-chart");
      if (activityCanvas) {
        const series = this.activitySeries();
        this.charts.push(
          new window.Chart(activityCanvas, {
            type: "bar",
            data: {
              labels: series.map((day) => day.label),
              datasets: [
                {
                  label: "Executions",
                  data: series.map((day) => day.count),
                  backgroundColor: colors.accent,
                  hoverBackgroundColor: colors.accent,
                  borderRadius: 5,
                  maxBarThickness: 34,
                },
              ],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              animation: NS.dom.prefersReducedMotion() ? false : { duration: 700 },
              plugins: {
                legend: { display: false },
                tooltip: {
                  backgroundColor: colors.ink,
                  padding: 10,
                  displayColors: false,
                  callbacks: {
                    label: (item) => item.parsed.y + (item.parsed.y === 1 ? " execution" : " executions"),
                  },
                },
              },
              scales: {
                x: {
                  grid: { display: false },
                  border: { color: colors.line },
                  ticks: { color: colors.ink3, font: { size: 10 } },
                },
                y: {
                  beginAtZero: true,
                  ticks: { precision: 0, color: colors.ink3, font: { size: 10 } },
                  grid: { color: colors.line, drawTicks: false },
                  border: { display: false },
                },
              },
            },
          })
        );
      }

      const languageCanvas = qs("#language-chart");
      if (languageCanvas) {
        const counts = new Map();
        this.projects.forEach((project) => {
          NS.tree.files(project).forEach((file) => {
            counts.set(file.language, (counts.get(file.language) || 0) + 1);
          });
        });
        const entries = Array.from(counts.entries())
          .map(([id, count]) => ({ lang: NS.languages.get(id), count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 8);
        const labels = entries.length ? entries.map((entry) => entry.lang.name) : ["No files yet"];
        const values = entries.length ? entries.map((entry) => entry.count) : [1];
        const backgrounds = entries.length ? entries.map((entry) => entry.lang.color) : [colors.line];
        this.charts.push(
          new window.Chart(languageCanvas, {
            type: "doughnut",
            data: {
              labels,
              datasets: [
                {
                  data: values,
                  backgroundColor: backgrounds,
                  borderColor: colors.paper,
                  borderWidth: 3,
                  hoverOffset: 4,
                },
              ],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              cutout: "68%",
              animation: NS.dom.prefersReducedMotion() ? false : { duration: 700 },
              plugins: {
                legend: { display: false },
                tooltip: {
                  enabled: Boolean(entries.length),
                  backgroundColor: colors.ink,
                  padding: 10,
                  displayColors: false,
                },
              },
            },
          })
        );
      }
    }

    bind() {
      qsa("[data-new-project]").forEach((button) => {
        button.addEventListener("click", () => this.createProject());
      });
      const viewAll = qs("[data-all-projects]");
      if (viewAll) viewAll.setAttribute("href", base + "pages/projects.html");
    }

    async createProject(templateId) {
      const project = await NS.newProject.open({ template: templateId || "web" });
      if (!project) return;
      window.location.href = base + "pages/ide.html?project=" + encodeURIComponent(project.id);
    }
  }

  const page = new Dashboard();
  NS.pages = NS.pages || {};
  NS.pages.dashboard = page;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => page.init());
  } else {
    page.init();
  }
})();
