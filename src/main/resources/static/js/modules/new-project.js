/* DEVNEX — Shared "new project" dialog */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { el } = NS.dom;

  const blank = {
    id: "blank",
    name: "Blank project",
    description: "Start with an empty README",
    short: "BLANK",
    build: (name) => NS.templates.blank(name),
  };

  function options() {
    return NS.templates.list.concat([blank]);
  }

  function open(opts) {
    const settings = opts || {};
    return new Promise((resolve) => {
      let selected = settings.template || "web";
      const nameInput = el("input", {
        class: "input",
        type: "text",
        value: settings.name || "Untitled project",
        placeholder: "Project name",
        maxlength: "80",
        autocomplete: "off",
      });

      const grid = el("div", { class: "template-grid", role: "radiogroup", "aria-label": "Project template" });
      const buttons = new Map();

      const select = (id) => {
        selected = id;
        buttons.forEach((button, key) => {
          const active = key === id;
          button.classList.toggle("is-selected", active);
          button.setAttribute("aria-checked", active ? "true" : "false");
        });
      };

      options().forEach((template) => {
        const button = el("button", {
          class: "template-option",
          type: "button",
          role: "radio",
          "aria-checked": "false",
        }, [
          el("span", { class: "template-icon", text: template.short || template.name.slice(0, 3).toUpperCase() }),
          el("span", { class: "grow" }, [
            el("strong", { text: template.name }),
            el("small", { text: template.description }),
          ]),
        ]);
        button.addEventListener("click", () => select(template.id));
        buttons.set(template.id, button);
        grid.appendChild(button);
      });

      const body = el("div", { class: "stack", style: "gap:16px;" }, [
        el("div", { class: "field" }, [
          el("label", { class: "field-label", text: "Project name" }),
          nameInput,
          el("span", { class: "field-hint", text: "Stored locally in this browser. You can rename it later." }),
        ]),
        el("div", { class: "field" }, [
          el("span", { class: "field-label", text: "Template" }),
          grid,
        ]),
      ]);

      const handle = NS.dialog.open({
        title: "Create a project",
        description: "Pick a starting point. Templates include working example files.",
        icon: "folder-plus",
        wide: true,
        body,
      });

      const cancel = el("button", { class: "btn", type: "button", text: "Cancel" });
      const create = el("button", { class: "btn btn-primary", type: "button" }, [
        el("i", { "data-lucide": "plus" }),
        document.createTextNode("Create project"),
      ]);

      cancel.addEventListener("click", () => {
        handle.close();
        resolve(null);
      });

      create.addEventListener("click", async () => {
        const name = nameInput.value.trim() || "Untitled project";
        const template = options().find((item) => item.id === selected) || options()[0];
        create.classList.add("is-loading");
        try {
          const signedIn = !!(NS.auth && NS.auth.isSignedIn && NS.auth.isSignedIn());
          const project = template.build(name);
          if (settings.description) project.description = settings.description;
          if (!signedIn) {
            try { sessionStorage.setItem("devnex.guestProject", JSON.stringify(project)); } catch (_) {}
            handle.close();
            NS.dialog.info("Opening a temporary project. Sign in to save it to your account.", "Guest mode");
            window.location.href = "../pages/ide.html?guest=1";
            resolve(project);
            return;
          }
          await NS.db.putProject(project);
          NS.prefs.set("lastProject", project.id);
          handle.close();
          NS.dialog.success("Created '" + project.name + "'.", "Project ready");
          resolve(project);
        } catch (err) {
          create.classList.remove("is-loading");
          NS.dialog.error("Could not create the project: " + err.message);
        }
      });

      nameInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          create.click();
        }
      });

      handle.footer.append(cancel, create);
      select(selected);
      NS.icons.refresh();
      setTimeout(() => {
        nameInput.focus();
        nameInput.select();
      }, 40);
    });
  }

  NS.newProject = { open };
})();
