/* DEVNEX — Toasts & modal dialogs (promise based) */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { el, escapeHTML, prefersReducedMotion } = NS.dom;

  let toastStack = null;
  let openModals = 0;

  function ensureToastStack() {
    if (!toastStack || !document.body.contains(toastStack)) {
      toastStack = el("div", { class: "toast-stack", role: "status", "aria-live": "polite" });
      document.body.appendChild(toastStack);
    }
    return toastStack;
  }

  const TOAST_ICONS = {
    success: "check",
    error: "alert-circle",
    warn: "alert-triangle",
    info: "info",
  };

  const TOAST_TITLES = {
    success: "Done",
    error: "Something went wrong",
    warn: "Heads up",
    info: "Notice",
  };

  function toast(options) {
    const opts = typeof options === "string" ? { message: options } : Object.assign({}, options);
    const type = opts.type || "info";
    const stack = ensureToastStack();

    while (stack.children.length >= 4) {
      stack.firstElementChild.remove();
    }

    const node = el("div", { class: "toast toast-" + type, role: type === "error" ? "alert" : "status" }, [
      el("div", { class: "toast-icon" }, [el("i", { "data-lucide": TOAST_ICONS[type] || "info" })]),
      el("div", { class: "toast-body" }, [
        el("div", { class: "toast-title", text: opts.title || TOAST_TITLES[type] }),
        opts.message ? el("div", { class: "toast-msg", text: opts.message }) : null,
      ]),
      el("button", { class: "toast-close", type: "button", "aria-label": "Dismiss notification" }, [
        el("i", { "data-lucide": "x" }),
      ]),
    ]);

    stack.appendChild(node);
    NS.icons.refresh();

    if (window.gsap && !prefersReducedMotion()) {
      window.gsap.fromTo(
        node,
        { opacity: 0, y: 14, scale: 0.98 },
        { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: "power3.out" }
      );
    }

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      const remove = () => node.remove();
      if (window.gsap && !prefersReducedMotion()) {
        window.gsap.to(node, { opacity: 0, x: 16, duration: 0.24, ease: "power2.in", onComplete: remove });
      } else {
        remove();
      }
    };

    node.querySelector(".toast-close").addEventListener("click", dismiss);
    let timer = null;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(dismiss, opts.duration || 4200);
    };
    node.addEventListener("mouseenter", () => clearTimeout(timer));
    node.addEventListener("mouseleave", arm);
    arm();
    return dismiss;
  }

  function focusable(root) {
    return Array.from(
      root.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((node) => node.offsetParent !== null);
  }

  function openModal(options) {
    const opts = options || {};
    const previousFocus = document.activeElement;
    const overlay = el("div", { class: "modal-overlay", role: "presentation" });
    const modal = el("div", {
      class: "modal" + (opts.wide ? " modal-wide" : ""),
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "devnex-modal-title",
    });

    const head = el("div", { class: "modal-head" }, [
      el("div", {}, [
        opts.icon ? el("div", { class: "modal-icon" + (opts.danger ? " danger" : "") }, [el("i", { "data-lucide": opts.icon })]) : null,
        el("h2", { id: "devnex-modal-title", text: opts.title || "Dialog" }),
        opts.description ? el("p", { text: opts.description }) : null,
      ]),
      el("button", { class: "modal-close", type: "button", "aria-label": "Close dialog" }, [el("i", { "data-lucide": "x" })]),
    ]);

    const body = el("div", { class: "modal-body" });
    if (opts.body) body.appendChild(opts.body);
    if (opts.bodyHTML) body.innerHTML = opts.bodyHTML;

    const footer = el("div", { class: "modal-foot" });
    modal.append(head, body, footer);
    if (opts.footer) footer.appendChild(opts.footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    NS.icons.refresh();
    openModals += 1;

    let closed = false;
    const close = (value) => {
      if (closed) return;
      closed = true;
      openModals = Math.max(0, openModals - 1);
      const finish = () => {
        overlay.remove();
        if (document.body.style.overflow === "hidden" && openModals === 0) {
          document.body.style.overflow = "";
        }
        if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
      };
      if (window.gsap && !prefersReducedMotion()) {
        window.gsap.to(overlay, { opacity: 0, duration: 0.18, ease: "power2.in" });
        window.gsap.to(modal, { opacity: 0, y: 12, scale: 0.985, duration: 0.18, ease: "power2.in", onComplete: finish });
      } else {
        finish();
      }
      overlay.dataset.closed = "true";
      if (typeof opts.onClose === "function") opts.onClose(value);
    };

    head.querySelector(".modal-close").addEventListener("click", () => close(null));
    overlay.addEventListener("mousedown", (event) => {
      if (event.target === overlay && !opts.static) close(null);
    });

    document.addEventListener(
      "keydown",
      function onKey(event) {
        if (overlay.dataset.closed === "true") {
          document.removeEventListener("keydown", onKey);
          return;
        }
        if (event.key === "Escape" && !opts.static) {
          event.preventDefault();
          close(null);
          document.removeEventListener("keydown", onKey);
          return;
        }
        if (event.key === "Tab") {
          const items = focusable(modal);
          if (!items.length) return;
          const first = items[0];
          const last = items[items.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      },
      true
    );

    document.body.style.overflow = "hidden";

    if (window.gsap && !prefersReducedMotion()) {
      window.gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "power1.out" });
      window.gsap.fromTo(
        modal,
        { opacity: 0, y: 18, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: "power3.out" }
      );
    }

    const initial = opts.initialFocus || focusable(modal)[0];
    if (initial) setTimeout(() => initial.focus({ preventScroll: true }), 30);

    return { overlay, modal, body, footer, close };
  }

  function confirmDialog(options) {
    const opts = typeof options === "string" ? { message: options } : Object.assign({}, options);
    return new Promise((resolve) => {
      let resolved = false;
      const settle = (value) => {
        if (resolved) return;
        resolved = true;
        resolve(value);
      };
      const handle = openModal({
        title: opts.title || "Are you sure?",
        description: opts.message || "",
        icon: opts.icon || (opts.danger ? "alert-triangle" : "help-circle"),
        danger: opts.danger,
        bodyHTML: opts.bodyHTML || "",
        onClose: () => settle(false),
      });

      const cancel = el("button", { class: "btn", type: "button", text: opts.cancelText || "Cancel" });
      const okay = el(
        "button",
        {
          class: "btn " + (opts.danger ? "btn-danger" : "btn-primary"),
          type: "button",
          text: opts.confirmText || "Confirm",
        },
        []
      );
      cancel.addEventListener("click", () => {
        settle(false);
        handle.close(false);
      });
      okay.addEventListener("click", () => {
        settle(true);
        handle.close(true);
      });
      handle.footer.append(cancel, okay);
      NS.icons.refresh();
      setTimeout(() => okay.focus(), 40);
    });
  }

  function promptDialog(options) {
    const opts = Object.assign({ title: "Enter a value", label: "Value", value: "", confirmText: "Save" }, options);
    return new Promise((resolve) => {
      let resolved = false;
      const settle = (value) => {
        if (resolved) return;
        resolved = true;
        resolve(value);
      };

      const input = el("input", {
        class: "input",
        type: opts.type || "text",
        value: opts.value || "",
        placeholder: opts.placeholder || "",
        autocomplete: "off",
        spellcheck: "false",
      });
      const error = el("div", { class: "field-error", hidden: true });
      const field = el("div", { class: "field" }, [
        el("label", { class: "field-label", text: opts.label }),
        input,
        opts.hint ? el("div", { class: "field-hint", text: opts.hint }) : null,
        error,
      ]);

      const handle = openModal({
        title: opts.title,
        description: opts.description || "",
        icon: opts.icon || "pencil",
        body: field,
        onClose: () => settle(null),
      });

      const cancel = el("button", { class: "btn", type: "button", text: "Cancel" });
      const submit = el("button", { class: "btn btn-primary", type: "submit", text: opts.confirmText });
      // Footer buttons live outside the form; wire submit manually.
      handle.footer.append(cancel, submit);
      NS.icons.refresh();

      function attempt() {
        const value = input.value.trim();
        if (!value) {
          error.textContent = "This field is required.";
          error.hidden = false;
          input.focus();
          return;
        }
        if (typeof opts.validate === "function") {
          const message = opts.validate(value);
          if (message) {
            error.textContent = message;
            error.hidden = false;
            input.focus();
            return;
          }
        }
        settle(value);
        handle.close(value);
      }

      input.addEventListener("input", () => {
        error.hidden = true;
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          attempt();
        }
      });
      submit.addEventListener("click", attempt);
      cancel.addEventListener("click", () => {
        settle(null);
        handle.close(null);
      });
      setTimeout(() => {
        input.focus();
        if (opts.select !== false) {
          const dot = input.value.lastIndexOf(".");
          if (opts.selectExtension && dot > 0) input.setSelectionRange(0, dot);
          else input.select();
        }
      }, 40);
    });
  }

  NS.dialog = {
    toast,
    open: openModal,
    confirm: confirmDialog,
    prompt: promptDialog,
    success(message, title) {
      return toast({ type: "success", message, title });
    },
    error(message, title) {
      return toast({ type: "error", message, title, duration: 6000 });
    },
    warn(message, title) {
      return toast({ type: "warn", message, title, duration: 5500 });
    },
    info(message, title) {
      return toast({ type: "info", message, title });
    },
  };
  NS.toast = toast;
})();
