// GENERIERT aus planner-ui/components/legacy-panels.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
// CWL-Saison and CWL-Archiv (Gruppen-Saisons): the SAME view functions as the existing page (cwl-season-view.mjs, cwl-group-archive.mjs),
// created a second time into containers of the shell (source.embed). One calculation and one data path; the shell supplies frame, tabs,
// buttons and the styling bridge (`.pl-lp` in components.css). The containers are persistent so a shell re-render keeps state and focus.
import { h } from "./shell-dom.mjs?v=1.74.0";

const SEASON_TABS = [["group", "Gruppe"], ["rounds", "Runden"], ["players", "Clan"]];
let season = null, archive = null;

/** Persistent container with the season panel (caption, refresh, tabs, content), or null when the existing module is not there. */
export function seasonPanel(ctx) {
  const embed = ctx.source.embed?.season;
  if (!embed) return null;
  if (!season || season.source !== ctx.source) {
    season?.instance?.destroy?.();
    const caption = h("p", { class: "statusline", role: "status", "aria-live": "polite", "data-key": "season-caption" });
    const tabs = SEASON_TABS.map(([key, label]) => h("button", { type: "button", role: "tab", "data-season-tab": key, "aria-selected": key === "rounds" ? "true" : "false", tabindex: key === "rounds" ? "0" : "-1", "data-key": "season-tab:" + key, text: label }));
    const switcher = h("div", { class: "pl-lp-tabs", role: "tablist", "aria-label": "Saisonansichten" }, tabs);
    const refresh = h("button", { type: "button", "data-key": "season-refresh", text: "↻ CWL-Daten aktualisieren" });
    const host = h("div", { role: "region", "aria-live": "polite", "aria-label": "CWL-Saisondaten", "data-key": "season-content" });
    const root = h("div", { class: "pl-lp", "data-key": "season-panel" }, caption, h("div", { class: "pl-actions", style: "margin:8px 0 12px" }, refresh), switcher, host);
    const instance = embed({ host, caption, switcher, refresh });
    if (!instance) return null;
    season = { root, source: ctx.source, instance };
  }
  season.instance.render();
  return season.root;
}

/** Persistent container with the archive of past CWL seasons (group tables, own line-ups, saved plans), or null when the module is not there. */
export function archivePanel(ctx) {
  const embed = ctx.source.embed?.archive;
  if (!embed) return null;
  if (!archive || archive.source !== ctx.source) {
    archive?.instance?.destroy?.();
    const refresh = h("button", { type: "button", "data-key": "archive-refresh", text: "Mit Clash abgleichen" });
    const host = h("div", { "aria-live": "polite", "data-key": "archive-content" });
    const root = h("div", { class: "pl-lp", "data-key": "archive-panel" }, h("div", { class: "pl-actions", style: "margin:0 0 12px" }, refresh), host);
    const instance = embed({ host, refresh, isActive: () => root.isConnected });
    if (!instance) return null;
    archive = { root, source: ctx.source, instance };
  }
  archive.instance.open();
  return archive.root;
}

/** Test and shutdown helper: forget both instances (new ones are mounted on the next visit). */
export function resetPanels() { season?.instance?.destroy?.(); archive?.instance?.destroy?.(); season = null; archive = null; }
