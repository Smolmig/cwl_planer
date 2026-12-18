// Bridge between shell state and the EXISTING pure planning engine (cwl-planning-core.js: planCwl).
// The solver is reused unchanged. In the browser the classic script exposes window.CWLPlanningCore;
// in Node tests the caller injects the module.
export function getEngine() {
  const core = globalThis.CWLPlanningCore;
  if (!core?.planCwl) throw new Error("Planungs-Engine nicht geladen (cwl-planning-core.js).");
  return core;
}

/**
 * A day counts as played ONLY if a stored lineup exists for it (`lockedLineups`): that snapshot is immutable and
 * later roster edits only affect future days. `playedDays` is accepted for compatibility but never locks by itself.
 * @param {{members:object[], lockedLineups:Object<number,string[]>, slots:(number|null), days?:number}} input
 * @returns {{status:'provisional'|'ok'|'error', days:Array, counts:Object, message?:string}}
 */
export function computePlan({ members, lockedLineups = {}, slots, days = 7 }, engine = getEngine()) {
  // No confirmed official size -> participants only; no invented team size (#46/#356).
  if (!Number.isInteger(slots)) return { status: "provisional", days: [], counts: {}, playedCounts: {} };
  const locks = Array.from({ length: days }, (_, i) => {
    const day = i + 1;
    return Array.isArray(lockedLineups[day]) && lockedLineups[day].length ? { locked: true, lineup: lockedLineups[day], snapshots: {} } : { locked: false, lineup: [] };
  });
  try {
    const r = engine.planCwl({ members, locks, slots, days });
    if (!r.ok) return { status: "error", days: [], counts: {}, playedCounts: {}, message: r.conflicts?.[0]?.message || r.conflicts?.[0] || "Der Plan konnte nicht berechnet werden." };
    return { status: "ok", days: r.dayPlans, counts: r.counts || {}, playedCounts: r.playedCounts || {}, notices: r.notices || [] };
  } catch (e) {
    return { status: "error", days: [], counts: {}, playedCounts: {}, message: e.message };
  }
}

/** Stored lineups for the first `count` days as the solver would have produced them (fixtures only). */
export function seedPlayedLineups(members, slots, count, engine = getEngine()) {
  const plan = computePlan({ members: members.filter(m => m.participating), slots }, engine);
  const out = {};
  if (plan.status === "ok") for (const d of plan.days.slice(0, count)) out[d.day] = [...d.lineup];
  return out;
}

/** Played days follow from the stored lineups (single source of truth). */
export const playedDaysOf = lockedLineups => Object.keys(lockedLineups || {}).map(Number).filter(d => Array.isArray(lockedLineups[d]) && lockedLineups[d].length).sort((a, b) => a - b);

export const participants = members => members.filter(m => m.participating);

/** Plain-text export used by "Gesamtplan kopieren". */
export function planToText(plan, members, clanName) {
  const byId = new Map(members.map(m => [m.id, m]));
  const lines = [`CWL-Plan ${clanName}`];
  for (const d of plan.days) lines.push("", `Tag ${d.day}${d.locked ? " (gespielt)" : ""}: ` + d.lineup.map(id => byId.get(id)?.name ?? id).join(", "));
  return lines.join("\n");
}
