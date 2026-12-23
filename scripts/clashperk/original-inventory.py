#!/usr/bin/env python3
"""Independent inventory of ClashPerk XLSX exports (stdlib only, read-only, no upload, no network).

Counts what is IN the files, with plain Python and without any app code, so imported results can be compared with
numbers that do not come from the importer. Output contains ONLY counts (no names, tags, Discord IDs or file bytes);
file names are replaced by the order they were given. Run it locally on private originals, never in public CI.

  python3 scripts/clashperk/original-inventory.py /path/to/export1.xlsx /path/to/folder_or.zip ...
"""
import json, re, sys, zipfile, io
import xml.etree.ElementTree as ET
from pathlib import Path

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"

def col(ref):
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group(0):
        n = n * 26 + ord(ch) - 64
    return n - 1

def sheets_of(data):
    z = zipfile.ZipFile(io.BytesIO(data))
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
            shared.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels")).iter(REL + "Relationship")}
    out = []
    for s in wb.find("m:sheets", NS):
        target = rels[s.get("{%s}id" % NS["r"])].lstrip("/")
        target = target if target.startswith("xl/") else "xl/" + target
        rows = []
        for row in ET.fromstring(z.read(target)).iter("{%s}row" % NS["m"]):
            cells = {}
            for c in row.findall("m:c", NS):
                v = c.find("m:v", NS)
                if c.get("t") == "inlineStr":
                    val = "".join(t.text or "" for t in c.iter("{%s}t" % NS["m"]))
                elif v is None or v.text is None:
                    val = None
                elif c.get("t") == "s":
                    val = shared[int(v.text)]
                elif c.get("t") in ("str", "e", "b"):
                    val = v.text
                else:
                    val = float(v.text)
                    val = int(val) if val == int(val) else val
                cells[col(c.get("r"))] = val
            rows.append([cells.get(i) for i in range(max(cells) + 1)] if cells else [])
        out.append((s.get("name"), rows))
    return out

def inventory(sheets):
    first_name, first = sheets[0]
    head = first[0] if first else []
    info = {}
    info["sheetCount"] = len(sheets)
    if len(head) > 5 and head[4] == "War ID" and head[5] == "Attack Order":
        body = [r for r in first[1:] if r]
        keys = {(r[4], r[5]) for r in body}
        own = {(r[4], r[5]) for r in body if r[15] == 1}
        info.update(kind="attack-log", rawRows=len(body), warIds=len({r[4] for r in body}), uniqueAttackKeys=len(keys),
                    ownKeys=len(own), enemyKeys=len(keys - own),
                    warTypes={t: len({r[4] for r in body if r[24] == t}) for t in sorted({str(r[24]) for r in body})})
    elif len(head) > 8 and head[4] == "War ID" and head[8] == "Missed":
        body = [r for r in first[1:] if r and r[4] is not None]
        uniq = {}
        for r in body:
            uniq[(r[4], r[1], r[6])] = r[8]
        info.update(kind="missed", rawRows=len(body), uniqueRecords=len(uniq), missedSum=sum(v or 0 for v in uniq.values()),
                    warIds=len({k[0] for k in uniq}))
    else:
        info.update(kind="other", firstSheetRows=max(len(first) - 1, 0))
    return info

def collect(paths):
    blobs = []
    for p in paths:
        p = Path(p)
        files = sorted(p.rglob("*")) if p.is_dir() else [p]
        for f in files:
            if f.suffix.lower() == ".zip":
                z = zipfile.ZipFile(f)
                blobs += [z.read(n) for n in sorted(z.namelist()) if n.lower().endswith(".xlsx") and not n.startswith("__MACOSX")]
            elif f.suffix.lower() == ".xlsx":
                blobs.append(f.read_bytes())
    return blobs

def _arg(name, default=None):
    if name in sys.argv:
        i = sys.argv.index(name)
        value = sys.argv[i + 1]
        del sys.argv[i:i + 2]
        return value
    return default

