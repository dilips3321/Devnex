/* DEVNEX — Editor tabs */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { el } = NS.dom;

  class EditorTabs {
    constructor(root, handlers) {
      this.root = root;
      this.handlers = handlers || {};
      this.onWheel = (event) => {
        if (event.deltaY === 0) return;
        this.root.scrollLeft += event.deltaY;
      };
      this.root.addEventListener("wheel", this.onWheel, { passive: true });
    }

    render(tabs, activeId, dirtySet) {
      const fragment = document.createDocumentFragment();
      tabs.forEach((file) => {
        const lang = NS.languages.get(file.language);
        const isActive = file.id === activeId;
        const isDirty = dirtySet && dirtySet.has(file.id);
        const tab = el("div", {
          class: "editor-tab" + (isActive ? " is-active" : ""),
          role: "tab",
          tabindex: "0",
          "aria-selected": isActive ? "true" : "false",
          title: NS.tree.pathOf(this.handlers.project ? this.handlers.project() : { files: [] }, file) || file.name,
          dataset: { fileId: file.id },
        }, [
          el("span", {
            class: "editor-tab-icon",
            title: lang.name,
            "aria-label": lang.name,
            style: "color:" + (lang.color || ""),
            html: (NS.languages.iconSvg ? NS.languages.iconSvg(lang.id) : NS.dom.escapeHTML(lang.short || "")),
          }),
          el("span", { class: "editor-tab-name", text: file.name }),
          isDirty ? el("span", { class: "editor-tab-dirty", title: "Unsaved changes" }) : null,
          el("button", { class: "editor-tab-close", type: "button", "aria-label": "Close " + file.name, dataset: { close: file.id } }, [
            el("i", { "data-lucide": "x" }),
          ]),
        ]);

        tab.addEventListener("click", (event) => {
          if (event.target.closest("[data-close]")) return;
          if (this.handlers.onSelect) this.handlers.onSelect(file.id);
        });
        tab.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (this.handlers.onSelect) this.handlers.onSelect(file.id);
          }
        });
        tab.addEventListener("auxclick", (event) => {
          if (event.button === 1) {
            event.preventDefault();
            if (this.handlers.onClose) this.handlers.onClose(file.id);
          }
        });
        tab.querySelector("[data-close]").addEventListener("click", (event) => {
          event.stopPropagation();
          if (this.handlers.onClose) this.handlers.onClose(file.id);
        });
        fragment.appendChild(tab);
      });

      this.root.replaceChildren(fragment);
      NS.icons.refresh();
      const active = this.root.querySelector(".editor-tab.is-active");
      if (active) active.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    scrollToEnd() {
      this.root.scrollLeft = this.root.scrollWidth;
    }
  }

  NS.components = NS.components || {};
  NS.components.EditorTabs = EditorTabs;
})();
