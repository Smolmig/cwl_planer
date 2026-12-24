// Fixture data source for the local preview and tests ONLY. Never part of a product bundle (see tests/shell-no-fixtures-in-product.test.cjs).
// Implements the data source contract of source.mjs with deterministic, fictional data.
import { cleanTag } from "../cwl-stats-core.mjs";
import { DEMO_CLAN, DEMO_CLANS, DEMO_ACCESS, DEMO_ACTIONS, makeMembers, makeArchivedMembers, makeWarHistory, makeSyncSources } from "./fixtures.mjs";
import { seedPlayedLineups, snapshotsFor } from "./plan-adapter.mjs";
import { RosterError } from "./roster-source.mjs";
import { emptyWorkspace, guestWorkspace, seasonState, freshStats, viewDefaults } from "./workspace.mjs";

export const FIXTURE_TAGS = Object.freeze({ ok: "#2PQ", rateLimited: "#8GG", network: "#9VV" });

export function createFixtureRosterSource({ delayMs = 350, now = () => Date.now() } = {}) {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  return {
    kind: "fixture",
    async load(input) {
      const tag = cleanTag(input);
      if (!tag || !/^#[0289PYLQGRJCUV]{3,12}$/.test(tag)) throw new RosterError("invalid_tag", "Dieser Clan-Tag ist ungültig. Erlaubt sind Ziffern und die Buchstaben 0289PYLQGRJCUV.");
      await wait(delayMs);
      if (tag === FIXTURE_TAGS.rateLimited) throw new RosterError("rate_limited", "Gerade zu viele Abfragen. Bitte in einer Minute erneut versuchen.");
      if (tag === FIXTURE_TAGS.network) throw new RosterError("network", "Keine Verbindung zum Datendienst. Deine Eingabe bleibt erhalten.");
      if (tag !== FIXTURE_TAGS.ok) throw new RosterError("not_found", "Zu diesem Tag wurde kein Clan gefunden.");
      // The fixture may confirm a season size explicitly; real roster data alone never implies one (-> season: null).
      return { clan: { tag, name: DEMO_CLAN.name }, members: makeMembers(32), season: { size: 15, confirmed: true, source: "Fixture" }, loadedAt: now(), sourceLabel: "Clash-Daten (Fixture)", simulated: true };
    },
  };
}

/** Simulated manual refresh for the preview: returns what was "fetched" and when, so state is only updated from a result. */
export function createFixtureRefreshSource({ delayMs = 250, now = () => Date.now() } = {}) {
  return {
    kind: "fixture",
    async run(mode) {
      await new Promise(r => setTimeout(r, delayMs));
      return { at: now(), simulated: true, ids: mode === "api" ? ["roster", "wars", "ranked"] : ["wars", "ranked"] };
    },
  };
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
    archives: ["November 2026", "Oktober 2026", "September 2026"].map((label, i) => ({ id: "demo-" + i, label, slots: 15, days: 7, playedCount: 7, complete: true, sourceSeason: null })),
  };
}


/** The preview/test source. `opts` are the preview query options (clan, role, size, stats). */
export function createFixtureSource({ rosterDelayMs, refreshDelayMs, now = () => Date.now() } = {}) {
  return {
    kind: "fixture",
    clans: DEMO_CLANS.map(c => ({ ...c })),
    access: DEMO_ACCESS,
    actions: DEMO_ACTIONS,
    roster: createFixtureRosterSource({ delayMs: rosterDelayMs ?? 350 }),
    refresher: createFixtureRefreshSource({ delayMs: refreshDelayMs ?? 250 }),
    initialWorkspace(opts = {}) {
      const at = opts.now ?? Date.now();
      let ws = opts.clan === "none" ? emptyWorkspace() : demoWorkspace("#2PQ", { now: at, statsState: opts.stats || "ready" });
      if (ws.clan && opts.role === "guest") ws = guestWorkspace({ clan: ws.clan, members: ws.members, season: { size: 15, confirmed: true }, loadedAt: at - 6 * 60_000, sourceLabel: "Clash-Daten (Fixture)", simulated: true });
      if (ws.clan && opts.size === "unconfirmed") ws = { ...ws, cwl: seasonState(null), lockedLineups: {} };
      return ws;
    },
    switchWorkspace(tag, { now: at = Date.now() } = {}) { return demoWorkspace(tag, { now: at }); },
  };
}
