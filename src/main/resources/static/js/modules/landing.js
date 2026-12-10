/* DEVNEX — Landing page behaviour */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { qs, qsa, el } = NS.dom;

  const MODE_LABEL = {
    web: "Sandboxed iframe",
    typescript: "TypeScript compiler",
    python: "Pyodide (WASM)",
    sql: "SQLite (WASM)",
    remote: "Piston / Judge0",
  };

  function runtimeLabel(lang) {
    return MODE_LABEL[lang.mode] || lang.engine || "Remote runtime";
  }

  function populateMarquee() {
    const track = qs("#marquee-track");
    if (!track) return;
    const items = NS.languages.all;
    const build = () =>
      items
        .map(
          (lang) =>
            '<span class="marquee-item"><i style="background:' +
            lang.color +
            '"></i>' +
            NS.dom.escapeHTML(lang.name) +
            "</span>"
        )
        .join("");
    track.innerHTML = build() + build();
  }

  function populateRuntimes() {
    const rows = qs("#runtime-rows");
    if (!rows) return;
    rows.innerHTML = NS.languages.all
      .map((lang) => {
        const local = lang.mode !== "remote";
        return (
          '<div class="runtime-table-row">' +
          '<span class="rt-lang"><i class="rt-dot" style="background:' +
          lang.color +
          '"></i>' +
          NS.dom.escapeHTML(lang.name) +
          "</span>" +
          '<span class="rt-engine">' +
          NS.dom.escapeHTML(runtimeLabel(lang)) +
          "</span>" +
          '<span class="rt-where"><i data-lucide="' +
          (local ? "cpu" : "cloud") +
          '"></i>' +
          (local ? "In your browser" : "Remote service") +
          "</span>" +
          '<span class="badge ' +
          (local ? "badge-support" : "badge-warn") +
          '">' +
          (local ? "Local" : "Network") +
          "</span>" +
          "</div>"
        );
      })
      .join("");
    NS.icons.refresh();
  }

  function bindNav() {
    const nav = qs(".landing-nav");
    const toggle = qs("[data-nav-toggle]");
    const menu = qs("#landing-mobile-menu");

    const close = () => {
      if (!menu) return;
      menu.classList.remove("is-open");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    };

    if (toggle && menu) {
      toggle.addEventListener("click", (event) => {
        event.stopPropagation();
        const open = !menu.classList.contains("is-open");
        menu.classList.toggle("is-open", open);
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        const icon = toggle.querySelector("[data-lucide]");
        if (icon) icon.setAttribute("data-lucide", open ? "x" : "menu");
        NS.icons.refresh();
      });
      menu.addEventListener("click", (event) => {
        if (event.target.closest("a")) close();
      });
      document.addEventListener("click", (event) => {
        if (!event.target.closest("#landing-mobile-menu") && !event.target.closest("[data-nav-toggle]")) close();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") close();
      });
    }

    // Smooth in-page anchors without hijacking the URL.
    qsa('a[href^="#"]').forEach((link) => {
      link.addEventListener("click", (event) => {
        const id = link.getAttribute("href");
        if (!id || id === "#") return;
        const target = qs(id);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: NS.dom.prefersReducedMotion() ? "auto" : "smooth", block: "start" });
        close();
      });
    });

    if (nav) {
      const update = () => nav.classList.toggle("is-scrolled", window.scrollY > 8);
      update();
      window.addEventListener("scroll", update, { passive: true });
    }
  }

  function hydrateCounts() {
    const mapped = [
      ["[data-count='languages']", NS.languages.all.length],
      ["[data-count='local']", NS.languages.all.filter((lang) => lang.mode !== "remote").length],
      ["[data-count='installs']", 0],
    ];
    mapped.forEach(([selector, value]) => {
      qsa(selector).forEach((node) => (node.textContent = String(value)));
    });
    const year = qs("#footer-year");
    if (year) year.textContent = String(new Date().getFullYear());
  }

  function init() {
    NS.theme.init();
    NS.anim.scrollNav();
    populateMarquee();
    populateRuntimes();
    hydrateCounts();
    bindNav();
    NS.anim.stagger(".hero-copy > *", { y: 16, stagger: 0.07, delay: 0.08 });
    NS.anim.stagger(".hero-visual", { y: 22, delay: 0.2 });
    NS.anim.revealOnScroll("[data-reveal]");
    NS.icons.refresh();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
