// GENERIERT aus planner-ui/views/kader.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
import { h } from "./shell-dom.mjs?v=1.74.0";
import { surface, list, row, chip, check, segmented, field, banner, emptyState, button } from "./shell-c-ui.mjs?v=1.74.0";
import { can } from "./shell-permissions.mjs?v=1.74.0";
import { participants } from "./shell-plan-adapter.mjs?v=1.74.0";
import { draftBanner } from "./shell-c-save-status.mjs?v=1.74.0";

// Cloud profiles mark left players; the existing app locks their switches, so does the shell.
const former = m => m.cocSyncState === "former";
export function renderKader(ctx) {
  const { state } = ctx;
  const page = h("div", { class: "pl-page" });
  if (!state.clan) return page.appendChild(emptyState({ title: "Noch kein Clan", message: "Lade zuerst einen Clan über seinen Tag.", action: button("Clan wählen", { onClick: () => ctx.navigate("plan"), variant: "primary" }) })) && page;
  const editable = can(state.role, "kaderEdit");
  const q = state.kader.query.trim().toLowerCase();
  const rows = state.members.filter(m => (!q || m.name.toLowerCase().includes(q) || m.playerTag.toLowerCase().includes(q)) &&
    (state.kader.filter === "all" || (state.kader.filter === "in" ? m.participating : !m.participating)));
  page.append(h("div", { class: "pl-pagehead" }, h("div", {}, h("span", { class: "pl-eyebrow", text: "Kader" }), h("h1", { text: "Kader" }),
    h("p", { class: "pl-sub", text: `${participants(state.members).length} von ${state.members.length} im Plan` })), h("div", { class: "pl-actions" }, ctx.helpButton("kader"))));
  page.append(...[draftBanner(ctx)].filter(Boolean));
  if (!editable) page.append(banner({ title: "Nur lesen", text: "Den Kader ändern Vize und Eigentümer.", tone: "info", iconName: "lock" }));
  const tools = h("div", { class: "pl-searchbar" },
    field({ label: "Spieler suchen", id: "kader-q", value: state.kader.query, placeholder: "Name oder Tag", key: "kader-q", onInput: v => ctx.set(s => ({ kader: { ...s.kader, query: v } })) }),
    h("div", { class: "pl-field" }, h("span", { class: "pl-label", text: "Anzeigen" }), segmented([{ value: "all", label: "Alle" }, { value: "in", label: "Dabei" }, { value: "out", label: "Nicht dabei" }], state.kader.filter, v => ctx.set(s => ({ kader: { ...s.kader, filter: v } })), { label: "Filter", key: "kader-f" })));
  const items = rows.map(m => h("div", { class: "pl-member" },
    h("span", { class: "pl-row-main" }, h("span", { class: "pl-row-title", text: m.name }),
      h("span", { class: "pl-row-sub" }, `RH${m.townHall ?? "?"} · ${m.playerTag}`)),
    h("span", { class: "pl-ctl" }, m.fixed && m.participating ? chip("Fix", "gold") : null,
      check("Dabei", m.participating, v => ctx.updateMember(m.id, { participating: v }), { disabled: !editable || former(m), key: "in:" + m.id, ariaLabel: `${m.name}: dabei` }),
      ctx.source.memberDetail ? button("Details", { variant: "quiet", key: "detail:" + m.id, onClick: () => ctx.openMemberDetail(m.id), title: `Details zu ${m.name}` }) : null,
      check("Fix", m.fixed, v => ctx.updateMember(m.id, { fixed: v }), { disabled: !editable || former(m), key: "fix:" + m.id, ariaLabel: `${m.name}: fix gesetzt` }))));
  if (ctx.source.host) page.append(surface({ flush: true, title: "Mitglieder verwalten" }, list([row({ title: "Hinzufügen, Importieren, Löschen", sub: "Mitglieder hinzufügen oder importieren, Reihenfolge, Mehrfachauswahl und Entfernen in der bestehenden Mitgliederansicht", lead: "tools", chevron: true, onClick: () => ctx.navigate("kader", "alle"), key: "kader-all" })])));
  page.append(surface({}, tools), surface({ flush: true, title: `${rows.length} Spieler` }, rows.length ? list(items) : h("p", { class: "pl-muted", style: "padding:14px", text: "Kein Spieler entspricht dem Filter." })));
  return page;
}
