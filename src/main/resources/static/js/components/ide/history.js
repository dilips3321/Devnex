/* DEVNEX — Execution history side panel */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { el, qs } = NS.dom;

  class HistoryList {
    constructor(container, handlers) {
      this.container = container;
      this.handlers = handlers || {};
      this.load();
    }

    async load() {
      if (!this.container) return;
      try {
        const runs = await NS.db.listExecutions(30);
        this.container.replaceChildren();
        if (!runs.length) {
          this.container.appendChild(
            el("div", { class: "history-empty", text: "No executions yet. Run a file and the result will be stored locally." })
          );
          return;
        }
        runs.forEach((run) => {
          const lang = NS.languages.get(run.language);
          const button = el("button", { class: "history-item", type: "button", title: "View execution" }, [
            el("div", { class: "history-item-top" }, [
              el("span", { class: "hi-lang", style: "color:" + lang.color, html: (NS.languages.iconSvg ? NS.languages.iconSvg(lang.id) : NS.dom.escapeHTML(lang.short || "")), title: lang.name }),
              el("span", { text: run.fileName || lang.name }),
              el("span", { class: "hi-status " + (run.status === "success" ? "ok" : "fail"), text: run.status === "success" ? "OK" : run.status === "cancelled" ? "STOP" : "ERR" }),
            ]),
            el("div", { class: "history-item-preview", text: (run.outputPreview || run.output || "No output").split("\n")[0] }),
            el("div", { class: "history-item-top", style: "margin-top:4px;" }, [
              el("span", { text: NS.format.relative(run.timestamp) }),
              el("span", { style: "margin-left:auto;", text: NS.format.duration(run.duration) }),
            ]),
          ]);
          button.addEventListener("click", () => {
            if (this.handlers.onSelect) this.handlers.onSelect(run);
          });
          this.container.appendChild(button);
        });
        NS.icons.refresh();
      } catch (err) {
        this.container.replaceChildren(el("div", { class: "history-empty", text: "History is unavailable." }));
      }
    }
  }

  NS.components = NS.components || {};
  NS.components.HistoryList = HistoryList;
})();
