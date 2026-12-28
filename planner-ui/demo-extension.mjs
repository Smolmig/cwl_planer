// Demo extension for the preview and tests (not a product module, excluded from builds like the whole planner-ui folder).
// Shows the minimal contract: register, render only into the container, use tokens, return a cleanup.
import { installRegistry } from "./extensions.mjs";
const registry = installRegistry(window);
registry.register({
  id: "demo-ext", label: "Demo-Erweiterung", badge: "TEST", icon: "flag", roles: ["owner", "editor", "viewer"],
  mount(container, ctx) {
    const el = (tag, props = {}, text = "") => Object.assign(document.createElement(tag), props, text ? { textContent: text } : {});
    const box = el("div", { className: "pl-surface" });
    const info = el("p", { className: "pl-muted" }, "Rolle: " + ctx.role + " · Clan: " + (ctx.clanTag || "–") + " · Darstellung: " + ctx.theme.resolved);
    info.setAttribute("data-key", "demo-ext-info");
    const button = el("button", { className: "pl-btn", type: "button" }, "Hinweis zeigen");
    button.setAttribute("data-key", "demo-ext-toast");
    button.addEventListener("click", () => ctx.toast("Hinweis der Erweiterung"));
    box.append(el("h2", {}, "Demo-Erweiterung"), info, button);
    container.append(box);
    window.__demoExtMounted = (window.__demoExtMounted || 0) + 1;
    return () => { window.__demoExtCleaned = (window.__demoExtCleaned || 0) + 1; };
  },
});