SEASON_KEYS = {"Town Hall": "th", "Total Donated": "donated", "Total Received": "received", "Versus Attacks": "versusAttacks",
               "Trophies Gained": "trophies", "Season-End Trophies": "endTrophies", "Versus-Trophies Gained": "versus",
               "War-Stars Gained": "warStars", "CWL-Stars Gained": "cwlStars", "Gold Looted": "gold", "Elixir Looted": "elixir",
               "Dark Elixir Looted": "dark", "Clan Games": "games", "Capital Gold Looted": "loot", "Capital Gold Contributed": "contributed"}
MEMBER_KEYS = {"Town-Hall": "th", "Trophies": "trophies", "ROLE": "role", "War Preference": "preference", "League Tier": "tier",
               "Lab Upgrades Done": "labPercent", "Hero Upgrades Done": "heroPercent"}
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()

def _cell(v):
    if isinstance(v, float) and v == int(v):
        v = int(v)
    return str(v)

def _norm(s):
    import unicodedata
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", str(s or ""))).strip().casefold()

def _zip_day(data):
    """Export day proven by the ZIP entries (all plausible, year >= 2020, at most two consecutive days): the later day."""
    days = sorted({(i.date_time[0], i.date_time[1], i.date_time[2]) for i in zipfile.ZipFile(io.BytesIO(data)).infolist()})
    if not days or days[0][0] < 2020:
        return None
    from datetime import date
    a, b = date(*days[0]), date(*days[-1])
    return b.isoformat() if (b - a).days <= 1 else None

def additional(parsed, blobs, clan, wars, wmeta, events, eown, personal, emissed, digest, today):
    """Independent expectation for wars with a complete missed log, Season Stats and Clan Members. Header NAMES, not column
    positions, define every value; the rules are the documented ones. Output: counts and hashes only."""
    # 1. wars whose own attacks + missed entries fill every slot of the team (the only ones that may claim a complete missed log)
    slots = {}
    for (war, tag), n in personal.items():
        slots.setdefault(war, {})[tag] = slots.get(war, {}).get(tag, 0) + n
    for (war, tag, _t), n in emissed.items():
        slots.setdefault(war, {})[tag] = slots.get(war, {}).get(tag, 0) + n
    complete = []
    for war in wars:
        size, wtype, _started, _opp = wmeta[war]
        cap = 1 if str(wtype).lower() == "cwl" else 2
        sl = slots.get(war, {})
        if size and len(sl) == size and all(c == cap for c in sl.values()):
            complete.append(_cell(war))
    # 2. clan names ClashPerk pairs with this tag, and the players the files themselves prove as members
    names, known = set(), {e["attacker"] for k, e in events.items() if e["home"] == 1}
    known |= {k[1] for k in emissed}
    for sheets in parsed:
        for name, rows in sheets:
            m = re.search(r"^(.*) \((#[A-Z0-9]+)\)$", name or "")
            if m and m.group(2) == clan:
                names.add(_norm(m.group(1)))
                head = rows[0] if rows else []
                if "Wars Participated" in head and head[1] == "Tag":
                    known |= {r[1] for r in rows[1:] if r and len(r) > 1 and r[1]}
        first = sheets[0][1]
        if first and len(first[0]) > 5 and first[0][4] == "War ID" and first[0][5] == "Attack Order":
            for r in first[1:]:
                if r and len(r) > 17 and r[16] == clan and r[17]:
                    names.add(_norm(r[17]))
    out = {"completeMissedWars": len(complete), "completeMissedWarsDigest": digest(complete)}
    seasons, members = [], []
    for sheets, data in zip(parsed, blobs):
        name, rows = sheets[0]
        head = rows[0] if rows else []
        body = [r + [None] * (len(head) - len(r)) for r in rows[1:] if r]
        if head[:6] == ["Name", "Tag", "Discord", "Username", "ID", "Current Clan"] and "Total Donated" in head:
            m = re.match(r"^(\d\d?) ([A-Z][a-z]{2}) [\u2013-] (\d\d?) ([A-Z][a-z]{2}) (20\d\d)$", name)
            if not m:
                continue
            ey = int(m.group(5)); sm, em = MONTHS.index(m.group(2)) + 1, MONTHS.index(m.group(4)) + 1
            sy = ey - 1 if sm > em else ey
            scope = "%04d-%02d-%02d/%04d-%02d-%02d" % (sy, sm, int(m.group(1)), ey, em, int(m.group(3)))
            name_rows = sum(1 for r in body if _norm(r[5]) in names)
            kept = [r for r in body if r[1] in known]
            lines = []
            for r in kept:
                for i, h in enumerate(head):
                    if h in SEASON_KEYS and r[i] is not None and r[i] != "":
                        lines.append("|".join([scope, r[1], SEASON_KEYS[h], _cell(r[i])]))
            seasons.append({"rows": len(body), "nameRows": name_rows, "known": len(kept),
                            "strong": name_rows * 2 >= len(body) and len(kept) * 2 >= len(body), "digest": digest(lines)})
        elif [h for h in head[:3]] == ["NAME", "TAG", "Discord"] and name == "All Members" and len(sheets) == 3:
            day = _zip_day(data)
            # Documented bounds for the export day: not after today (UTC), not before the oldest war of the clan (else 2020-01-01).
            lowest = min((m[2] for m in wmeta.values()), default="2020-01-01")
            usable = day is not None and lowest <= day <= today
            kept = {r[1] for r in body if r[1] in known} if usable else set()
            ach = head.index("Gold Grab")
            # Heroes, pets and equipment appear on several sheets: one value per player and field; a differing second value
            # would be a contradiction in the export (counted, the import refuses such a file).
            cells, conflicts = {}, 0
            def put(tag, field, value):
                nonlocal conflicts
                if (tag, field) in cells and cells[(tag, field)] != value:
                    conflicts += 1
                cells[(tag, field)] = value
            for si, fixed in ((0, 14), (1, 4), (2, 3)):
                shead = sheets[si][1][0]
                if shead[:2] != ["NAME", "TAG"]:
                    continue
                for r in sheets[si][1][1:]:
                    if not r or r[1] not in kept:
                        continue
                    r = r + [None] * (len(shead) - len(r))
                    if si == 0:
                        for i, h in enumerate(shead[:fixed]):
                            if h in MEMBER_KEYS and r[i] is not None:
                                put(r[1], MEMBER_KEYS[h], _cell(r[i]))
                    for j in range(fixed, len(shead)):
                        if r[j] is not None:
                            put(r[1], ("achievement:" if si == 0 and j >= ach else "level:") + shead[j], _cell(r[j]))
            lines = ["|".join([str(day), t, f, v]) for (t, f), v in cells.items()]
            fields = {}
            for line in lines:
                key = line.split("|")[2]
                fields[key] = fields.get(key, 0) + 1
            members.append({"rows": len(body), "known": len(kept), "day": day, "usable": usable, "fields": len(fields), "conflicts": conflicts, "digest": digest(lines)})
    out.update(seasons=seasons, members=members)
    out.update(other_evidence(parsed, clan, wmeta, events, digest, today))
    return out

