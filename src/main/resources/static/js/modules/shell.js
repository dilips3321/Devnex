/* DEVNEX — Application shell (sidebar, topbar, shared interactions) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el, on, basePath, prefersReducedMotion } = NS.dom;

  const base = basePath();
  const route = (path) => base + path;
  const AUTH_KEY = "devnex.authUser";
  function authUser() { try { return JSON.parse(localStorage.getItem(AUTH_KEY) || sessionStorage.getItem(AUTH_KEY) || "null"); } catch (_) { return null; } }
  function clearAuth() { try { localStorage.removeItem(AUTH_KEY); } catch (_) {} try { sessionStorage.removeItem(AUTH_KEY); } catch (_) {} }
  function activeProfile() {
    const profile = activeProfile();
    const user = authUser();
    if (user) {
      if (user.name) profile.name = user.name;
      if (user.email) profile.email = user.email;
      profile.handle = user.email ? "@" + String(user.email).split("@")[0] : (profile.handle || "@devnex");
      profile._authed = true;
    } else { profile._authed = false; }
    return profile;
  }

  const PAGES = {
    dashboard: { label: "Dashboard", group: "workspace" },
    projects: { label: "Projects", group: "workspace" },
    ide: { label: "IDE Workspace", group: "workspace" },
    settings: { label: "Settings", group: "account" },
    profile: { label: "Profile", group: "account" },
  };

  function brandMarkup() {
    return `<span class="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none">
        <path d="M6.4 6.5 11.9 12 6.4 17.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M13.5 17.5h4.3" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
      </svg>
    </span>`;
  }

  function sidebarMarkup(page, profile) {
    const navItem = (key, href, icon, label, extra) =>
      `<a class="nav-item${page === key ? " is-active" : ""}" href="${href}" ${page === key ? 'aria-current="page"' : ""}>
        <i data-lucide="${icon}"></i><span>${label}</span>${extra || ""}
      </a>`;

    return `
      <div class="sidebar-top">
        <a class="brand" href="${route("pages/dashboard.html")}" aria-label="DEVNEX dashboard">
          ${brandMarkup()}
          <span class="brand-word">DEVNEX<small>build anywhere</small></span>
        </a>
        <button class="icon-btn sidebar-close" type="button" data-sidebar-close aria-label="Close navigation">
          <i data-lucide="x"></i>
        </button>
      </div>

      <nav class="sidebar-nav" aria-label="Main navigation">
        <div class="nav-group">
          <span class="nav-label">Workspace</span>
          ${navItem("dashboard", route("pages/dashboard.html"), "layout-dashboard", "Dashboard")}
          ${navItem("projects", route("pages/projects.html"), "folder-closed", "Projects", '<span class="nav-count" data-project-count>0</span>')}
          ${navItem("ide", route("pages/ide.html"), "square-code", "IDE Workspace", '<span class="nav-count">⌘↵</span>')}
        </div>
        <div class="nav-group">
          <span class="nav-label">Developer</span>
          <a class="nav-item" href="${route("pages/ide.html")}?panel=history"><i data-lucide="history"></i><span>Execution history</span></a>
          <a class="nav-item" href="${route("pages/settings.html")}#editor"><i data-lucide="sliders-horizontal"></i><span>Editor settings</span></a>
        </div>
        <div class="nav-group">
          <span class="nav-label">Account</span>
          ${navItem("profile", route("pages/profile.html"), "circle-user", "Profile")}
          ${navItem("settings", route("pages/settings.html"), "settings", "Settings")}
          <a class="nav-item" href="${route("index.html")}"><i data-lucide="arrow-up-right"></i><span>Landing page</span></a>
        </div>
      </nav>

      <div class="sidebar-foot">
        <div class="storage-card">
          <div class="storage-card-head">
            <span><strong data-storage-label>Local workspace</strong></span>
            <span data-storage-pct>—</span>
          </div>
          <div class="storage-meter"><span data-storage-bar style="width: 6%"></span></div>
          <div class="storage-card-head" style="margin: 7px 0 0;">
            <span data-storage-size>IndexedDB</span>
            <span data-project-count-text>0 projects</span>
          </div>
        </div>
        <a class="sidebar-user" href="${route(profile._authed ? "pages/profile.html" : "pages/login.html")}" aria-label="${profile._authed ? "Open profile" : "Sign in"}">
          <span class="avatar">${NS.format.initials(profile.name)}</span>
          <span class="sidebar-user-info">
            <span class="sidebar-user-name">${NS.dom.escapeHTML(profile.name)}</span>
            <span class="sidebar-user-plan" data-user-plan>${profile._authed ? "SIGNED IN" : "LOCAL WORKSPACE"}</span>
          </span>
          <i data-lucide="${profile._authed ? "chevrons-up-down" : "log-in"}"></i>
        </a>
      </div>`;
  }

  function topbarMarkup(page, profile) {
    const label = PAGES[page] ? PAGES[page].label : "Workspace";
    return `
      <button class="icon-btn topbar-menu" type="button" data-sidebar-open aria-label="Open navigation">
        <i data-lucide="menu"></i>
      </button>
      <div class="breadcrumb" aria-label="Breadcrumb">
        <span>DEVNEX</span>
        <i data-lucide="chevron-right"></i>
        <strong>${label}</strong>
      </div>
      <div class="topbar-actions">
        <button class="topbar-search" type="button" data-jump-search aria-label="Search projects">
          <i data-lucide="search"></i>
          <span class="search-label">Search workspace…</span>
          <span class="kbd">/</span>
        </button>
        <button class="icon-btn" type="button" data-theme-toggle aria-label="Toggle theme">
          <i data-lucide="moon"></i>
        </button>
        <div style="position: relative;">
          <button class="icon-btn" type="button" id="notif-btn" aria-label="Recent activity" aria-expanded="false">
            <i data-lucide="bell"></i>
          </button>
          <div class="menu" id="notif-menu" hidden style="top: 40px; right: 0;"></div>
        </div>
        <a class="icon-btn hide-sm" href="${route("pages/settings.html")}" aria-label="Settings">
          <i data-lucide="settings"></i>
        </a>
        <span class="topbar-divider"></span>
        <button class="topbar-profile" type="button" id="profile-btn" aria-label="Account menu" aria-expanded="false">
          <span class="avatar">${NS.format.initials(profile.name)}</span>
          <span class="topbar-profile-name">${NS.dom.escapeHTML(profile.name.split(" ")[0])}</span>
          <i data-lucide="chevrons-up-down" style="width:13px;height:13px;color:var(--ink-4)"></i>
        </button>
        <div class="menu" id="profile-menu" hidden style="top: 50px; right: 0;">
          <div class="menu-label">Local profile</div>
          <div style="padding: 2px 10px 9px;">
            <div style="font-size:12px;font-weight:600;">${NS.dom.escapeHTML(profile.name)}</div>
            <div style="font-size:10px;color:var(--ink-3);font-family:var(--font-mono);">${NS.dom.escapeHTML(profile.email || profile.handle || "")}</div>
          </div>
          <div class="menu-sep"></div>
          <a class="menu-item" href="${route("pages/profile.html")}"><i data-lucide="circle-user"></i>Profile</a>
          <a class="menu-item" href="${route("pages/settings.html")}"><i data-lucide="settings"></i>Settings</a>
          <a class="menu-item" href="${route("pages/projects.html")}"><i data-lucide="folder-closed"></i>Projects</a>
          <div class="menu-sep"></div>
          <button class="menu-item" type="button" data-theme-toggle><i data-lucide="sun-moon"></i>Switch theme</button>
          ${profile._authed
            ? '<button class="menu-item" type="button" data-auth-logout><i data-lucide="log-out"></i>Sign out</button>'
            : '<a class="menu-item" href="' + route("pages/login.html") + '"><i data-lucide="log-in"></i>Sign in</a><a class="menu-item" href="' + route("pages/register.html") + '"><i data-lucide="user-plus"></i>Register</a>'}
          <a class="menu-item" href="${route("index.html")}"><i data-lucide="arrow-up-right"></i>Landing page</a>
        </div>
      </div>`;
  }

  function menuItem(icon, label, detail) {
    return `<div class="menu-item" style="cursor:default;"><i data-lucide="${icon}"></i>
      <span style="flex:1;min-width:0;">
        <span style="display:block;font-size:11px;">${NS.dom.escapeHTML(label)}</span>
        <span style="display:block;font-size:9px;color:var(--ink-4);font-family:var(--font-mono);">${NS.dom.escapeHTML(detail)}</span>
      </span></div>`;
  }

  async function hydrateSidebar() {
    try {
      const projects = await NS.db.listProjects();
      qsa("[data-project-count]").forEach((node) => (node.textContent = String(projects.length)));
      qsa("[data-project-count-text]").forEach((node) => {
        node.textContent = NS.format.pluralize(projects.length, "project");
      });
      const stats = await NS.db.stats();
      const estimate = await NS.db.storageEstimate();
      const quota = estimate && estimate.quota ? estimate.quota : 50 * 1024 * 1024;
      const used = stats.bytes || 1;
      const pct = Math.min(100, Math.max(2, (used / quota) * 100));
      const bar = qs("[data-storage-bar]");
      if (bar) bar.style.width = pct.toFixed(1) + "%";
      const syncState = NS.sync ? NS.sync.status() : null;
      const synced = syncState && syncState.status === "online" && syncState.database === "mongodb";
      const backendOnline = syncState && (syncState.status === "online" || syncState.status === "degraded");
      const size = qs("[data-storage-size]");
      if (size) {
        size.textContent = backendOnline
          ? (synced ? "MongoDB · Spring Boot" : "Backend · database unavailable")
          : NS.format.bytes(used) + " · " + (NS.db.isPersistent() ? "IndexedDB" : "fallback");
      }
      const pctNode = qs("[data-storage-pct]");
      if (pctNode) pctNode.textContent = pct < 1 ? "<1%" : Math.round(pct) + "%";
      const label = qs("[data-storage-label]");
      if (label) label.textContent = synced ? "Synced workspace" : "Local workspace";
      const plan = qs("[data-user-plan]");
      if (plan) plan.textContent = synced ? "SPRING BOOT · MONGODB" : "LOCAL WORKSPACE";
    } catch (err) {
      console.warn("[DEVNEX] sidebar hydration failed", err);
    }
  }

  async function hydrateNotifications() {
    const menu = qs("#notif-menu");
    if (!menu) return;
    try {
      const runs = await NS.db.listExecutions(6);
      if (!runs.length) {
        menu.innerHTML = '<div class="menu-label">Recent activity</div><div style="padding:10px;font-size:11px;color:var(--ink-3);">No executions yet. Open the IDE and run something.</div>';
      } else {
        menu.innerHTML =
          '<div class="menu-label">Recent executions</div>' +
          runs
            .map((run) =>
              menuItem(
                run.status === "success" ? "check-circle-2" : "alert-circle",
                run.fileName || run.language,
                NS.format.relative(run.timestamp) + " · " + NS.format.duration(run.duration)
              )
            )
            .join("") +
          `<div class="menu-sep"></div><a class="menu-item" href="${route("pages/profile.html")}"><i data-lucide="history"></i>View all activity</a>`;
      }
      NS.icons.refresh();
    } catch (err) {
      menu.innerHTML = '<div style="padding:10px;font-size:11px;color:var(--ink-3);">Activity unavailable.</div>';
    }
  }

  function closeMenus() {
    qsa("#notif-menu, #profile-menu").forEach((menu) => (menu.hidden = true));
    const notif = qs("#notif-btn");
    const profileBtn = qs("#profile-btn");
    if (notif) notif.setAttribute("aria-expanded", "false");
    if (profileBtn) profileBtn.setAttribute("aria-expanded", "false");
  }

  function bindMenus() {
    const notifBtn = qs("#notif-btn");
    const notifMenu = qs("#notif-menu");
    const profileBtn = qs("#profile-btn");
    const profileMenu = qs("#profile-menu");

    on(notifBtn, "click", async (event) => {
      event.stopPropagation();
      const willOpen = notifMenu.hidden;
      closeMenus();
      if (willOpen) {
        notifMenu.hidden = false;
        notifBtn.setAttribute("aria-expanded", "true");
        await hydrateNotifications();
        if (window.gsap && !prefersReducedMotion()) {
          window.gsap.fromTo(notifMenu, { opacity: 0, y: -6, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.2, ease: "power2.out" });
        }
      }
    });

    on(profileBtn, "click", (event) => {
      event.stopPropagation();
      const willOpen = profileMenu.hidden;
      closeMenus();
      profileMenu.hidden = !willOpen;
      profileBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
      if (willOpen && window.gsap && !prefersReducedMotion()) {
        window.gsap.fromTo(profileMenu, { opacity: 0, y: -6, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.2, ease: "power2.out" });
      }
    });

    document.addEventListener("click", (event) => {
      if (!event.target.closest("#notif-menu") && !event.target.closest("#profile-menu")) closeMenus();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenus();
      if (event.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)) {
        event.preventDefault();
        window.location.href = route("pages/projects.html") + "?focus=search";
      }
    });
  }

  function bindSidebar() {
    const sidebar = qs("#sidebar");
    if (!sidebar) return;
    let scrim = qs(".scrim");
    if (!scrim) {
      scrim = el("div", { class: "scrim", "data-sidebar-close": "" });
      document.body.appendChild(scrim);
    }

    const open = () => {
      sidebar.classList.add("is-open");
      scrim.classList.add("is-open");
    };
    const close = () => {
      sidebar.classList.remove("is-open");
      scrim.classList.remove("is-open");
    };

    qsa("[data-sidebar-open]").forEach((btn) => on(btn, "click", open));
    qsa("[data-sidebar-close]").forEach((btn) => on(btn, "click", close));
    on(scrim, "click", close);
    on(document, "keydown", (event) => {
      if (event.key === "Escape") close();
    });

    // On desktop, navigation links work normally; on mobile close first.
    qsa(".sidebar a").forEach((link) => {
      on(link, "click", () => close());
    });
  }

  function bindSearchJump() {
    qsa("[data-jump-search]").forEach((btn) => {
      on(btn, "click", () => {
        window.location.href = route("pages/projects.html") + "?focus=search";
      });
    });
  }

  async function checkPersistence() {
    try {
      const mode = await NS.db.ready();
      if (!mode.persistent && !sessionStorage.getItem("devnex.fallbackWarned")) {
        sessionStorage.setItem("devnex.fallbackWarned", "1");
        NS.dialog.warn(
          "IndexedDB is unavailable in this context, so projects are stored in localStorage. Serve the app over http:// for full persistence.",
          "Limited storage mode"
        );
      }
    } catch (err) {
      console.warn("[DEVNEX] storage init failed", err);
    }
  }

  const shell = {
    mount() {
      const page = document.body.dataset.page || "dashboard";
      const profile = NS.prefs.get("profile");
      const sidebar = qs("#sidebar");
      const topbar = qs("#topbar");

      if (sidebar) {
        sidebar.innerHTML = sidebarMarkup(page, profile);
        sidebar.setAttribute("aria-label", "Sidebar");
      }
      if (topbar) topbar.innerHTML = topbarMarkup(page, profile);

      NS.icons.refresh();
      bindSidebar();
      bindMenus();
      bindSearchJump();
      hydrateSidebar();
      checkPersistence();
      document.addEventListener("devnex:backend", hydrateSidebar);

      // Refresh profile info across the shell.
      NS.prefs.subscribe((key) => {
        if (key !== "profile") return;
        const next = NS.prefs.get("profile");
        qsa(".sidebar-user-name, .topbar-profile-name").forEach((node) => {
          if (node.classList.contains("topbar-profile-name")) node.textContent = next.name.split(" ")[0];
          else node.textContent = next.name;
        });
        qsa(".sidebar-user .avatar, .topbar-profile .avatar").forEach((node) => {
          node.textContent = NS.format.initials(next.name);
        });
      });
    },
    route,
    base,
    refresh: hydrateSidebar,
  };

  NS.shell = shell;
})();
