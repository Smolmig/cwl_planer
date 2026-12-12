import {
  sortPlayerFormRows,
  computeWarStats,
  computePlayerFormWindows,
  groupCwlRuns,
  selectStatWars,
  cleanTag,
} from "./cwl-stats-core.mjs?v=1.70.0";
export const thresholds = { 30: [6, 15], 90: [12, 30], 180: [20, 50] };
const DAY = 86400000;
// Caller supplies only reconciled, authorized rows of one clan. One memo per evidence snapshot.
export function createEvidence({
  wars,
  attacks,
  missedEvents = [],
  memberTags = [],
  memberProfiles = [],
  now = Date.now(),
}) {
  const members = new Set(memberTags.map(cleanTag)),
    current = new Map(
      memberProfiles.filter((p) => members.has(cleanTag(p.playerTag))).map((p) => [cleanTag(p.playerTag), p]),
    );
  const all = selectStatWars(wars, { last: "all", cwlSeasons: "all", asOf: now }).filter(
    (w) => Date.parse(w.started_at) <= now,
  );
  const runs = groupCwlRuns(all),
    lookup = new Map(all.map((w) => [w.war_key, w]));
  const index = new Map(),
    cache = new Map();
  for (const a of attacks) {
    if (!lookup.has(a.war_key) || !Number.isInteger(a.stars) || a.stars < 0 || a.stars > 3) continue;
    if (!index.has(a.war_key)) index.set(a.war_key, []);
    index.get(a.war_key).push(a);
  }
  for (const group of index.values()) group.sort((a, b) => b.attack_order - a.attack_order);
  function memo(key, create) {
    if (!cache.has(key)) {
      if (cache.size >= 24) cache.delete(cache.keys().next().value);
      cache.set(key, create());
    }
    return cache.get(key);
  }
  function performance({ type = "all", period = "30", limit = 10, match = "" } = {}) {
    return memo(JSON.stringify([type, period, limit, match]), () => {
      const keys = new Set(runs.find((r) => r.id === period)?.warKeys);
      let selected = all.filter(
        (w) =>
          (type === "all" || type === w.war_type) &&
          (period === "all" ||
            period === "last" ||
            keys.has(w.war_key) ||
            now - Date.parse(w.started_at) <= Number(period) * DAY),
      );
      if (period === "last") selected = selected.slice(0, Math.max(1, limit));
      const logs = selected.flatMap((w) => index.get(w.war_key) || []);
      const accepts = (a) =>
        !match ||
        (a.attacker_th > 0 &&
          a.defender_th > 0 &&
          {
            same: a.attacker_th === a.defender_th,
            up: a.attacker_th < a.defender_th,
            down: a.attacker_th > a.defender_th,
            plus: a.attacker_th <= a.defender_th,
          }[match]);
      const stats = computeWarStats(selected, logs, {
        memberTags,
        missedEvents,
        last: "all",
        cwlSeasons: "all",
        attackFilter: accepts,
      });
      const byPlayer = new Map();
      for (const a of logs.filter(accepts)) {
        const tag = cleanTag(a.attacker_tag);
        if (!byPlayer.has(tag)) byPlayer.set(tag, []);
        byPlayer.get(tag).push(a);
      }
      const rows = stats.rows
        .filter((p) => !match || p.attacks)
        .map((p) => {
          const hits = byPlayer.get(p.tag) || [],
            des = hits.filter((a) => Number.isFinite(a.destruction));
          return {
            ...p,
            name: current.get(p.tag)?.name || p.name,
            th: current.get(p.tag)?.townHall || p.th,
            hits,
            desSamples: des.length,
            destruction: des.length ? des.reduce((n, a) => n + a.destruction, 0) / des.length : null,
          };
        });
      return { ...stats, rows, selected, byWar: index };
    });
  }
  function forms(days = 30, type = "all", offset = 0) {
    return memo("form:" + [days, type, offset], () =>
      computePlayerFormWindows(all, attacks, {
        memberTags,
        memberProfiles,
        missedEvents,
        warType: type,
        asOf: now - offset * DAY,
        windows: [+days],
      }).players.map((p) => ({ ...p, ...p.windows[days], th: current.get(p.tag)?.townHall })),
    );
  }
  function ranking(days, type) {
    return memo("rank:" + [days, type], () => {
      // Exclude the inclusive lower edge of the current window from its predecessor.
      const prev = new Map(forms(days, type, +days + 1 / DAY).map((p) => [p.tag, p]));
      return forms(days, type).map((p) => {
        const b = prev.get(p.tag),
          min = thresholds[days][0],
          qualified = p.attacks >= min && p.formIndex != null;
        return {
          ...p,
          qualified,
          delta:
            qualified && b?.attacks >= min && b.formIndex != null && !b.formProvisional && !p.formProvisional
              ? p.formIndex - b.formIndex
              : null,
        };
      });
    });
  }
  return { performance, forms, ranking, current, members, lookup, runs, now };
}
export function highlights(rows, day) {
  const pool = rows.filter((p) => p.attacks >= 6 && !p.former),
    seen = new Set(),
    out = [];
  const categories = [
    ["Dreierquote", (p) => p.threes / p.attacks, (p) => p.hitRate + " % · " + p.attacks + " AG"],
    ["Dreier", (p) => p.threes, (p) => p.threes + " von " + p.attacks],
    [
      "Dreier gegen höhere RH",
      (p) => p.hits.filter((a) => a.stars === 3 && a.attacker_th > 0 && a.attacker_th < a.defender_th).length,
      (p, n) => n + " Dreier",
    ],
    ["Ø Sterne", (p) => p.hits.reduce((n, a) => n + a.stars, 0) / p.attacks, (p) => fmt(p.averageStars)],
  ];
  for (let i = 0; i < categories.length && out.length < 3; i++) {
    const [label, score, display] = categories[(day + i) % categories.length],
      best = Math.max(0, ...pool.map(score));
    if (!best) continue;
    const ties = pool.filter((p) => score(p) === best).sort((a, b) => a.tag.localeCompare(b.tag));
    const p = ties
      .slice(day % ties.length)
      .concat(ties)
      .find((p) => !seen.has(p.tag));
    if (p) {
      seen.add(p.tag);
      out.push({
        p,
        label: label + (ties.length > 1 ? " · geteilt (" + ties.length + ")" : ""),
        value: display(p, best),
      });
    }
  }
  return out;
}
export function sortRows(rows, key, asc = false) {
  if (key === "formIndex" && rows.length && rows[0].windows) {
    const ordered = sortPlayerFormRows(rows, rows[0].days);
    if (!asc) return ordered;
    return ordered.sort((a, b) => (a.formIndex ?? Infinity) - (b.formIndex ?? Infinity));
  }
  return [...rows].sort((a, b) => {
    const av = a[key],
      bv = b[key];
    if (av == null || bv == null) return Number(av == null) - Number(bv == null) || b.attacks - a.attacks;
    return (asc ? 1 : -1) * (av - bv) || b.attacks - a.attacks || a.name.localeCompare(b.name, "de");
  });
}
export function paginate(rows, page, size = 12) {
  const pages = Math.max(1, Math.ceil(rows.length / size)),
    n = Math.min(pages, Math.max(1, page));
  return { rows: rows.slice((n - 1) * size, n * size), page: n, pages };
}
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const fmt = (n, end = "") =>
  Number.isFinite(n) ? n.toLocaleString("de-AT", { maximumFractionDigits: 2 }) + end : "–";