LEAGUE_KEYS = {"Town Hall": "th", "Wars Participated": "wars", "Number of Attacks": "attacks", "Total Stars": "stars", "True Stars": "trueStars",
               "Total Dest": "damage", "Three Stars": "three", "Two Stars": "two", "One Stars": "one", "Zero Stars": "zero", "Missed": "missed",
               "Total Defenses": "defenses", "Defensive Stars": "defStars", "Total Defensive Destruction": "defDamage",
               "Lower TH Hits (Dips)": "dips", "Upper TH Hits (Reaches)": "reaches",
               "Avg. Target Position": "avgPosition", "Avg. Target Distance": "avgDistance"}
WAR_KEYS = {"Town Hall": "th", "Wars Participated": "wars", "Number of Attacks": "attacks", "Total Stars": "stars", "True Stars": "trueStars",
            "Total Dest": "damage", "Three Stars": "three", "Two Stars": "two", "One Stars": "one", "Zero Stars": "zero", "Missed": "missed",
            "Total Defenses": "defenses", "Total Def Stars": "defStars", "Total Def Dest": "defDamage",
            "Avg. Target Position": "avgPosition", "Avg. Target Distance": "avgDistance", "Avg. TH Distance": "avgThDistance"}
RANK_KEYS = {"Rank": "rank", "Attacks": "attacks", "Stars": "bonusInclusiveStars", "Destruction": "damage"}
ROUND_KEYS = {"Round": "round", "Attacks": "attacks", "Stars": "stars", "Destruction": "destruction", "Opponent Attacks": "enemyAttacks",
              "Opponent Stars": "enemyStars", "Opponent Destruction": "enemyDestruction"}
