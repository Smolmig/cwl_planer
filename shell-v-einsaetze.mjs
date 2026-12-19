// GENERIERT aus planner-ui/views/einsaetze.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
import { h } from "./shell-dom.mjs?v=1.74.0";
import { surface, list, chip, meter, field, emptyState, button, lockedPanel } from "./shell-c-ui.mjs?v=1.74.0";
import { planModel } from "./shell-v-plan.mjs?v=1.74.0";
import { participants } from "./shell-plan-adapter.mjs?v=1.74.0";

export function renderEinsaetze(ctx) {
  const { state } = ctx;
  const page = h("div", { class: "pl-page" });
  page.append(h("div", { class: "pl-pagehead" }, h("div", {}, h("span", { class: "pl-eyebrow", text: "Einsätze" }), h("h1", { text: "Einsatzverteilung" }),
    h("p", { class: "pl-sub", text: "Wie oft jeder Spieler spielt und noch eingeplant ist." })), h("div", { class: "pl-actions" }, ctx.helpButton("einsaetze"))));
  if (!state.clan) { page.append(emptyState({ title: "Noch kein Clan", message: "Lade zuerst einen Clan über seinen Tag.", action: button("Clan wählen", { onClick: () => ctx.navigate("plan"), variant: "primary" }) })); return page; }
  const plan = planModel(state), days = state.days ?? 7;
  if (plan.status !== "ok") { page.append(lockedPanel({ title: "Noch keine Verteilung", reason: "Die Verteilung erscheint, sobald die offizielle CWL-Größe bestätigt ist." })); return page; }
  const part = participants(state.members);
  const total = id => plan.days.filter(d => d.lineup.includes(id)).length;
  const played = id => plan.days.filter(d => d.locked && d.lineup.includes(id)).length;
  // Fixed players play every day by design and are excluded from the fairness spread.
  const totals = part.filter(m => !m.fixed).map(m => total(m.id));
  const spread = totals.length ? Math.max(...totals) - Math.min(...totals) : 0;
  const q = state.einsaetze.query.trim().toLowerCase();
  const rows = part.filter(m => !q || m.name.toLowerCase().includes(q));
  page.append(surface({ title: "Fairness", actions: chip(spread <= 1 ? "sehr fair" : spread === 2 ? "fair" : "ungleich", spread <= 1 ? "good" : spread === 2 ? "gold" : "warn") },
    h("p", { class: "pl-muted", text: `Unterschied: ${spread} Einsatz${spread === 1 ? "" : "e"} zwischen meisten und wenigsten.` }),
    h("div", { style: "margin-top:12px" }, field({ label: "Spieler suchen", id: "ein-q", value: state.einsaetze.query, placeholder: "Name", key: "ein-q", onInput: v => ctx.set(s => ({ einsaetze: { ...s.einsaetze, query: v } })) }))));
  page.append(surface({ flush: true, title: `${rows.length} Spieler` }, list(rows.map(m => {
    const t = total(m.id), p = played(m.id);
    return h("div", { class: "pl-fair" }, h("div", { class: "pl-fair-top" }, h("span", { class: "pl-row-title", text: m.name }), h("span", { class: "pl-num pl-muted", text: `${p} gespielt · ${t - p} geplant · ${t}/${days}` })), meter(t / days));
  }))));
  return page;
}
