// GENERIERT aus planner-ui/components/legacy-panels.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
// CWL-Archiv (Gruppen-Saisons): the SAME view function as the existing page (cwl-group-archive.mjs),
// created a second time into a container of the shell (source.embed). Temporary: the archive becomes native like the season page (Paket 18e). One calculation and one data path; the shell supplies frame, tabs,
// buttons and the styling bridge (`.pl-lp` in components.css). The containers are persistent so a shell re-render keeps state and focus.
import { h } from "./shell-dom.mjs?v=1.74.0";

let archive = null;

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
export function resetPanels() { archive?.instance?.destroy?.(); archive = null; }
