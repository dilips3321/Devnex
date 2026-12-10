/* DEVNEX — Lucide icon bridge */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});

  let scheduled = false;

  function run() {
    scheduled = false;
    if (!window.lucide || typeof window.lucide.createIcons !== "function") return;
    try {
      window.lucide.createIcons({
        attrs: { "stroke-width": 1.75, "aria-hidden": "true" },
      });
    } catch (err) {
      console.warn("[DEVNEX] icon refresh failed", err);
    }
  }

  function refresh(root) {
    // createIcons is idempotent and fast: replaced <i> nodes no longer match.
    // Batch synchronous renders into one pass.
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(run);
  }

  NS.icons = { refresh };
})();
