// Clan-scoped state as ONE unit. Switching or leaving a clan replaces all of it, so role, roster, statistics,
// data freshness, season size and stored lineups can never mix between clans (review 18.12.). UI-only fixtures:
// the real app gets this from the cloud workspace; the database (RLS) stays the authority for rights.
import { DEMO_CLANS, makeMembers, makeArchivedMembers, makeWarHistory, makeSyncSources } from "./fixtures.mjs";
import { seedPlayedLineups, snapshotsFor } from "./plan-adapter.mjs";

const freshStats = (dataState, data) => ({ dataState, tab: "ueberblick", sort: "hitRate", duelA: null, duelB: null, data });
const noStats = () => ({ wars: [], attacks: [] });
const viewDefaults = () => ({ kader: { query: "", filter: "all" }, einsaetze: { query: "" }, selectedDay: 1, newerAvailable: false, lastRefresh: { db: null, api: null } });

export function seasonState(season) {
  return season?.confirmed && Number.isInteger(season.size) ? { sizeConfirmed: true, size: season.size } : { sizeConfirmed: false, size: null };
}

/** No clan connected: no roster, no statistics, no freshness claim. */
export function emptyWorkspace(statsState = "empty") {
  return { clan: null, members: [], archivedMembers: [], cwl: seasonState(null), lockedLineups: {}, lockedSnapshots: {}, planLocked: false, stats: freshStats(statsState, noStats()), sync: [], ...viewDefaults() };
}

/** A signed-in cloud clan from the fixtures (own role, own roster/statistics/freshness/lineups). */
export function demoWorkspace(tag, { now = Date.now(), statsState = "ready", engine } = {}) {
  const def = DEMO_CLANS.find(c => c.tag === tag);
  if (!def) return emptyWorkspace();
  const members = makeMembers(Math.min(def.members, 40), def.seed);
  const cwl = seasonState(def.cwlSize ? { size: def.cwlSize, confirmed: true } : null);
  const lockedLineups = cwl.sizeConfirmed && def.played ? seedPlayedLineups(members, cwl.size, def.played, engine) : {};
  return {
    clan: { tag: def.tag, name: def.name }, role: def.role, members, archivedMembers: makeArchivedMembers(def.archived || 0, def.seed), cwl, lockedLineups, lockedSnapshots: snapshotsFor(members, lockedLineups), planLocked: Boolean(def.planLocked),
    stats: freshStats(statsState, makeWarHistory(members, { seed: def.seed })), sync: makeSyncSources(now), ...viewDefaults(),
    selectedDay: Math.min(Object.keys(lockedLineups).length + 1, 7),
  };
}

/** A guest looked up a clan by tag: public roster only, no private statistics, freshness only for what was loaded. */
export function guestWorkspace(result) {
  return {
    clan: result.clan, role: "guest", members: result.members, archivedMembers: [], cwl: seasonState(result.season), lockedLineups: {}, lockedSnapshots: {}, planLocked: false,
    stats: freshStats("empty", noStats()),
    sync: [{ id: "roster", label: "Mitgliederliste", lastSuccessAt: result.loadedAt, expectedIntervalMs: null, source: "Clash-Daten (Fixture)", simulated: true }],
    ...viewDefaults(),
  };
}

/** Adopted old offline draft: members only, size unknown, nothing stored, never an official state. */
export function legacyDraftWorkspace(draft) {
  return { clan: { tag: "—", name: draft.clanName }, role: "guest", members: draft.members, archivedMembers: [], cwl: seasonState(null), lockedLineups: {}, lockedSnapshots: {}, planLocked: false, stats: freshStats("empty", noStats()), sync: [], ...viewDefaults() };
}

/** Guest draft restored from this browser (guest-store.mjs). Same shape as a fresh guest lookup, never cloud data. */
export function restoredGuestWorkspace(draft) {
  return {
    clan: { ...draft.clan }, role: "guest", members: draft.members.map(m => ({ ...m })), archivedMembers: [], cwl: seasonState(draft.cwl.sizeConfirmed ? { size: draft.cwl.size, confirmed: true } : null),
    lockedLineups: {}, lockedSnapshots: {}, planLocked: false, stats: freshStats("empty", noStats()),
    sync: draft.loadedAt ? [{ id: "roster", label: "Mitgliederliste", lastSuccessAt: draft.loadedAt, expectedIntervalMs: null, source: "Clash-Daten (zuletzt in diesem Browser geladen)" }] : [],
    ...viewDefaults(),
  };
}
