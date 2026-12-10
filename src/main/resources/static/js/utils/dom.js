/* DEVNEX — DOM helpers */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});

  const dom = {
    qs(sel, root) {
      return (root || document).querySelector(sel);
    },
    qsa(sel, root) {
      return Array.from((root || document).querySelectorAll(sel));
    },
    on(target, type, handler, opts) {
      if (!target) return () => {};
      target.addEventListener(type, handler, opts);
      return () => target.removeEventListener(type, handler, opts);
    },
    delegate(root, type, selector, handler) {
      if (!root) return () => {};
      const fn = (event) => {
        const match = event.target.closest(selector);
        if (match && root.contains(match)) handler(event, match);
      };
      root.addEventListener(type, fn);
      return () => root.removeEventListener(type, fn);
    },
    el(tag, attrs, children) {
      const node = document.createElement(tag);
      if (attrs) {
        Object.keys(attrs).forEach((key) => {
          const value = attrs[key];
          if (value === undefined || value === null || value === false) return;
          if (key === "class") node.className = value;
          else if (key === "text") node.textContent = value;
          else if (key === "html") node.innerHTML = value;
          else if (key === "dataset") Object.assign(node.dataset, value);
          else if (key.startsWith("on") && typeof value === "function") {
            node.addEventListener(key.slice(2).toLowerCase(), value);
          } else if (value === true) node.setAttribute(key, "");
          else node.setAttribute(key, value);
        });
      }
      const list = children == null ? [] : Array.isArray(children) ? children : [children];
      list.forEach((child) => {
        if (child == null) return;
        node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
      });
      return node;
    },
    escapeHTML(value) {
      return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },
    debounce(fn, wait) {
      let timer = null;
      const debounced = function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), wait);
      };
      debounced.cancel = () => clearTimeout(timer);
      debounced.flush = (...args) => {
        clearTimeout(timer);
        fn(...args);
      };
      return debounced;
    },
    throttle(fn, wait) {
      let last = 0;
      let timer = null;
      return function (...args) {
        const now = Date.now();
        const remaining = wait - (now - last);
        if (remaining <= 0) {
          clearTimeout(timer);
          timer = null;
          last = now;
          fn.apply(this, args);
        } else if (!timer) {
          timer = setTimeout(() => {
            last = Date.now();
            timer = null;
            fn.apply(this, args);
          }, remaining);
        }
      };
    },
    clamp(value, min, max) {
      return Math.min(max, Math.max(min, value));
    },
    uid(prefix) {
      const rand = Math.random().toString(36).slice(2, 9);
      return (prefix || "id") + "_" + Date.now().toString(36) + rand;
    },
    copy(text) {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text);
      }
      return new Promise((resolve, reject) => {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        try {
          document.execCommand("copy");
          resolve();
        } catch (err) {
          reject(err);
        } finally {
          area.remove();
        }
      });
    },
    download(blob, filename) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    },
    sleep(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    },
    basePath() {
      return /\/pages\//.test(window.location.pathname) ? "../" : "";
    },
    pageName() {
      const file = window.location.pathname.split("/").pop() || "index.html";
      return file.replace(/\.html$/, "") || "index";
    },
    prefersReducedMotion() {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    },
    isMobile() {
      return window.matchMedia("(max-width: 820px)").matches;
    },
  };

  NS.dom = dom;
  NS.$ = dom.qs;
  NS.$$ = dom.qsa;
})();
