// Deterministic, fictional data for design, tests and screenshots. No real players, no network.
const ALPHABET = "0289PYLQGRJCUV";
export const fakeTag = i => { let n = i + 70, s = ""; for (let k = 0; k < 6; k++) { s = ALPHABET[n % ALPHABET.length] + s; n = Math.floor(n / ALPHABET.length); } return "#" + s; };

export const DEMO_CLAN = Object.freeze({ tag: "#2PQ", name: "Demo Fighters", level: 18, memberCount: 32 });
// `seed` makes member names/tags/statistics differ per clan; `cwlSize` is the size the (fictional) Clash data
// confirms for the running season (null = not confirmed: the shell then shows provisional participants only);
// `played` = number of already played CWL days with a stored, immutable lineup.
export const DEMO_CLANS = Object.freeze([
  { tag: "#2PQ", name: "Demo Fighters", role: "owner", members: 32, lastSeen: "heute", seed: 0, cwlSize: 15, played: 2, archived: 3 },
  { tag: "#LQ8", name: "Demo Reserve", role: "editor", members: 24, lastSeen: "vor 2 Tagen", seed: 3, cwlSize: 15, played: 1, planLocked: true, archived: 2 },
  { tag: "#CJ9", name: "Fiktive Wächter", role: "viewer", members: 41, lastSeen: "vor 5 Tagen", seed: 5, cwlSize: null, played: 0 },
]);

const NAMES = ["Morgenstern", "Waldkauz", "Mond mit einem sehr langen Namen", "Fluss", "Stern", "Nebelfuchs", "Eisvogel", "Sturmlicht",
  "Kupferfalke", "Aschenwolf", "Glühwurm", "Tintenfisch", "Bernstein", "Felsenhaar", "Silberpfeil", "Dämmerung", "Hagelkorn", "Quellwasser",
  "Zinnsoldat", "Wüstenrose", "Nordlicht", "Rabenschwarz", "Blitzgneis", "Moosbart", "Funkenflug", "Tiefsee", "Windharfe", "Lavaglas",
  "Pilzkönig", "Sandsturm", "Eulennacht", "Kometenstaub"];

export function makeMembers(n = 32, seed = 0) {
  return Array.from({ length: n }, (_, i) => ({
    id: "m" + String(i + 1).padStart(2, "0"),
    name: NAMES[(i + seed * 7) % NAMES.length] + (i + seed * 7 >= NAMES.length ? " " + (Math.floor((i + seed * 7) / NAMES.length) + 1) : ""),
    playerTag: fakeTag(100 + seed * 400 + i),
    townHall: 19 - Math.floor(i / 6) % 5,
    participating: i < 28,
    fixed: i < 2,
    priority: i % 6 === 0 ? 2 : 0,
    threeStar: ["high", "medium", "unknown", "low"][i % 4],
    statuses: Array(7).fill("auto"),
    clanRole: i === 0 ? "leader" : i < 3 ? "coLeader" : i < 9 ? "admin" : "member",
  }));
}

/** Players who left the clan (kept as archived members like the existing app does; strengths cover all five values). */
export function makeArchivedMembers(n = 0, seed = 0) {
  const strengths = ["verylow", "high", "low", "medium", "unknown"];
  return Array.from({ length: n }, (_, i) => ({
    id: "x" + String(i + 1).padStart(2, "0"), name: ["Ehemalig Adler", "Ehemalig Birke", "Ehemalig Cobalt", "Ehemalig Dorn"][(i + seed) % 4],
    playerTag: fakeTag(700 + seed * 400 + i), townHall: 16 - (i % 3), participating: false, fixed: false, priority: 0, threeStar: strengths[(i + seed) % 5],
    statuses: Array(7).fill("auto"), clanRole: "member",
  }));
}

/** Wars + attacks in the exact shape cwl-stats-core.mjs expects. */
export function makeWarHistory(members = makeMembers(32), { wars = 24, seed = 0, now = Date.UTC(2026, 11, 17, 21, 0) } = {}) {
  const roster = members.filter(m => m.participating).slice(0, 15);
  const tags = roster.map(m => m.playerTag);
  const warRows = Array.from({ length: wars }, (_, i) => ({
    war_key: "w" + i, war_type: i % 4 === 0 ? "cwl" : "normal",
    started_at: new Date(now - (i + 1) * 36 * 3_600_000).toISOString(), team_size: 15, source: "api",
    finalized: true, roster_tags: tags, missed_log_complete: true, opponent_name: "Gegner " + (i + 1),
  }));
  const attacks = warRows.flatMap((w, j) => roster.map((m, i) => ({
    war_key: w.war_key, attacker_tag: m.playerTag, defender_tag: fakeTag(900 + seed * 400 + i), attacker_name: m.name, attacker_th: m.townHall,
    defender_th: Math.max(15, m.townHall - ((i + j) % 3 === 0 ? 1 : 0)), stars: (i * 7 + j * 3 + seed * 5) % 11 < 7 - (seed % 3) ? 3 : (i + j) % 4 === 0 ? 1 : 2,
    destruction: 70 + ((i * 13 + j * 5) % 31), attack_order: i + 1,
  })));
  return { wars: warRows, attacks };
}

/** Sources shown by the data-status popover. Times relative to a clock so screenshots are stable. */
export function makeSyncSources(now = Date.now()) {
  return [
    { id: "roster", label: "Mitgliederliste", lastSuccessAt: now - 6 * 60_000, expectedIntervalMs: null, source: "Clash-Daten (synthetisch)", simulated: true },
    { id: "wars", label: "Kriegsstatistik", lastSuccessAt: now - 38 * 60_000, expectedIntervalMs: null, source: "Eigene Datenbank (synthetisch)", simulated: true },
    { id: "ranked", label: "Ranked-Wochen", lastSuccessAt: now - 3 * 3_600_000, expectedIntervalMs: null, source: "Eigene Datenbank (synthetisch)", simulated: true },
  ];
}

export const DEMO_ACCESS = Object.freeze([
  { name: "Du", role: "owner", you: true }, { name: "Nebelfuchs", role: "editor" }, { name: "Eisvogel", role: "viewer" },
]);

export const DEMO_ACTIONS = Object.freeze([
  { id: "a1", title: "3 Mitglieder ohne Clash-Tag-Zuordnung", detail: "Zuordnung nötig, damit Statistiken zuverlässig passen.", level: "warn" },
  { id: "a2", title: "Rangprüfung: 2 Vorschläge offen", detail: "Nur belegte Vorschläge, keine automatische Beförderung.", level: "info" },
  { id: "a3", title: "Rückkehrer: 1 Prüfung offen", detail: "Aktueller Rang kommt aus der Clash-API.", level: "info" },
]);