DEFENSE_KEYS = {"True Stars": "trueStars", "Defensive Stars": "defStars", "Defensive Destruction": "defDamage"}
RAID_KEYS = {"Total Loot": "loot", "Attack Limit": "limit", "Bonus Attack Limit": "bonus", "Attacks Used": "attacks",
             "Attacks Missed": "missed", "Participation": "participation", "Weekends": "weekends"}
CAPITAL_KEYS = {"League": "tier", "Total Loot": "loot", "Total Attacks": "attacks", "Raids Completed": "raids",
                "Offensive Reward": "offense", "Defensive Reward": "defense", "Trophy Gained": "change"}

def _rows(rows):
    return [r + [None] * (len(rows[0]) - len(r)) for r in rows[1:] if r and any(x is not None for x in r)]

def _fields(head, row, keys):
    return [(keys[h], _cell(row[i])) for i, h in enumerate(head) if h in keys and i < len(row) and row[i] is not None and row[i] != ""]

def other_evidence(parsed, clan, wmeta, events, digest, today):
    """Independent expectation for CWL Stats (summary, ranking, rounds, per-round sheets), War Stats and Clan Capital Stats.
    Values are mapped by header NAME. A CWL round is matched to the clan's own CWL war by opponent tag AND the set of own
    attacks (attacker, defender, stars); only a unique match counts. Output: counts and hashes only."""
    from datetime import date, timedelta
    own = {}
    for (war, _order), e in events.items():
        if e["home"] == 1:
            own.setdefault(war, set()).add((e["attacker"], e["defender"], e["stars"]))
    out, war_files, raid_files, weekends = {}, [], [], {}
    lines = {"round": [], "defense": [], "ranking": [], "league": [], "capital": []}
    for sheets in parsed:
        name, rows = sheets[0]
        head = rows[0] if rows else []
        tagged = (re.search(r"\((#[A-Z0-9]+)\)$", name or "") or [None, None])[1] == clan
        if len(sheets) == 10 and tagged and head[:2] == ["Name", "Tag"] and "Wars Participated" in head and sheets[1][1][0][:1] == ["Rank"]:
            rounds = _rows(sheets[2][1]); rhead = sheets[2][1][0]
            matched = {}
            for r in rounds:
                n = int(r[0]); opp = r[rhead.index("Opponent Tag")]
                dhead = sheets[2 + n][1][0]; drows = _rows(sheets[2 + n][1])
                mine = {(d[dhead.index("Attacker Tag")], d[dhead.index("Defender Tag")], d[dhead.index("Stars")]) for d in drows if d[dhead.index("Defender Tag")]}
                cands = [w for w, m in wmeta.items() if str(m[1]).lower() == "cwl" and m[3] == opp and own.get(w) == mine]
                if len(cands) == 1:
                    matched[n] = cands[0]
            if len(matched) != 7:
                out["cwlStatsUnmatchedRounds"] = 7 - len(matched)
                continue
            anchor = _cell(matched[1])
            for r in rounds:
                n = int(r[0]); key = _cell(matched[n])
                lines["round"] += ["|".join([key, clan, f, v]) for f, v in _fields(rhead, r, ROUND_KEYS)] + ["|".join([key, clan, "anchor", anchor])]
                dhead = sheets[2 + n][1][0]
                for d in _rows(sheets[2 + n][1]):
                    if d[dhead.index("Defender Tag")]:
                        lines["defense"] += ["|".join([key, d[dhead.index("Attacker Tag")], f, v]) for f, v in _fields(dhead, d, DEFENSE_KEYS)]
            khead = sheets[1][1][0]
            for r in _rows(sheets[1][1]):
                lines["ranking"] += ["|".join([anchor, r[khead.index("Tag")], f, v]) for f, v in _fields(khead, r, RANK_KEYS)]
            for r in _rows(rows):
                lines["league"] += ["|".join([anchor, r[head.index("Tag")], f, v]) for f, v in _fields(head, r, LEAGUE_KEYS)]
        elif len(sheets) == 1 and tagged and head[:4] == ["Name", "Tag", "Town Hall", "Wars Participated"] and "Total Def Stars" in head:
            war_files.append(digest(["|".join([r[head.index("Tag")], f, v]) for r in _rows(rows) for f, v in _fields(head, r, WAR_KEYS)]))
        elif len(sheets) == 1 and tagged and head[:3] == ["Name", "Tag", "Total Loot"] and "Weekends" in head and "Attacks Used" in head:
            raid_files.append((head, _rows(rows)))
        elif len(sheets) == 1 and tagged and head[:3] == ["Weekend", "League", "Total Loot"]:
            for r in _rows(rows):
                d = r[0]
                if not isinstance(d, str) or not re.match(r"^20\d\d-\d\d-\d\d$", d):
                    continue
                dd = date.fromisoformat(d)
                if dd.weekday() == 4 and dd + timedelta(days=4) <= date.fromisoformat(today):
                    weekends.setdefault(d, []).append((r[head.index("Total Loot")], r[head.index("Total Attacks")]))
                    lines["capital"] += ["|".join([d, clan, f, v]) for f, v in _fields(head, r, CAPITAL_KEYS)]
    # Raids: ONE weekend is dated through the unique capital weekend with the same loot and attack totals; several weekends
    # are an undated snapshot of their own (never dated, never added).
    for head, rows in raid_files:
        count = {r[head.index("Weekends")] for r in rows}
        tag, loot_i, used_i = head.index("Tag"), head.index("Total Loot"), head.index("Attacks Used")
        if count == {1}:
            loot, used = sum(r[loot_i] for r in rows), sum(r[used_i] for r in rows)
            hits = [d for d, v in weekends.items() if len(v) == 1 and v[0] == (loot, used)]
            if len(hits) == 1:
                lines.setdefault("raid", []).extend("|".join([hits[0], r[tag], f, v]) for r in rows for f, v in _fields(head, r, RAID_KEYS))
        else:
            war_files_raid = digest(["|".join([r[tag], f, v]) for r in rows for f, v in _fields(head, r, RAID_KEYS)])
            out.setdefault("evidence", {}).setdefault("raid@undated", {"files": 0, "digests": []})
            out["evidence"]["raid@undated"]["files"] += 1
            out["evidence"]["raid@undated"]["digests"].append(war_files_raid)
    for k, v in lines.items():
        if v:
            out.setdefault("evidence", {})[k] = {"lines": len(v), "digest": digest(v)}
    if war_files:
        out.setdefault("evidence", {})["war@undated"] = {"files": len(war_files), "digests": war_files}
    return out

