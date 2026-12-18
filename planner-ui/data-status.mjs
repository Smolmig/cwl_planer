// Honest data freshness. Never invents a timestamp, interval or "next update".
// kind: "roster" | "wars" | "ranked" | "plan" ... only used for the label, intervals come from the caller
// and are only shown when actually known.
export const LEVELS = Object.freeze(["fresh", "aging", "stale", "error", "unknown"]);
const MIN = 60_000, HOUR = 3_600_000;

export function formatAge(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "gerade eben";
  if (ms < MIN) return "gerade eben";
  if (ms < HOUR) return `vor ${Math.floor(ms / MIN)} Min.`;
  if (ms < 24 * HOUR) return `vor ${Math.floor(ms / HOUR)} Std.`;
  return `vor ${Math.floor(ms / (24 * HOUR))} Tg.`;
}

/**
 * @param {{label:string,lastSuccessAt:(number|string|Date|null),expectedIntervalMs?:(number|null),
 *          lastError?:(string|null),source?:string}} s
 */
export function describeFreshness(s, now = Date.now()) {
  const last = s.lastSuccessAt === null || s.lastSuccessAt === undefined ? NaN : new Date(s.lastSuccessAt).getTime();
  const interval = Number.isFinite(s.expectedIntervalMs) && s.expectedIntervalMs > 0 ? s.expectedIntervalMs : null;
  const base = { label: s.label, source: s.source || null, simulated: Boolean(s.simulated), lastSuccessAt: Number.isFinite(last) ? last : null, expectedIntervalMs: interval };
  if (!Number.isFinite(last)) {
    return { ...base, level: s.lastError ? "error" : "unknown", summary: s.lastError ? "Abruf fehlgeschlagen" : "Noch kein Stand bekannt",
      nextExpectedAt: null, error: s.lastError || null };
  }
  const age = now - last;
  // Level thresholds relative to the KNOWN interval; without one we only report age (no guessed rhythm).
  let level = "fresh";
  if (interval) level = age <= interval * 1.5 ? "fresh" : age <= interval * 4 ? "aging" : "stale";
  else level = age <= HOUR ? "fresh" : age <= 24 * HOUR ? "aging" : "stale";
  if (s.lastError) level = level === "fresh" ? "aging" : level;
  return {
    ...base, level, summary: `Aktualisiert ${formatAge(age)}`, ageMs: age,
    nextExpectedAt: interval ? last + interval : null,
    error: s.lastError || null,
  };
}

/** Overall badge for the header: the worst level of all sources. */
export function worstLevel(items) {
  if (!items.length) return "unknown"; // nothing loaded = no freshness claim
  const order = ["fresh", "aging", "unknown", "stale", "error"];
  return items.reduce((w, i) => order.indexOf(i.level) > order.indexOf(w) ? i.level : w, "fresh");
}

/**
 * Manual refresh only where it can really bring newer data:
 *  - "db": re-read from our database (any signed-in role, no rate limit beyond a few seconds)
 *  - "api": ask the server to sync from the Clash API (only editor/owner, rate limited)
 * Returns {allowed, reason, retryInMs}.
 */
export function manualRefreshPolicy({ mode, role, lastRefreshAt = null, newerKnownAvailable = true, now = Date.now() }) {
  const limit = mode === "api" ? 5 * MIN : 10_000;
  if (role === "guest") return { allowed: false, reason: "Im Gastmodus wird beim Laden des Clans der aktuelle öffentliche Stand abgerufen.", retryInMs: 0 };
  if (mode === "api" && !["editor", "owner"].includes(role)) return { allowed: false, reason: "Nur Vize und Eigentümer können einen Abruf bei Clash anstoßen.", retryInMs: 0 };
  if (mode === "db" && !newerKnownAvailable) return { allowed: false, reason: "Es liegt kein neuerer Stand vor.", retryInMs: 0 };
  const wait = lastRefreshAt ? limit - (now - lastRefreshAt) : 0;
  if (wait > 0) return { allowed: false, reason: `Bitte kurz warten (${Math.ceil(wait / 1000)} s).`, retryInMs: wait };
  return { allowed: true, reason: null, retryInMs: 0 };
}
