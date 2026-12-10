/* DEVNEX — Formatting helpers */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});

  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const dtf = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
  const timef = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
  const dateTimef = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  function formatRelative(ts) {
    if (!ts) return "never";
    const diff = ts - Date.now();
    const abs = Math.abs(diff);
    if (abs < 45 * 1000) return "just now";
    const units = [
      ["year", 31536000000],
      ["month", 2592000000],
      ["week", 604800000],
      ["day", 86400000],
      ["hour", 3600000],
      ["minute", 60000],
    ];
    for (const [unit, ms] of units) {
      if (abs >= ms) return rtf.format(Math.round(diff / ms), unit);
    }
    return "just now";
  }

  const format = {
    relative: formatRelative,
    date(ts) {
      return ts ? dtf.format(new Date(ts)) : "—";
    },
    time(ts) {
      return ts ? timef.format(new Date(ts)) : "—";
    },
    dateTime(ts) {
      return ts ? dateTimef.format(new Date(ts)) : "—";
    },
    duration(ms) {
      if (ms == null || Number.isNaN(ms)) return "—";
      if (ms < 1000) return Math.max(1, Math.round(ms)) + " ms";
      if (ms < 60000) return (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + " s";
      const mins = Math.floor(ms / 60000);
      const secs = Math.round((ms % 60000) / 1000);
      return mins + "m " + secs + "s";
    },
    bytes(bytes) {
      if (!bytes) return "0 B";
      const units = ["B", "KB", "MB", "GB"];
      const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
      const value = bytes / Math.pow(1024, i);
      return (value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)) + " " + units[i];
    },
    number(n) {
      return new Intl.NumberFormat().format(n || 0);
    },
    initials(name) {
      const clean = String(name || "Developer").trim();
      const parts = clean.split(/\s+/).filter(Boolean);
      if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    },
    truncate(str, n) {
      const value = String(str || "");
      return value.length > n ? value.slice(0, n - 1) + "…" : value;
    },
    dateKey(ts) {
      const d = new Date(ts);
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    },
    dayLabel(ts) {
      return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(ts));
    },
    safeFilename(name) {
      return String(name || "project")
        .trim()
        .replace(/[\\/:*?"<>|]+/g, "-")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "") || "project";
    },
    pluralize(n, singular, plural) {
      return n + " " + (n === 1 ? singular : plural || singular + "s");
    },
    langLabel(id) {
      const lang = NS.languages ? NS.languages.get(id) : null;
      return lang ? lang.name : id;
    },
  };

  NS.format = format;
})();
