// Guest roster loading. The shell talks ONLY to this interface:
//   load(tag) -> Promise<{clan:{tag,name}, members:[{id,name,playerTag,townHall,...}], loadedAt}>
// A rejected promise carries {code: invalid_tag|not_found|rate_limited|network, message}.
// This file ships the FIXTURE adapter for design/QA. The production adapter must call a bounded
// server-side proxy (rate limit, cache, no service key in the browser) - see #356. No real network here.
import { cleanTag } from "../cwl-stats-core.mjs";
import { DEMO_CLAN, makeMembers } from "./fixtures.mjs";

export class RosterError extends Error {
  constructor(code, message) { super(message); this.name = "RosterError"; this.code = code; }
}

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
      return { clan: { tag, name: DEMO_CLAN.name }, members: makeMembers(32), season: { size: 15, confirmed: true, source: "Fixture" }, loadedAt: now() };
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