if __name__ == "__main__":
    clan = _arg("--clan")
    now_arg = _arg("--now")
    blobs = collect(sys.argv[1:])
    if not blobs:
        sys.exit("usage: original-inventory.py FILE_OR_FOLDER_OR_ZIP ...")
    try:
        parsed = [sheets_of(b) for b in blobs]
    except Exception:
        sys.exit("Eine Datei ist keine lesbare XLSX-Datei.")
    files = [inventory(x) for x in parsed]
    # Union over ALL attack-log files (several exports of the same period overlap): the number an import must not exceed.
    keys, own = set(), set()
    for sheets in parsed:
        head = sheets[0][1][0] if sheets[0][1] else []
        if len(head) > 5 and head[4] == "War ID" and head[5] == "Attack Order":
            for r in sheets[0][1][1:]:
                if r:
                    keys.add((r[4], r[5]))
                    if r[15] == 1:
                        own.add((r[4], r[5]))
    union = {"warIds": len({k[0] for k in keys}), "uniqueAttackKeys": len(keys), "ownKeys": len(own), "enemyKeys": len(keys - own)}
    missed = {}
    for sheets in parsed:
        head = sheets[0][1][0] if sheets[0][1] else []
        if len(head) > 8 and head[4] == "War ID" and head[8] == "Missed":
            for r in sheets[0][1][1:]:
                if r and r[4] is not None:
                    missed[(r[4], r[1], r[6])] = r[8] or 0
    union.update(missedRecords=len(missed), missedSum=sum(missed.values()))
    total = {"files": len(files), "sheets": sum(f["sheetCount"] for f in files),
             "attackLogRawRows": sum(f.get("rawRows", 0) for f in files if f["kind"] == "attack-log"),
             "missedRecords": sum(f.get("uniqueRecords", 0) for f in files if f["kind"] == "missed")}
    # What an import of THESE files may and must take for ONE clan, defined only by the documented rules (no app code):
    # rows of another clan are not ours; a war that started less than 3 days before "now" is not finished history yet.
    eligible = None
    if clan:
        from datetime import datetime, timedelta, timezone
        now = datetime.fromisoformat(now_arg.replace("Z", "+00:00")) if now_arg else datetime.now(timezone.utc)
        limit = now - timedelta(days=3)
        import hashlib, math
        wars, events, wmeta = {}, {}, {}
        foreign, recent = set(), set()
        for sheets in parsed:
            head = sheets[0][1][0] if sheets[0][1] else []
            if len(head) > 5 and head[4] == "War ID" and head[5] == "Attack Order":
                for r in sheets[0][1][1:]:
                    if not r:
                        continue
                    r = r + [None] * (25 - len(r))
                    if r[16] != clan:
                        foreign.add(r[4])
                        continue
                    started = datetime(1899, 12, 30, tzinfo=timezone.utc) + timedelta(days=float(r[22]))
                    if started > limit:
                        recent.add(r[4])
                        continue
                    wars[r[4]] = True
                    wmeta[r[4]] = (r[23], r[24], started.date().isoformat(), r[19])
                    # The same attack may appear in several exports: merge, a later file only fills missing fields.
                    cur = events.setdefault((r[4], r[5]), {})
                    for name, value in (("home", r[15]), ("attacker", r[6]), ("defender", r[7]), ("stars", r[8]), ("gained", r[9]),
                                        ("dest", r[10]), ("position", r[2]), ("target", r[13]), ("th", r[3]), ("targetTh", r[14])):
                        if cur.get(name) is None:
                            cur[name] = value
        ekeys = set(events)
        eown = {k for k, v in events.items() if v["home"] == 1}
        def cell(v):
            if v is None:
                return ""
            return str(int(v)) if float(v) == int(v) else str(v)
        def rnd(v):
            return str(int(math.floor(float(v) + 0.5)))
        # Value digests over the eligible, independently normalised tuples (never printed, only hashed).
        # Own attacks store the destruction ROUNDED (statistics), attack-log evidence stores it EXACTLY as exported.
        own_lines, hit_lines, personal = [], [], {}
        for (war, order) in sorted(events):
            e = events[(war, order)]
            hit_lines.append("|".join([cell(war), cell(order), cell(e["home"]), e["attacker"], e["defender"], cell(e["stars"]),
                                       cell(e["dest"]), cell(e["gained"]), cell(e["position"]), cell(e["target"]), cell(e["th"]), cell(e["targetTh"])]))
            if e["home"] == 1:
                personal[(war, e["attacker"])] = personal.get((war, e["attacker"]), 0) + 1
                own_lines.append("|".join([cell(war), e["attacker"], str(personal[(war, e["attacker"])]), e["defender"], cell(e["stars"]),
                                           rnd(e["dest"]), cell(e["th"]), cell(e["targetTh"])]))
        digest = lambda lines: hashlib.sha256("\n".join(sorted(lines)).encode()).hexdigest()[:16]
        emissed = {k: v for k, v in missed.items() if k[0] in wars}
        missed_lines = ["|".join([cell(k[0]), k[1], cell(v)]) for k, v in emissed.items()]
        extra = additional(parsed, blobs, clan, wars, wmeta, events, eown, personal, emissed, digest, now.date().isoformat())
        eligible = {"wars": len(wars), "ownKeys": len(eown), "enemyKeys": len(ekeys - eown),
                    "missedRecords": len(emissed), "missedSum": sum(emissed.values()),
                    "excludedForeignClanWars": len(foreign - set(wars)), "excludedRecentWars": len(recent - set(wars)),
                    "missedWithoutAttackLog": len(missed) - len(emissed),
                    "digests": {"ownAttacks": digest(own_lines), "hits": digest(hit_lines), "missed": digest(missed_lines)},
                    **extra}
    print(json.dumps({"total": total, "union": union, "eligible": eligible, "files": files}, indent=1, ensure_ascii=False))
