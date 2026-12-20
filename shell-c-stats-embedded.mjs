// GENERIERT aus planner-ui/components/stats-embedded.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
// Vergleich, Verlauf & Kriegsarchiv and Ranked: the SAME panels as the existing statistics module (cwl-stats-workspace.mjs, cwl-ranked-view.mjs),
// mounted a second time into a container owned by the shell. One calculation, one read model; the shell only supplies the frame (tabs, back, state)
// and the styling bridge (`.pl-sxembed` maps the old colour tokens onto the Obsidian tokens, see components.css).
import { h } from "./shell-dom.mjs?v=1.74.0";

export const EMBED_SECTION = Object.freeze({ vergleich: "compare", verlauf: "history", ranked: "ranked" });
const SUB_OF = Object.freeze({ overview: null, players: "spieler", form: "form", compare: "vergleich", history: "verlauf", ranked: "ranked" });

let root = null, instance = null, instanceFor = null;

/** The persistent container with the panel for `section` (compare|history|ranked), or null when the module is not there. */
export function embeddedPanel(ctx, section) {
  const mount = ctx.source.stats?.mountEmbedded;
  if (!mount) return null;
  if (!root) root = h("div", { class: "pl-sxembed", "data-key": "stats-embedded", "data-section": section });
  if (!instance || instanceFor !== ctx.source) {
    instance?.destroy?.();
    instance = mount(root, {
      navigate: next => ctx.navigate("statistik", SUB_OF[next] ?? null),
      openRanked: (row, back) => { ctx.navigate("statistik", "ranked"); instance?.openRankedPlayer(row, back); },
    });
    instanceFor = ctx.source;
    if (!instance) return null;
  }
  root.setAttribute("data-section", section);
  instance.show(section);
  return root;
}

/** Test and shutdown helper: forget the instance (a new one is mounted on the next visit). */
export function resetEmbedded() { instance?.destroy?.(); instance = null; instanceFor = null; root = null; }
