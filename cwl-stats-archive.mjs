import { summarizeCwlGroup } from "./cwl-group-core.mjs?v=1.71.1";
import { groupCwlRuns, cleanTag } from "./cwl-stats-core.mjs?v=1.71.1";
const outcomes = { win: "Sieg", loss: "Niederlage", draw: "Unentschieden" };
export function archiveModel(wars, groups = [], clanTag) {
  const byKey = new Map();
  for (const row of groups) {
    const g = summarizeCwlGroup(row.group_json);
    if (!g || row.clan_tag !== clanTag || (g.clanTag && g.clanTag !== clanTag)) continue;
    // A partial archive with only two recorded teams cannot prove a final rank.
    const matches = g.rounds.flatMap((r) => r.matches.filter((m) => m.available));
    const pairs = new Set(matches.map((m) => [m.clan.tag, m.opponent.tag].sort().join("/")));
    g.complete =
      g.complete &&
      [6, 8].includes(g.clans.length) &&
      pairs.size === (g.clans.length * g.warCount) / 2 &&
      pairs.size === matches.length &&
      matches.every((m) => m.clan.destructionPercentage != null && m.opponent.destructionPercentage != null);
    for (const round of g.rounds)
      for (const m of round.matches) {
        if (!m.available || !m.warTag || ![m.clan.tag, m.opponent.tag].includes(clanTag)) continue;
        byKey.set("cwl:" + m.warTag, {
          day: round.day,
          match: m,
          home: m.clan.tag === clanTag,
          g,
          id: row.season + "-" + g.rounds.flatMap((r) => r.matches.map((m) => m.warTag)).join(","),
        });
      }
  }
  const all = wars
    .filter((w) => Number.isFinite(Date.parse(w.started_at)))
    .map((w) => {
      const info = byKey.get(w.war_key);
      const key = w.rounds?.flat?.().find((t) => t && t !== "#0");
      const m = info?.match,
        own = info?.home ? m?.clan : m?.opponent,
        enemy = info?.home ? m?.opponent : m?.clan;
      const final = w.finalized === true && m?.state === "warEnded";
      const diff =
        final &&
        [own.stars, enemy.stars, own.destructionPercentage, enemy.destructionPercentage].every(
          Number.isFinite,
        )
          ? own.stars - enemy.stars || own.destructionPercentage - enemy.destructionPercentage
          : null;
      const result = w.result ?? (diff == null ? null : diff > 0 ? "win" : diff < 0 ? "loss" : "draw");
      return {
        ...w,
        info,
        result,
        ours: w.ours ?? own?.stars,
        theirs: w.theirs ?? enemy?.stars,
        groupOwn: own,
        groupEnemy: enemy,
        league_run_id: info?.id || w.league_run_id || key,
      };
    })
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  const lookup = new Map(all.map((w) => [w.war_key, w]));
  const runs = groupCwlRuns(all).map((run) => {
    const days = run.warKeys.map((k) => lookup.get(k)),
      group = days.find((w) => w.info)?.info.g;
    return { ...run, wars: days, group, own: group?.clans.find((c) => c.tag === clanTag) };
  });
  return { lookup, all, runs };
}
export async function readReport(sb, clan, w) {
  const { data, error } = await sb
    .from("cwl_stat_wars")
    .select("clan_id,war_key,updated_at,report")
    .eq("clan_id", clan)
    .eq("war_key", w.war_key)
    .maybeSingle();
  if (
    error ||
    !data ||
    data.clan_id !== clan ||
    data.war_key !== w.war_key ||
    data.updated_at !== w.updated_at
  )
    throw Error("snapshot");
  return data.report?.version === 1 ? data.report : null;
}
export function archiveViews(ui) {
  const { tabs, choose, esc, fmt, date, pct, hint, pager, paginate, size, periodPicker, kinds } = ui;
  const running = (w, r) =>
    w.finalized === false &&
    w.source === "api" &&
    (r?.state || w.war_state) === "inWar" &&
    Date.parse(r?.end || w.end_time) > Date.now();
  const result = (w, r) =>
    w.finalized !== true
      ? running(w, r)
        ? "Laufend"
        : "Abschluss offen"
      : outcomes[r?.result || w.result] || "Ergebnis offen";
  const versus = (a, b) => esc(a ?? "–") + " : " + esc(b ?? "–") + " ★";
  const war = (w) =>
    `<button class="sxFocus" data-war="${esc(w.war_key)}">${String(w.badge || "").startsWith("https://api-assets.clashofclans.com/") ? `<img width="34" alt="" src="${esc(w.badge)}">` : ""}<span>${w.info || w.day ? "Tag " + esc(w.info?.day || w.day) + " · " : ""}${esc(w.opponent_name || w.opponent_tag || "Gegner offen")}<small>${date(w.started_at)} · ${fmt(w.team_size)} vs. ${fmt(w.team_size)}</small></span><b>${result(w)}<small>${versus(w.ours, w.theirs)}</small></b></button>`;
  function history(data, q, timeline) {
    const nav = tabs(
      "mode",
      [
        ["curve", "Verlauf"],
        ["archive", "Kriegsarchiv"],
      ],
      q.mode,
    );
    if (q.mode === "curve")
      return (
        nav +
        `<div class="sxControls">${tabs("type", kinds, q.type)}${periodPicker(q, data, false)}</div>` +
        timeline(data, q) +
        `<button data-key="mode" data-val="archive">Kriege ansehen ↗</button>`
      );
    const cwl = q.side === "cwl",
      source = data.archive;
    const list = cwl
      ? source.runs
      : source.all.filter(
          (w) =>
            w.war_type === "normal" &&
            (!q.result || (w.finalized === true && w.result === q.result)) &&
            (!q.search || (w.opponent_name || "").toLowerCase().includes(q.search.toLowerCase())) &&
            (q.span === "all" || data.now - Date.parse(w.started_at) <= +q.span * 86400000),
        );
    const page = paginate(list, q.page, size());
    return (
      nav +
      tabs(
        "side",
        [
          ["normal", "Clankriege"],
          ["cwl", "CWL-Saisons"],
        ],
        q.side,
      ) +
      (cwl
        ? ""
        : `<div class="sxControls"><input type="search" data-field="search" aria-label="Gegner suchen" placeholder="Gegner suchen" value="${esc(q.search)}">${choose("result", "Ergebnis", q.result, [["", "Alle Ergebnisse"], ...Object.entries(outcomes)])}${choose("span", "Archivzeitraum", q.span, [["all", "Gesamtes Archiv"], ...[30, 90, 180, 365].map((n) => [n, n + " Tage"])])}</div><small>Lokales Archiv · nur bestätigte Ergebnisse im Filter</small>`) +
      pager(page, list.length) +
      (page.rows
        .map((w) =>
          cwl
            ? `<button class="sxFocus" data-run="${esc(w.id)}"><span>${esc(w.season)} · ${date(w.firstAt)} – ${date(w.lastAt)}<small>${w.days} Kriegstage${w.inferred ? " · zeitlich gruppiert" : ""}</small></span><b>${w.own ? groupLabel(w) : "Details ›"}</b></button>`
            : war(w),
        )
        .join("") || "<p>Keine passenden Kriege.</p>") +
      pager(page, list.length)
    );
  }
  const groupLabel = (r) =>
    (r.group.complete ? "Platz " : "Zwischenstand ") + r.own.position + " · " + r.own.stars + " ★";
  function season(run) {
    if (!run) return "Durchgang nicht mehr verfügbar.";
    return (
      `<h4>${date(run.firstAt)} – ${date(run.lastAt)}</h4>${run.wars.map(war).join("")}` +
      (run.group
        ? `<h4>Gruppe · ${run.group.complete ? "Endstand" : "vorläufig"}</h4>${run.group.clans.map((c) => `<div class="sxFocus"><span>${c.position}. ${esc(c.name)}</span><b>${c.stars} ★ · ${c.wins} Siege</b></div>`).join("")}`
        : "<p>Keine eindeutige Gruppenzuordnung. Liga und Platz bleiben offen.</p>")
    );
  }
  function report(data, detail) {
    const { key, report: r, q } = detail,
      w = data.archive.lookup.get(key);
    if (!w) return "Dieser Krieg ist nicht mehr verfügbar.";
    const fallback = (t) => ({ name: t?.name, destruction: t?.destructionPercentage, used: t?.attacks });
    const own = r?.own || fallback(w.groupOwn),
      enemy = r?.enemy || fallback(w.groupEnemy);
    const hits = data.logs.get(key) || [],
      members = new Map();
    for (const p of [...(own.lineup || []), ...(enemy.lineup || [])]) members.set(p.tag, p);
    const ours = hits.map((a) => ({
      attacker: a.attacker_tag,
      defender: a.defender_tag,
      stars: a.stars,
      destruction: a.destruction,
      order: r?.orders?.[a.attacker_tag]?.[a.attack_order - 1],
      own: true,
    }));
    for (const a of hits) {
      if (!members.has(a.attacker_tag))
        members.set(a.attacker_tag, { name: a.attacker_name, tag: a.attacker_tag, th: a.attacker_th });
      if (a.defender_tag && !members.has(a.defender_tag))
        members.set(a.defender_tag, { name: a.defender_name, tag: a.defender_tag, th: a.defender_th });
    }
    const theirs = r?.defenses || [],
      log = [...ours, ...theirs],
      tags = new Set([...ours.map((a) => a.attacker), ...(own.lineup || []).map((p) => p.tag)]);
    for (const entry of data.missedEvents.filter((e) => e.war_key === key)) {
      tags.add(entry.player_tag);
      if (!members.has(entry.player_tag))
        members.set(entry.player_tag, { name: entry.player_name, tag: entry.player_tag });
    }
    const player = (t) => {
      const p = members.get(t),
        label = (p?.position ? "#" + esc(p.position) + " " : "") + esc(p?.name || t || "Unbekannt");
      return tags.has(t) && data.authorized.has(cleanTag(t))
        ? `<button data-tag="${esc(t)}">${label}</button>`
        : label;
    };
    const gaps = [
      !r && "Kein gespeicherter API-Bericht. Kartenpositionen und gegnerische Angriffe können fehlen.",
      r &&
        [own.stars, enemy.stars, own.destruction, enemy.destruction].some((v) => v == null) &&
        "Sterne oder Zerstörung fehlen.",
      r && !r.ownBalanced && "Eigene Angriffsbilanz offen.",
      r && !r.enemyLogComplete && "Gegnerlog nicht abschließend bestätigt.",
      log.some((a) => a.order == null) && "Ohne Reihenfolge am Ende.",
    ]
      .filter(Boolean)
      .join(" ");
    const title =
      `<small>${date(w.started_at)} · ${fmt(w.team_size)} vs. ${fmt(w.team_size)} · ${result(w, r)} ${detail.loading ? "Bericht lädt …" : detail.failed ? "Stand nicht abrufbar. Statistik aktualisieren." : gaps ? hint("Datenlage", gaps) : ""}</small><div class="sxScore"><b>${esc(own.name || data.clanName || "Unser Clan")}</b><strong>${versus(own.stars ?? w.ours, enemy.stars ?? w.theirs)}</strong><b>${esc(enemy.name || w.opponent_name || "Gegner")}</b></div>` +
      tabs(
        "view",
        [
          ["score", "Statistik"],
          ["line", "Aufstellung"],
          ["log", "Kriegslog"],
        ],
        q.view,
      );
    const line = (a, def = false) =>
      `<span>${player(def ? a.attacker : a.defender)} · ${fmt(a.stars)} ★ · ${pct(a.destruction)}</span>`;
    if (q.view === "score") {
      const row = (name, a, b) => `<tr><td>${a}</td><th>${name}</th><td>${b}</td></tr>`;
      const used = (t) => fmt(t.used) + " / " + (r?.slots && w.team_size ? r.slots * w.team_size : "–");
      return (
        title +
        `<table><tbody>${row("Zerstörung", pct(own.destruction), pct(enemy.destruction))}${row("AG / möglich", used(own), used(enemy))}${row("Im Log", ours.length || (own.used === 0 ? 0 : "–"), theirs.length || (enemy.used === 0 ? 0 : "–"))}${[3, 2, 1, 0].map((n) => row(n + " ★", ...[ours, theirs].map((l) => (l.length ? l.filter((a) => a.stars === n).length : "–")))).join("")}</tbody></table><small>Sternverteilung der dokumentierten Angriffe. Striche stehen für fehlende Belege.</small>`
      );
    }
    if (q.view === "log") {
      log.sort((a, b) =>
        a.order == null
          ? b.order == null
            ? 0
            : 1
          : b.order == null
            ? -1
            : (a.order - b.order) * (q.reverse ? -1 : 1),
      );
      const page = paginate(log, q.page, size());
      return (
        title +
        `<button data-action="reverse">${q.reverse ? "Neueste zuerst" : "Älteste zuerst"}</button>` +
        pager(page, log.length) +
        (page.rows
          .map(
            (a) =>
              `<div class="sxEvent"><small class="${a.own ? "sxGold" : "sxBlue"}">${a.own ? "Eigen" : "Gegner"} · Nr. ${fmt(a.order)}</small>${player(a.attacker)} → ${line(a)}</div>`,
          )
          .join("") || "Keine Angriffe belegt.") +
        pager(page, log.length)
      );
    }
    const home = q.team === "own",
      def = q.direction === "def",
      team = home ? own : enemy,
      complete = w.finalized === true && (home ? r?.ownBalanced : r?.enemyLogComplete);
    const lineup = team.lineup?.slice() || [...members.values()].filter((p) => tags.has(p.tag) === home);
    const page = paginate(
      lineup.sort((a, b) => a.position - b.position),
      q.page,
      size(),
    );
    return (
      title +
      tabs(
        "team",
        [
          ["own", "Eigener Clan"],
          ["enemy", "Gegner"],
        ],
        q.team,
      ) +
      tabs(
        "direction",
        [
          ["off", "Angriffe"],
          ["def", "Verteidigung"],
        ],
        q.direction,
      ) +
      pager(page, lineup.length) +
      (page.rows
        .map((p) => {
          const list = log.filter((a) => p.tag === (def ? a.defender : a.attacker)),
            slots = r?.slots === (w.war_type === "cwl" ? 1 : 2) ? r.slots : null,
            missed = home
              ? data.missedEvents.find((e) => e.war_key === key && e.player_tag === p.tag)?.missed_count
              : null;
          return `<div class="sxEvent">${player(p.tag)} · RH ${fmt(p.th)}<small>${list.length ? list.length + " belegt" : "Kein Eintrag"} ${def ? "" : missed ? " · " + fmt(missed) + " verpasst" : slots && list.length < slots && (complete || (running(w, r) && team.used === (home ? ours : theirs).length)) ? " · " + (slots - list.length) + (running(w, r) ? " offen" : " verpasst") : ""}</small>${list.map((a) => line(a, def)).join("<br>")}</div>`;
        })
        .join("") || "Keine Aufstellung belegt.") +
      pager(page, lineup.length)
    );
  }
  return { history, season, report };
}
