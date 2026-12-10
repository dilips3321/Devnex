/* DEVNEX — Centralized theme management */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qsa } = NS.dom;

  function effective(pref) {
    if (pref === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return pref === "dark" ? "dark" : "light";
  }

  function paint(pref, source) {
    const resolved = effective(pref);
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePref = pref;
    root.style.colorScheme = resolved;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", resolved === "dark" ? "#0b0e10" : "#f5f3ee");

    qsa("[data-theme-toggle]").forEach((button) => {
      const icon = button.querySelector("[data-lucide]");
      if (icon) {
        const next = resolved === "dark" ? "sun" : "moon";
        icon.setAttribute("data-lucide", next);
      }
      button.setAttribute("aria-label", resolved === "dark" ? "Switch to light theme" : "Switch to dark theme");
      button.setAttribute("title", resolved === "dark" ? "Light theme" : "Dark theme");
    });
    NS.icons.refresh();

    document.dispatchEvent(new CustomEvent("devnex:theme", { detail: { theme: resolved, pref, source: source || "user" } }));
    return resolved;
  }

  function setTheme(pref, source) {
    const value = ["light", "dark", "system"].includes(pref) ? pref : "dark";
    NS.prefs.set("theme", value);
    paint(value, source);
    qsa("[data-theme-option]").forEach((card) => {
      const active = card.getAttribute("data-theme-option") === value;
      card.classList.toggle("is-active", active);
      card.setAttribute("aria-pressed", active ? "true" : "false");
    });
    return value;
  }

  function toggle() {
    const current = effective(NS.prefs.get("theme"));
    return setTheme(current === "dark" ? "light" : "dark", "toggle");
  }

  const theme = {
    init() {
      paint(NS.prefs.get("theme"), "init");
    },
    set: setTheme,
    toggle,
    resolved: () => effective(NS.prefs.get("theme")),
    effective,
  };

  NS.theme = theme;

  // Bind theme toggles globally (delegated so injected headers work too).
  document.addEventListener("click", (event) => {
    const toggleBtn = event.target.closest("[data-theme-toggle]");
    if (toggleBtn) {
      event.preventDefault();
      theme.toggle();
    }
  });

  // React to system changes and settings changes from other views.
  document.addEventListener("devnex:theme", (event) => {
    if (event.detail && event.detail.source === "system") {
      theme.init();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => theme.init());
  } else {
    theme.init();
  }
})();
