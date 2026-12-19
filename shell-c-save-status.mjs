// GENERIERT aus planner-ui/components/save-status.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
// Honest save state of the live app: what the Cloud badge of the existing app says, plus the open draft of a Vize.
// Nothing is shown without data from the source (no invented "saved").
import { h } from "./shell-dom.mjs?v=1.74.0";
import { banner, button, chip } from "./shell-c-ui.mjs?v=1.74.0";

export const saveTone = s => s.error || s.conflict || s.offline ? "warn" : /gespeichert$/.test(s.text) ? "good" : "info";

export function saveStatusLine(ctx) {
  const s = ctx.state.saveStatus;
  if (!s) return null;
  return h("div", { class: "pl-savestatus", role: "status", "aria-live": "polite", "data-key": "save-status" }, chip(s.offline && !s.error ? "Offline" : s.text, saveTone(s), s.error || s.conflict ? "alert" : null));
}

/** Banner for a Vize with an open draft on a released plan, with the own submit dialog (never the hidden confirmation of the existing app). */
export function draftBanner(ctx) {
  const r = ctx.state.review;
  if (!r?.isEditor || !r.planReleased) return null;
  if (!r.hasDraft) return r.pending ? banner({ title: "Vorschlag eingereicht", text: `${r.pending} ${r.pending === 1 ? "Vorschlag wartet" : "Vorschläge warten"} auf den Clanführer.`, tone: "info", iconName: "info" }) : null;
  return banner({ title: "Dein Entwurf ist noch nicht eingereicht", tone: "warn", iconName: "alert",
    text: "Erst nach Freigabe durch den Clanführer werden Änderungen übernommen." + (r.planningOk ? "" : " Bitte beheb zuerst die Konflikte in der Planung."),
    actions: [button("Vorschlag einreichen", { variant: "primary", key: "draft-submit", disabled: !r.planningOk, onClick: ctx.openSubmitDraft })] });
}
