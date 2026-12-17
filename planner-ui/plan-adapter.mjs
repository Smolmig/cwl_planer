// Bridge between shell state and the EXISTING pure planning engine (cwl-planning-core.js: planCwl).
// The solver is reused unchanged. In the browser the classic script exposes window.CWLPlanningCore;
// in Node tests the caller injects the module.
export function getEngine() {
  const core = globalThis.CWLPlanningCore;
  if (!core?.planCwl) throw new Error("Planungs-Engine nicht geladen (cwl-planning-core.js).");
  return core;
}

/**
 * @param {{members:object[], playedDays:number[], lockedLineups:Object<number,string[]>, slots:(number|null), days?:number}} input
 * @returns {{status:'provisional'|'ok'|'error', days:Array, counts:Object, message?:string}}
 */
export function computePlan({ members, playedDays = [], lockedLineups = {}, slots, days = 7 }, engine = getEngine()) {
  // No confirmed official size -> participants only; no invented team size (#46/#356).
  if (!Number.isInteger(slots)) return { status: "provisional", days: [], counts: {}, playedCounts: {} };
  const locks = Array.from({ length: days }, (_, i) => {
    const day = i + 1;
    return playedDays.includes(day) && lockedLineups[day] ? { locked: true, lineup: lockedLineups[day], snapshots: {} } : { locked: false, lineup: [] };
  });
  try {
    const r = engine.planCwl({ members, locks, slots, days });
    if (!r.ok) return { status: "error", days: [], counts: {}, playedCounts: {}, message: r.conflicts?.[0]?.message || r.conflicts?.[0] || "Der Plan konnte nicht berechnet werden." };
    return { status: "ok", days: r.dayPlans, counts: r.counts || {}, playedCounts: r.playedCounts || {}, notices: r.notices || [] };
  } catch (e) {
    return { status: "error", days: [], counts: {}, playedCounts: {}, message: e.message };
  }
}

export const participants = members => members.filter(m => m.participating);

/** Plain-text export used by "Gesamtplan kopieren". */
export function planToText(plan, members, clanName) {
  const byId = new Map(members.map(m => [m.id, m]));
  const lines = [`CWL-Plan ${clanName}`];
  for (const d of plan.days) lines.push("", `Tag ${d.day}${d.locked ? " (gespielt)" : ""}: ` + d.lineup.map(id => byId.get(id)?.name ?? id).join(", "));
  return lines.join("\n");
}
