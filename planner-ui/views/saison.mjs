// CWL-Saison (Plan → CWL aktuell): group table, rounds and clan of the running or last CWL. The view functions are those of the existing
// page (see components/legacy-panels.mjs); without a connected clan the module itself says so.
import { h } from "../dom.mjs";
import { surface, button, emptyState } from "../components/ui.mjs";
import { seasonPanel } from "../components/legacy-panels.mjs";

export function renderSaison(ctx) {
  const page = h("div", { class: "pl-page" });
  page.append(h("div", { class: "pl-pagehead" }, h("div", {}, h("span", { class: "pl-eyebrow", text: "Clan War League" }), h("h1", { text: "CWL-Saison" }), h("p", { class: "pl-sub", text: "Gruppe, Runden und Clan der laufenden oder letzten CWL." })),
    h("div", { class: "pl-actions" }, button("‹ Zurück zum Plan", { variant: "quiet", onClick: () => ctx.navigate("plan"), key: "season-back" }))));
  const panel = seasonPanel(ctx);
  page.append(panel ? surface({}, panel) : surface({}, emptyState({ title: "Gerade nicht verfügbar", message: "Die Saisonansicht steht hier nicht zur Verfügung.", iconName: "alert" })));
  return page;
}
