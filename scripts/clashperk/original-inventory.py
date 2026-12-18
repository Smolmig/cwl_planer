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
        wars, events = {}, {}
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
        eligible = {"wars": len(wars), "ownKeys": len(eown), "enemyKeys": len(ekeys - eown),
                    "missedRecords": len(emissed), "missedSum": sum(emissed.values()),
                    "excludedForeignClanWars": len(foreign - set(wars)), "excludedRecentWars": len(recent - set(wars)),
                    "missedWithoutAttackLog": len(missed) - len(emissed),
                    "digests": {"ownAttacks": digest(own_lines), "hits": digest(hit_lines), "missed": digest(missed_lines)}}
    print(json.dumps({"total": total, "union": union, "eligible": eligible, "files": files}, indent=1, ensure_ascii=False))