const date = (t) =>
  new Date(t).toLocaleDateString("de-AT", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    timeZone: "Europe/Vienna",
  });
const pct = (n) => fmt(n, " %"),
  typeName = (t) => ({ normal: "CW", cwl: "CWL", all: "CW & CWL" })[t];
const delta = (n) => (n == null ? "–" : (n > 0 ? "+" : "") + n);
const miss = (p) => (p?.missedComplete ? p.missedKnown : p?.missedKnown ? "≥ " + p.missedKnown : "–");
const hint = (label, text) =>
  `<button type="button" class="sxInfo" aria-label="${esc(label)}" data-note="${esc(text)}" title="${esc(text)}">ⓘ</button>`;
const kpi = (title, value, sub = "") =>
  `<div><small>${esc(title)}</small><strong>${esc(value)}</strong>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`;
const bar = (n) => `<i class="sxBar"><i style="width:${n ?? 0}%"></i></i>`;
const choose = (key, label, value, options) =>
  `<select aria-label="${label}" data-field="${key}">${options.map(([v, t]) => `<option value="${esc(v)}" ${String(value) === String(v) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
const tabs = (key, list, selected) =>
  `<div class="sxTabs">${list.map(([v, t]) => `<button type="button" data-key="${key}" data-val="${v}" aria-pressed="${selected === v}">${t}</button>`).join("")}</div>`;
const periods = [30, 90, 180].map((d) => [String(d), d + " Tage"]);
const kinds = [
  ["all", "Alle"],
  ["normal", "CW"],
  ["cwl", "CWL"],
];
const profileTabs = [
  ["overview", "Überblick"],
  ["players", "CW & CWL"],
  ["form", "Spielerform"],
  ["ranked", "Ranked"],
];
function periodPicker(q, data, form) {
  const opts = form
    ? periods
    : [
        ...periods,
        ["365", "Letztes Jahr"],
        ["all", "Gesamte Historie"],
        ["last", "Letzte X Kriege"],
        ...data.runs.map((r, i) => [
          r.id,
          "CWL " + date(r.firstAt) + " – " + date(r.lastAt) + " · " + (data.runs.length - i),
        ]),
      ];
  return (
    choose("period", "Zeitraum", q.period, opts) +
    (q.period === "last"
      ? `<input type="number" aria-label="Letzte X Kriege" min="1" max="9999" data-field="limit" value="${q.limit}">`
      : "")
  );
}
function chart(series) {
  const points = series.flatMap((s) => s.values.filter((v) => v.y != null));
  if (!points.length) return "<small>Noch keine belegten Werte.</small>";
  const min = Math.min(...points.map((v) => v.t)),
    max = Math.max(...points.map((v) => v.t));
  return `<div class="sxPlot"><svg viewBox="0 0 480 108" role="img" aria-label="${series.map((s) => s.label).join(" und ")}">${[4, 54, 104].map((y) => `<path d="M8 ${y} H472" stroke="var(--line)" stroke-dasharray="4 4"/>`).join("")}${series
    .map((s, i) => {
      const xy = (v) => [min === max ? 240 : 8 + ((v.t - min) * 464) / (max - min), 104 - v.y];
      let prev = null;
      return `<g fill="${i ? "var(--sxOther)" : "var(--primary)"}">${s.values
        .map((v) => {
          if (v.y == null) {
            prev = null;
            return "";
          }
          const [x, y] = xy(v),
            line = prev
              ? `<path d="M${prev.join(" ")} L${x} ${y}" fill="none" stroke="${i ? "var(--sxOther)" : "var(--primary)"}" stroke-width="2.5"/>`
              : "";
          prev = [x, y];
          const label = s.label + " · " + date(v.t) + " · " + v.y + s.unit + (v.n ? " · " + v.n + " AG" : "");
          return (
            line +
            `<circle tabindex="0" role="button" data-note="${label}" aria-label="${label}" cx="${x}" cy="${y}" r="4"><title>${label}</title></circle>`
          );
        })
        .join("")}</g>`;
    })
    .join(
      "",
    )}</svg><small>${date(min)} <span>${series.map((s) => s.label).join("　")}</span> ${date(max)}</small></div>`;
}
const base = () => ({
  type: "all",
  period: "30",
  limit: 10,
  match: "",
  th: "",
  membership: "",
  search: "",
  page: 1,
  sort: "hitRate",
  asc: false,
});
const pager = (result, total) =>
  `<footer><small>${total} Einträge</small><button data-page="${result.page - 1}" ${result.page <= 1 ? "disabled" : ""} aria-label="Vorige Seite">‹</button> ${result.page} / ${result.pages} <button data-page="${result.page + 1}" ${result.page === result.pages ? "disabled" : ""} aria-label="Nächste Seite">›</button></footer>`;

export function mountStatistics({ root, sb, readRanked, context, navigate, openRanked }) {
  const host = (id) => root.querySelector("#sx-" + id),
    dialog = host("profile");
  if (!dialog) return;
  let data, source, identity, section, states, profile, rankRows, rankTime, request, returnFocus, scroll;
  function reset() {
    if (dialog.open) dialog.close();
    for (const id of ["overview", "players", "form", "profile"]) {
      host(id).replaceChildren();
      host(id)._markup = null;
    }
    states = { players: base(), form: { ...base(), sort: "formIndex", membership: "current" } };
    data = source = profile = rankRows = request = null;
    rankTime = 0;
  }
  reset();
  function ranked() {
    if (!root.classList.contains("active") || !sb.rpc || request || Date.now() - rankTime < 300000) return;
    const clan = context().clanId,
      token = (request = {});
    readRanked()
      .then(({ data, error }) => {
        if (token !== request || context().clanId !== clan) return;
        if (!error && Array.isArray(data?.rows)) rankRows = data.rows;
      })
      .catch(() => {})
      .finally(() => {
        if (token !== request || context().clanId !== clan) return;
        request = null;
        rankTime = Date.now();
        if (section === "overview" && host("rank")) host("rank").innerHTML = rankText();
        if (profile && ["ranked", "overview"].includes(profile.tab)) drawProfile();
      });
  }
  function rankText() {
    if (!rankRows) return request ? "Lädt …" : "Keine Ranked-Daten verfügbar";
    const active = rankRows.filter((r) => r.active);
    const leagues = new Set(rankRows.map((r) => r.summary?.tierId ?? r.summary?.tierName).filter(Boolean));
    return (
      active.length +
      " laufend · " +
      rankRows.length +
      " Spieler" +
      (leagues.size ? " · " + leagues.size + (leagues.size === 1 ? " Liga" : " Ligen") : "")
    );
  }
  function overview() {
    ranked();
    const summaries = ["normal", "cwl"].map((type) => data.performance({ type }));
    const focus = highlights(
      data.performance().rows,
      Math.floor(
        Date.parse(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Vienna" }).format(data.now)) / DAY,
      ),
    );
    const series = summaries.map((s, i) => ({
      label: i ? "CWL" : "CW",
      unit: " %",
      values: s.selected
        .slice()
        .reverse()
        .map((w) => {
          const hits = s.byWar.get(w.war_key) || [];
          return {
            t: Date.parse(w.started_at),
            n: hits.length,
            y: hits.length
              ? Math.round((100 * hits.filter((a) => a.stars === 3).length) / hits.length)
              : null,
          };
        }),
    }));
    return `<header><h3>Clan im Überblick</h3><small>Letzte 30 Tage</small></header><div class="sxPair">${summaries.map((s, i) => `<button class="sxTile" data-go="${i ? "cwl" : "normal"}"><b>${i ? "CWL" : "Clankriege"} ↗</b><strong>${pct(s.hitRate)}</strong><small>Dreierquote</small>${bar(s.hitRate)}<span>Angriffe <b>${s.attacks}</b></span><span>Ø Sterne <b>${fmt(s.averageStars)}</b></span><span>${i ? "Kriegstage" : "Kriege"} <b>${s.wars}</b></span></button>`).join("")}</div>
 <div class="sxDash"><div class="sxTile"><header><b>Dreierquote je Krieg</b><small>0 – 100 %</small></header>${chart(series)}</div>
 <div class="sxTile"><header><b>Spieler im Fokus</b>${hint("Auswahl", "Beste belegte Leistung ab sechs Angriffen. Bei Gleichstand wechselt die Auswahl täglich.")}</header>
 ${focus.map(({ p, label, value }) => `<button class="sxFocus" data-tag="${esc(p.tag)}"><span>${esc(p.name)}<small>${esc(label)}</small></span><b>${esc(value)} ›</b></button>`).join("") || "<small>Noch keine sechs Angriffe pro Spieler belegt.</small>"}</div></div>
 <button class="sxRank" data-go="ranked"><b>Ranked ↗</b><span id="sx-rank">${rankText()}</span></button>`;
  }
  function list(q, form) {
    if (data.members.size === 0 && q.membership === "current") q.membership = "";
    const result = form ? data.ranking(q.period, q.type) : data.performance(q).rows;
    const halls = [
      ...new Set(
        [...(form ? [] : result), ...data.current.values()].map((m) => m.townHall || m.th).filter(Boolean),
      ),
    ].sort((a, b) => b - a);
    if (q.th && !halls.includes(+q.th)) q.th = "";
    const rows = sortRows(
      result.filter(
        (p) =>
          (!q.th || p.th === +q.th) &&
          (!q.membership || (q.membership === "former") === p.former) &&
          (p.name + " " + p.tag).toLowerCase().includes(q.search.trim().toLowerCase()),
      ),
      q.sort,
      q.asc,
    );
    const main = form ? rows.filter((p) => p.qualified) : rows,
      small = form ? rows.filter((p) => !p.qualified && p.attacks) : [];
    const count = rows.reduce((n, p) => n + p.attacks, 0),
      triples = rows.reduce((n, p) => n + p.threes, 0);
    const total = form ? 0 : rows.reduce((n, p) => n + p.hits?.reduce((s, a) => s + a.stars, 0), 0);
    const criteria = form
      ? [
          ["formIndex", "Formwert"],
          ["delta", "Entwicklung"],
        ]
      : [
          ["hitRate", "Dreierquote"],
          ["threes", "Dreier"],
          ["averageStars", "Ø Sterne"],
          ["missedKnown", "Verpasst"],
          ["th", "Rathaus"],
          ["destruction", "Ø Zerstörung"],
        ];
    const page = paginate([...main, ...small], q.page);
    q.page = page.page;
    const [min, good] = thresholds[q.period] || [];
    const info = form
      ? `Rang ab ${min} gleichwertigen Angriffen, gute Basis ab ${good}. Veränderung in Punkten zum vorherigen Zeitraum nur bei ausreichenden bestätigten Daten.`
      : "AG = dokumentierte Angriffe. Unter sechs AG ist die Quote wenig belastbar. Verpasst bezieht sich auf alle Einsätze im Zeitraum, unabhängig vom Gegner-RH. ≥ kennzeichnet bestätigte Mindestwerte.";
    return `<header><h3>${form ? "Spielerform" : "CW & CWL"}</h3>${hint("Wertung und Stichprobe", info)}</header>
 <div class="sxControls">${tabs(
   "type",
   form
     ? [
         ["all", "CW + CWL"],
         ["cwl", "CWL"],
       ]
     : kinds,
   q.type,
 )}${periodPicker(q, data, form)}<button data-action="filter" aria-expanded="${!!q.filter}">Filter${q.match || q.th || q.membership !== (form ? "current" : "") ? " •" : ""}</button></div>
 ${
   q.filter
     ? `<div class="sxControls">${choose("th", "Rathaus", q.th, [["", "Alle Rathäuser"], ...halls.map((h) => [h, "RH " + h])])}${choose(
         "membership",
         "Mitgliedschaft",
         q.membership,
         [
           ["", "Alle Spieler"],
           ["current", "Aktuelle Mitglieder"],
           ["former", "Ehemalige"],
         ],
       )}${
         form
           ? ""
           : choose("match", "Gegner-Rathaus", q.match, [
               ["", "Alle Gegner"],
               ["same", "Gleiches RH"],
               ["up", "Höheres RH"],
               ["down", "Niedrigeres RH"],
               ["plus", "Gleich oder höher"],
             ])
       }<button data-action="clear">Zurücksetzen</button></div>`
     : ""
 }
 <div class="sxKpi">${form ? kpi("Ø Formwert", main.length ? fmt(main.reduce((n, p) => n + p.formIndex, 0) / main.length) : "–") + kpi("Mit Rang", main.length + " / " + rows.length) + kpi("Gute Basis", main.filter((p) => p.attacks >= good).length) : kpi("Angriffe", count) + kpi("Dreierquote", count ? pct(Math.round((100 * triples) / count)) : "–") + kpi("Ø Sterne", count ? fmt(total / count) : "–")}</div>
 <div class="sxControls sxSearch"><input type="search" aria-label="Spieler suchen" placeholder="Name oder Tag" data-field="search" value="${esc(q.search)}">${choose("sort", "Sortieren", q.sort, criteria)}<button aria-label="Sortierrichtung ändern" data-action="asc">${q.asc ? "↑" : "↓"}</button></div>
 <div class="sxList ${form ? "sxForm" : ""}"><div class="sxRow sxHead"><span>Spieler / RH</span>${form ? "<span>Relevante AG</span><span>Form</span><span>Trend</span>" : '<span>AG</span><span class="sxWide">Dreier</span><span>3★</span><span>Ø ★</span><span class="sxWide">Ø %</span><span>Verpasst</span>'}</div>
 ${
   page.rows
     .map((p, i) => {
       const n = (q.page - 1) * 12 + i,
         thin = form ? !p.qualified : p.attacks > 0 && p.attacks < 6;
       const note = form
         ? [
             p.rhBasis.length > 1 ? "Mehrere historische RH." : "",
             p.formProvisional
               ? "Vorläufige Zuverlässigkeit."
               : p.reliability == null
                 ? "Zuverlässigkeit offen."
                 : "",
             thin ? "Ohne Rang – zu wenige Angriffe oder unklare Zuverlässigkeit." : "",
           ]
             .filter(Boolean)
             .join(" ")
         : [
             thin ? "Kleine Stichprobe." : "",
             !p.missedComplete ? "Verpasste Angriffe nur teilweise belegt." : "",
             p.desSamples < p.attacks ? "Zerstörung nur teilweise erfasst." : "",
           ]
             .filter(Boolean)
             .join(" ");
       return (
         (form && thin && (n === main.length || !i)
           ? '<small class="sxSplit">Ohne Rang · eingeschränkte Datenbasis</small>'
           : "") +
         `<button class="sxRow" data-tag="${esc(p.tag)}" title="${esc(note)}"><span>${form && !thin ? n + 1 + ". " : ""}${esc(p.name)}<small>${p.th ? "RH " + esc(p.th) : "RH –"}${p.former ? " · ehem." : ""}${note ? " ⓘ" : ""}</small></span>${form ? `<span>${p.attacks}</span><b>${fmt(p.formIndex)}${p.formProvisional ? "*" : ""}${bar(p.formIndex)}</b><span class="${p.delta > 0 ? "sxUp" : ""}">${delta(p.delta)}</span>` : `<span>${p.attacks}</span><span class="sxWide">${p.threes}</span><b>${pct(p.hitRate)}${bar(p.hitRate)}</b><span>${fmt(p.averageStars)}</span><span class="sxWide">${fmt(p.destruction)}</span><span>${miss(p)}</span>`}</button>`
       );
     })
     .join("") || "<p>Keine passenden Leistungsdaten.</p>"
 }</div>
 ${pager(page, main.length + small.length)}${form ? `<small>Rang ab ${min} AG · ${rows.length - main.length - small.length} ohne gleichwertige Angriffe · * vorläufig</small>` : "<small>ⓘ Kleine Stichprobe oder Datenlücke · Details im Profil</small>"}`;
  }

  function drawProfile() {
    const { tag, tab, q } = profile;
    const previous = dialog.scrollTop;
    const focused = dialog.contains(document.activeElement) ? document.activeElement.dataset : null;
    const expanded = dialog.querySelector("details")?.open;
    const member = data.current.get(tag);
    const rr = profile.ranked || rankRows?.find((r) => cleanTag(r.player_tag) === tag),
      s = rr?.summary;
    const form = tab === "form",
      days = periods.some(([d]) => d === q.period) ? q.period : "30";
    const f = tab === "ranked" ? null : data.ranking(days, form ? q.type : "all").find((p) => p.tag === tag);
    const p = form || tab === "ranked" ? null : data.performance(q).rows.find((p) => p.tag === tag),
      hits = p?.hits || [];
    const name = member?.name || p?.name || f?.name || s?.name || tag;
    const rankedSummary = s
      ? `<h4>${esc(s.tierName || "Ranked")} · ${esc(s.seasonId)}</h4><small>${esc({ ranked: "Ranked", legend_modified: "Legenden mit Modifikatoren", legend1: "Legende I · Defense mit Abzug" }[s.mode] || "Format offen")} · ${rr.active ? "Laufend" : s.phase === "finished" ? "Abgeschlossen" : "Stand offen"}</small><div class="sxKpi">${kpi("Trophäen", fmt(s.totalTrophies)) + kpi("Angriffe", fmt(s.attack?.count)) + kpi("Defense", fmt(s.defense?.count))}</div>`
      : `<p>${request ? "Ranked wird geladen …" : "Kein Turnier verfügbar."}</p>`;
    let content = "";
    if (tab === "ranked")
      content =
        rankedSummary +
        `<button data-action="ranked">${s ? "Turnier & Kampflog" : "Zur Ranked-Statistik"} ↗</button>`;
    else if (form) {
      const values = [+days, Math.round((days * 2) / 3), Math.round(days / 3), 0].map((offset) => {
        const point = data.forms(days, q.type, offset).find((r) => r.tag === tag);
        return {
          t: data.now - offset * DAY,
          n: point?.attacks,
          y: point && point.attacks >= thresholds[days][0] && !point.formProvisional ? point.formIndex : null,
        };
      });
      content = `<div class="sxKpi">${kpi("Formwert", fmt(f?.formIndex), f?.qualified ? "Trend " + delta(f.delta) : "Ohne Rang") + kpi("Leistung", fmt(f?.performanceIndex), fmt(f?.attacks) + " relevante AG") + kpi("Zuverlässigkeit", pct(f?.reliability), f?.reliabilityProvisional ? "Vorläufig" : f?.reliabilityComplete ? "Bestätigt" : "Offen")}</div>
 <h4>Rollierender Formwert · ${days} Tage</h4>${chart([{ label: "Form", values, unit: " Punkte" }])}
 <p>65 % Angriffsleistung gegen gleiches RH und 35 % Zuverlässigkeit. Die Wilson-Untergrenze bewertet kurze Serien vorsichtig. Unter ${thresholds[days][0]} relevanten Angriffen bleibt der Wert ohne Rang.</p>
 ${f?.rhBasis.map((b) => `<p>RH ${b.townHall} gegen RH ${b.townHall} · ${b.attacks} AG</p>`).join("") || "Keine vergleichbaren Angriffe."}
 <small>${fmt(f?.performed)} ausgeführt · ${fmt(f?.missedKnown)} bestätigt verpasst · ${fmt(f?.excludedUnknownRH)} ohne RH-Zuordnung</small>`;
    } else {
      const breakdown = new Map();
      for (const a of hits) {
        const key = "RH " + (a.attacker_th || "–") + " → " + (a.defender_th || "–");
        const b = breakdown.get(key) || [0, 0];
        b[0]++;
        if (a.stars === 3) b[1]++;
        breakdown.set(key, b);
      }
      const page = paginate(hits, q.page, tab === "overview" ? 4 : 10);
      content = `<div class="sxKpi sxFour">${kpi("Angriffe", fmt(p?.attacks), typeName(q.type)) + kpi("Dreierquote", pct(p?.hitRate), fmt(p?.threes) + " Dreier") + kpi("Ø Sterne", fmt(p?.averageStars), pct(p?.destruction) + " Zerstörung") + kpi("Verpasst", miss(p))}</div>
 ${p && !p.missedComplete ? "<small>Offene Slots – nur bestätigte Ausfälle zählen. Sie gelten für alle Gegner-RH.</small>" : ""}
 ${p && p.desSamples < p.attacks ? `<small>Zerstörung für ${p.desSamples} von ${p.attacks} Angriffen bekannt.</small>` : ""}
 ${p && p.attacks < 6 ? "<small>Wenige Angriffe – Quote nur bedingt aussagekräftig.</small>" : ""}
 ${tab === "overview" ? `<button class="sxRank" data-key="tab" data-val="form">Form · ${days} Tage <b>${fmt(f?.formIndex)} · Trend ${delta(f?.delta)} ›</b></button>${rankedSummary}` : `<details><summary>Rathaus-Duelle · Dreier / AG</summary>${[...breakdown].map(([key, [n, t]]) => `<p>${esc(key)} · ${t} / ${n}</p>`).join("")}</details>`}
 <h4>${tab === "overview" ? "Letzte Angriffe" : "Angriffshistorie"}</h4>
 ${
   page.rows
     .map((a) => {
       const w = data.lookup.get(a.war_key);
       return `<div class="sxFocus"><span>${typeName(w.war_type)} · ${date(w.started_at)}<small>${esc(w.opponent_name)} · RH ${esc(a.attacker_th || "–")} → ${esc(a.defender_th || "–")}</small></span><b>${a.stars} ★　${pct(a.destruction)}</b></div>`;
     })
     .join("") || "<small>Keine dokumentierten Angriffe.</small>"
 }${tab === "players" ? pager(page, hits.length) : ""}`;
    }
    dialog.innerHTML = `<header><div><h3>${esc(name)}</h3><small>${esc(tag)} · RH ${esc(member?.townHall || p?.th || s?.townHallLevel || "–")} · ${data.members.has(tag) ? "Im Clan" : data.members.size ? "Ehemalig" : "Status offen"}</small></div><button data-action="close" aria-label="Profil schließen">✕</button></header>${tabs("tab", profileTabs, tab)}
 ${
   tab === "ranked"
     ? ""
     : `<div class="sxControls">${periodPicker(q, data, form)}${tabs(
         "type",
         form
           ? [
               ["all", "Gesamt"],
               ["cwl", "CWL"],
             ]
           : kinds,
         q.type,
       )}</div>${q.match ? "<button data-action='unmatch'>Gegnerfilter entfernen ×</button>" : ""}`
 }${content}`;
    if (focused) {
      const match = [...dialog.querySelectorAll("button,select,input")].find((el) =>
        ["key", "val", "field", "action", "page"].every((k) => el.dataset[k] === focused[k]),
      );
      match?.focus({ preventScroll: true });
    }
    if (expanded && dialog.querySelector("details")) dialog.querySelector("details").open = true;
    dialog.scrollTop = previous;
  }
  function update() {
    if (!data) return;
    const el = host(section);
    if (!el) return;
    const active = root.ownerDocument.activeElement,
      field = el.contains(active) && active.dataset.field,
      start = active?.selectionStart;
    const markup = section === "overview" ? overview() : list(states[section], section === "form");
    if (el._markup !== markup || !el.firstChild) {
      el.innerHTML = markup;
      el._markup = markup;
      if (field) {
        const input = el.querySelector('[data-field="' + field + '"]');
        input?.focus({ preventScroll: true });
        if (start != null) input?.setSelectionRange(start, start);
      }
    }
  }
  // Dialog state stays in memory. The browser entry contains no player or clan ID.
  const win = root.ownerDocument.defaultView;
  let pushed = false;
  win.addEventListener("popstate", () => {
    if (pushed) {
      pushed = false;
      if (dialog.open) dialog.close();
    }
  });
  function open(tag, tab, rankedRow) {
    if (!data) return;
    scroll = window.scrollY;
    returnFocus = root.ownerDocument.activeElement;
    profile = {
      tag,
      tab,
      ranked: rankedRow,
      q: { ...base(), ...(section === tab ? states[tab] : {}), page: 1 },
    };
    if (section === "history" || section === "compare") profile.q.period = "all";
    ranked();
    drawProfile();
    if (!dialog.open && dialog.showModal && !pushed) {
      try {
        win.history.pushState({ statsDrawer: true }, "");
        pushed = true;
      } catch {}
    }
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    dialog.scrollTop = 0;
  }
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    if (pushed && win.history.state?.statsDrawer) {
      pushed = false;
      win.history.back();
    }
    profile = null;
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    if (data && window.scrollY !== scroll) window.scrollTo(0, scroll);
  });
  function change(e) {
    const input = e.target;
    if (!input.closest?.(".sx") || !input.dataset.field) return;
    if ((e.type === "input") !== (input.type === "search")) return;
    const q = profile?.q || states[section],
      key = input.dataset.field;
    q[key] = key === "limit" ? Math.max(1, Math.min(9999, Math.floor(+input.value) || 1)) : input.value;
    if (key === "period" && data.runs.some((r) => r.id === q.period)) q.type = "cwl";
    if (key === "sort") q.asc = false;
    q.page = 1;
    profile ? drawProfile() : update();
  }
  root.addEventListener("input", change);
  root.addEventListener("change", change);
  root.addEventListener("keydown", (e) => {
    if (e.target.matches?.(".sx circle") && ["Enter", " "].includes(e.key)) {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }
  });
  root.addEventListener("click", (e) => {
    const button = e.target.closest?.(".sx button,.sx [data-note]");
    if (!button || !data) return;
    const { key, val, action, go, tag, page, note } = button.dataset;
    if (note) {
      const area = button.closest(".sxPlot,header");
      if (!area) return;
      let tip = area.querySelector("output");
      if (!tip) {
        tip = document.createElement("output");
        area.append(tip);
      } else if (tip.textContent === note) {
        tip.remove();
        return;
      }
      tip.textContent = note;
      return;
    }
    if (tag) return open(tag, section);
    if (go) {
      if (go !== "ranked") states.players = { ...base(), type: go };
      navigate(go === "ranked" ? "ranked" : "players");
      return;
    }
    if (action === "close") return dialog.close();
    if (action === "ranked") {
      returnFocus = null;
      const row = profile.ranked || rankRows?.find((r) => cleanTag(r.player_tag) === profile.tag);
      dialog.close();
      profile = null;
      scroll = window.scrollY;
      navigate("ranked");
      if (row) openRanked(row);
      return;
    }
    const q = profile?.q || states[section];
    if (!q) return;
    if (key === "tab") {
      profile.tab = val;
      if (val === "form") {
        if (!thresholds[q.period]) q.period = "30";
        if (q.type === "normal") q.type = "all";
        q.match = "";
      }
      dialog.scrollTop = 0;
    }
    if (key === "type") {
      q.type = val;
      if (val !== "cwl" && data.runs.some((r) => r.id === q.period)) q.period = "30";
    }
    if (action === "unmatch") q.match = "";
    if (action === "filter") q.filter = !q.filter;
    if (action === "clear")
      Object.assign(q, { membership: section === "form" ? "current" : "", th: "", match: "" });
    if (action === "asc") q.asc = !q.asc;
    if (action !== "filter") q.page = Number(page) || 1;
    profile ? drawProfile() : update();
    if (page && !profile) host(section).scrollIntoView?.({ block: "start" });
    if (page && profile) dialog.querySelector("h4")?.scrollIntoView?.({ block: "center" });
  });
  return {
    reset,
    open,
    refreshRanked() {
      rankTime = 0;
      request = null;
      if (section === "overview" || profile) ranked();
    },
    openRankedProfile: (row) => open(cleanTag(row.player_tag), "ranked", row),
    render(next, model) {
      const ctx = context(),
        signature = JSON.stringify([ctx.clanId, ctx.memberTags, ctx.memberProfiles]);
      section = next;
      if (!root.classList.contains("active") && !profile) return;
      if (!data || source !== model.wars || identity !== signature || Date.now() - data.now > 60000) {
        source = model.wars;
        identity = signature;
        data = createEvidence({ ...model, ...ctx });
        if (profile) drawProfile();
      }
      update();
    },
  };
}

// Shared presentation primitives for the comparison and archive modules.
export const statsUI = { kpi, bar, choose, tabs, periodPicker, pager, chart, hint, fmt, pct, date, miss };
