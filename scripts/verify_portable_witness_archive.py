#!/usr/bin/env python3
"""Fail-closed recovery audit for private-origin receipts in encrypted DB dumps.

This NEVER publishes a private row. Capture/prepare files are stored ONLY inside
the pre-encryption workspace and the decrypted, disposable restore workspace.
It proves the plaintext rows of the independently dumped private schema are
actually recoverable from the encrypted offsite artifact, not that a simple
user-provided JSON SHA is a cryptographic server signature.

Usage:
  python3 scripts/verify_portable_witness_archive.py capture DIR
  python3 scripts/verify_portable_witness_archive.py prepare DIR
  python3 scripts/verify_portable_witness_archive.py verify-db DIR

Legacy archives without a manifest must be handled by the workflow's explicit
legacy-only path, NEVER as full portable-origin disaster provenance.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

MANIFEST = "portable-origin-offsite-manifest.json"
REQUIRED = (
    "private.cwl_portable_backup_witnesses",
    "private.cwl_portable_fresh_clan_recovery_checkpoints",
    "private.cwl_portable_history_recovery_checkpoints",
    "private.cwl_portable_multi_clan_recovery_sessions",
    "private.cwl_portable_plan_apply_checkpoints",
)
IDENT = r'"?[A-Za-z_][A-Za-z_0-9]*"?'
COPY_RE = re.compile(
    r"^COPY\s+(" + IDENT + r"\." + IDENT + r")\s*\(([^)]*)\)\s+FROM\s+stdin;\s*$",
    re.I,
)
CREATE_RE = re.compile(
    r"^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(" +
    IDENT + r"\." + IDENT + r")\s*\(", re.I,
)
SAFE_IDENT = re.compile(r"^[a-z_][a-z_0-9]*$")
MANIFEST_VERSION = 1
CATALOG = "package6-catalog.txt"
ARCHIVE_TABLE = "public.cwl_normal_war_details"
PACKAGE6_PRIVATE = (
    "private.cwl_portable_backup_v2_witnesses",
    "private.cwl_portable_v2_restore_checkpoints",
    "private.cwl_portable_backup_v2_release",
    "private.cwl_normal_war_archive_release",
)
PACKAGE6_COLUMNS = {
    PACKAGE6_PRIVATE[0]: "id owner_user_id source_clan_ids source_clash_tags payload_sha256 snapshot_at created_at",
    PACKAGE6_PRIVATE[1]: "id actor_user_id source_clan_id target_clan_id source_receipt_id source_digest before_fingerprint before_snapshot source_rows before_revision after_revision created_at",
    PACKAGE6_PRIVATE[2]: "singleton enabled",
    PACKAGE6_PRIVATE[3]: "singleton enabled",
    ARCHIVE_TABLE: "clan_id source_clash_tag war_key started_at ended_at report captured_at",
}
PACKAGE6_COLUMNS = {k: set(v.split()) for k, v in PACKAGE6_COLUMNS.items()}
GRIND_CATALOG = "grind-catalog.txt"
GRIND_RELEASE = "private.cwl_grind_donation_release"
GRIND_PUBLIC = (
    "public.cwl_grind_donation_checkpoints",
    "public.cwl_grind_donation_events",
)
GRIND_COLUMNS = {
    GRIND_PUBLIC[0]: set("clan_id source_clash_tag player_tag observed_from observed_to present counter".split()),
    GRIND_PUBLIC[1]: set("clan_id source_clash_tag player_tag interval_from interval_to amount reason".split()),
    GRIND_RELEASE: set("singleton enabled rejoin_reset_verified".split()),
}


class AuditError(Exception):
    pass


def fail(message):
    raise AuditError(message)


def table_name(raw):
    return raw.replace('"', "").lower()


def schema_tables(path):
    result = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        match = CREATE_RE.match(line.strip())
        if match:
            result.add(table_name(match.group(1)))
    return result


def copy_sections(path):
    """Parse COPY text sections with exact multiplicities (never print rows)."""
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    found = {}
    i = 0
    while i < len(lines):
        match = COPY_RE.match(lines[i].rstrip("\r\n"))
        if not match:
            i += 1
            continue
        table = table_name(match.group(1))
        columns = [c.strip().replace('"', "").lower()
                   for c in match.group(2).split(",")]
        if not columns or not all(SAFE_IDENT.fullmatch(c) for c in columns):
            fail("Invalid COPY column projection")
        if table in found:
            fail("Repeated COPY table section in one SQL dump")
        header = lines[i]
        i += 1
        row_lines = []
        while i < len(lines) and lines[i].rstrip("\r\n") != r"\.":
            row_lines.append(lines[i].rstrip("\r\n"))
            i += 1
        if i == len(lines):
            fail("Truncated COPY block in protected SQL dump")
        terminator = lines[i]
        i += 1
        found[table] = {
            "columns": columns,
            "rows": row_lines,
            "sql": header + "".join(row + "\n" for row in row_lines) + terminator,
        }
    return found


def fingerprint(columns, rows):
    # COPY string representation is PostgreSQL's own serialization. Sorting
    # prevents false mismatches from changed heap order on the recovered DB.
    data = "columns:" + ",".join(columns) + "\n"
    data += "".join(row + "\n" for row in sorted(rows))
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def sha_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def paths(root):
    return {n: root / n for n in (
        "schema.sql", "data.sql", "auth-data.sql",
        "private-schema.sql", "private-data.sql", MANIFEST,
        "private-schema-local.sql", "private-data-local.sql", CATALOG, GRIND_CATALOG,
    )}


def inventory(root):
    files = paths(root)
    for required in ("schema.sql", "data.sql", "auth-data.sql",
                     "private-schema.sql", "private-data.sql"):
        if not files[required].is_file() or not files[required].stat().st_size:
            fail("Missing sealed-backup prerequisite: " + required)
    private_schema = schema_tables(files["private-schema.sql"])
    primary_schema = schema_tables(files["schema.sql"])
    if not set(REQUIRED).issubset(private_schema):
        fail("Explicit private schema dump has no complete witness/recovery definitions")
    extra = copy_sections(files["private-data.sql"])
    primary = copy_sections(files["data.sql"])
    if not set(REQUIRED).issubset(extra):
        fail("Explicit private data dump is missing a required zero-or-more-row COPY table")
    if not private_schema.issubset(extra):
        fail("Explicit private dump silently omitted a private database table")
    if any(not k.startswith("private.") for k in extra):
        fail("Private-only data export contains other tenant schemas")
    if any(k.startswith("private.") and k not in extra for k in primary):
        fail("Primary dump carries unexpected unprotected private data sections")
    # A source schema containing only some of the private tables is dangerous:
    # replaying all definitions from the explicit dump could clobber objects.
    present = private_schema & primary_schema
    if present and present != private_schema:
        fail("Partial private schema in default dump cannot be safely merged")
    schema_source = "default" if present else "explicit"
    # The dedicated private dump is the authoritative source of latest
    # protected receipts, even if the broad default dump contains older rows.
    selected = dict(extra)
    table_details = {}
    for table, section in sorted(selected.items()):
        table_details[table] = {
            "source": "explicit",
            "columns": section["columns"],
            "rows": len(section["rows"]),
            "sha256": fingerprint(section["columns"], section["rows"]),
        }
    manifest = {
        "format": "cwl-private-origin-offsite-audit",
        "version": MANIFEST_VERSION,
        "schema_source": schema_source,
        "private_schema_sha256": sha_file(files["private-schema.sql"]),
        "private_data_sha256": sha_file(files["private-data.sql"]),
        "tables": table_details,
        "origin_witness_rows":
            table_details["private.cwl_portable_backup_witnesses"]["rows"],
    }
    # Preserve old manifests exactly. The package-6 family is all-or-none:
    # even an empty report or witness table must have a COPY section.
    detected = set(PACKAGE6_COLUMNS) & (private_schema | primary_schema | set(extra) | set(primary))
    catalog_count = None
    if files[CATALOG].exists():
        raw = files[CATALOG].read_text(encoding="utf-8").strip()
        if raw not in ("0", "5"):
            fail("Package 6 catalog is incomplete or changed during capture")
        catalog_count = int(raw)
        manifest["package6_catalog_sha256"] = sha_file(files[CATALOG])
    if detected or catalog_count == 5:
        if catalog_count == 0:
            fail("Package 6 dump does not match the source catalog")
        if not set(PACKAGE6_PRIVATE).issubset(private_schema & set(extra)):
            fail("Package 6 private recovery schema or COPY missing")
        if ARCHIVE_TABLE not in primary_schema or ARCHIVE_TABLE not in primary:
            fail("Package 6 normal war archive schema or COPY missing")
        archive = primary[ARCHIVE_TABLE]
        for table in PACKAGE6_COLUMNS:
            section = archive if table == ARCHIVE_TABLE else extra[table]
            columns = section["columns"]
            if len(columns) != len(set(columns)) or set(columns) != PACKAGE6_COLUMNS[table]:
                fail("Package 6 incomplete COPY projection: " + table)
        for table in PACKAGE6_PRIVATE[2:]:
            if len(extra[table]["rows"]) != 1:
                fail("Package 6 release singleton missing or duplicated: " + table)
        manifest["package6"] = {
            "archive": {
                "columns": archive["columns"],
                "rows": len(archive["rows"]),
                "sha256": fingerprint(archive["columns"], archive["rows"]),
            },
            "private_tables": sorted(PACKAGE6_PRIVATE),
        }
    # Separate all-or-none ledger family, including empty checkpoints/events.
    # Older sealed artifacts without this family retain their exact manifest.
    detected_grind = set(GRIND_COLUMNS) & (private_schema | primary_schema | set(extra) | set(primary))
    grind_count = None
    if files[GRIND_CATALOG].exists():
        raw = files[GRIND_CATALOG].read_text(encoding="utf-8").strip()
        if raw not in ("0", "3"):
            fail("Grind ledger catalog is incomplete or changed during capture")
        grind_count = int(raw)
        manifest["grind_catalog_sha256"] = sha_file(files[GRIND_CATALOG])
    if detected_grind or grind_count == 3:
        if grind_count != 3:
            fail("Grind ledger dump does not match the independent source catalog")
        if GRIND_RELEASE not in private_schema or GRIND_RELEASE not in extra:
            fail("Grind release schema or COPY missing")
        if not set(GRIND_PUBLIC).issubset(primary_schema & set(primary)):
            fail("Grind checkpoint or event schema or COPY missing")
        for table, expected_columns in GRIND_COLUMNS.items():
            section = extra[table] if table == GRIND_RELEASE else primary[table]
            columns = section["columns"]
            if len(columns) != len(set(columns)) or set(columns) != expected_columns:
                fail("Grind incomplete COPY projection: " + table)
        if len(extra[GRIND_RELEASE]["rows"]) != 1:
            fail("Grind release singleton missing or duplicated")
        manifest["grind"] = {
            "public_tables": {
                table: {
                    "columns": primary[table]["columns"],
                    "rows": len(primary[table]["rows"]),
                    "sha256": fingerprint(primary[table]["columns"], primary[table]["rows"]),
                } for table in GRIND_PUBLIC
            },
            "private_tables": [GRIND_RELEASE],
        }
    return files, primary_schema, private_schema, primary, extra, selected, manifest


def capture(root):
    files, *rest = inventory(root)
    manifest = rest[-1]
    files[MANIFEST].write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    # The manifest is sensitive audit material and never uploaded unencrypted.
    try:
        files[MANIFEST].chmod(0o600)
    except OSError:
        pass
    print("OFFSITE-ORIGIN CAPTURE: protected table projections and sorted-row "
          "digests sealed inside encrypted backup; witness rows: " +
          str(manifest["origin_witness_rows"]))
    if manifest["origin_witness_rows"] == 0:
        print("::warning::No original portable witness has been issued yet. "
              "A total DB-loss recovery point cannot certify a future file "
              "until its original receipt is included in a later successful archive.")


def validated_manifest(root):
    files, primary_schema, private_schema, primary, extra, selected, fresh = inventory(root)
    if not files[MANIFEST].is_file():
        fail("No encrypted offsite witness manifest; this is a legacy DR archive")
    try:
        sealed = json.loads(files[MANIFEST].read_text(encoding="utf-8"))
    except (ValueError, UnicodeError):
        fail("Malformed encrypted witness manifest")
    if sealed != fresh or sealed.get("version") != MANIFEST_VERSION:
        fail("Protected private dump or its witness inventory changed since encryption")
    return files, primary_schema, private_schema, primary, extra, selected, sealed


def strip_private_copy_blocks(sql):
    """Remove earlier private COPY blocks before the sealed private replay."""
    lines = sql.splitlines(keepends=True)
    kept = []
    index = 0
    removed = 0
    while index < len(lines):
        match = COPY_RE.match(lines[index].rstrip("\r\n"))
        if match and table_name(match.group(1)).startswith("private."):
            removed += 1
            index += 1
            while index < len(lines) and lines[index].rstrip("\r\n") != r"\.":
                index += 1
            if index == len(lines):
                fail("Primary SQL COPY block is truncated; refusing restore")
            index += 1
            continue
        kept.append(lines[index])
        index += 1
    return "".join(kept), removed


def prepare(root):
    files, primary_schema, private_schema, primary, extra, selected, manifest = validated_manifest(root)
    if manifest["schema_source"] == "default":
        schema_sql = "-- private schema is already in the primary SQL archive\n"
    else:
        schema_sql = files["private-schema.sql"].read_text(encoding="utf-8")
        # A different schema could have created private without its tables.
        schema_sql = re.sub(r"(?m)^CREATE SCHEMA private;",
                            "CREATE SCHEMA IF NOT EXISTS private;", schema_sql)
    # The preceding Auth deduplication step writes data-local.sql. Synthetic
    # tests may use data.sql as their primary stream.
    default_local = root / "data-local.sql"
    if not default_local.is_file():
        default_local.write_text(files["data.sql"].read_text(encoding="utf-8"),
                                 encoding="utf-8")
    primary_clean, removed = strip_private_copy_blocks(
        default_local.read_text(encoding="utf-8"))
    default_local.write_text(primary_clean, encoding="utf-8")
    # Restore from the explicitly sealed, later private snapshot, exactly once.
    data_sql = "".join(x["sql"] for name, x in sorted(extra.items()))
    files["private-schema-local.sql"].write_text(schema_sql, encoding="utf-8")
    files["private-data-local.sql"].write_text(data_sql, encoding="utf-8")
    print("OFFSITE-ORIGIN PREPARE: authoritative explicit private tables; "
          "older private COPY blocks removed: " + str(removed))

def read_restored_rows(table, columns):
    if not (table.startswith("private.") or table == ARCHIVE_TABLE or table in GRIND_PUBLIC) or not all(SAFE_IDENT.fullmatch(c) for c in columns):
        fail("Unsafe private SQL comparison identifiers")
    if not all(SAFE_IDENT.fullmatch(part) for part in table.split(".")):
        fail("Unsafe private SQL table identifier")
    command = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
               "-c", "COPY " + table + " (" + ",".join(columns) + ") TO STDOUT;"]
    env = os.environ.copy()
    env["PGOPTIONS"] = env.get("PGOPTIONS", "") + " -c TimeZone=UTC -c DateStyle=ISO,MDY -c IntervalStyle=postgres"
    try:
        result = subprocess.run(command, capture_output=True, text=True,
                                check=False, env=env, timeout=70)
    except (OSError, subprocess.TimeoutExpired):
        fail("Disposable PostgreSQL witness check did not run")
    if result.returncode:
        fail("Restored private table is unavailable or has incompatible columns")
    return result.stdout.splitlines()


def verify_private_rls(table):
    # A restored private witness must never become accessible with RLS off.
    if not all(SAFE_IDENT.fullmatch(x) for x in table.split(".")):
        fail("Invalid relation in security check")
    result = subprocess.run(
        ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c",
         "SELECT relrowsecurity,"
         "has_table_privilege('anon',oid,'SELECT'),"
         "has_table_privilege('authenticated',oid,'UPDATE'),"
         "has_table_privilege('authenticated',oid,'DELETE') "
         "FROM pg_class WHERE oid='" + table + "'::regclass;"],
        capture_output=True, text=True, check=False, timeout=20,
    )
    if result.returncode or result.stdout.strip() != "t|f|f|f":
        fail("Restored private origin relation has unsafe RLS or direct write/read privileges: " + table)


def verify_package6_rls(table):
    if table not in PACKAGE6_COLUMNS and table not in GRIND_COLUMNS:
        fail("Unexpected package 6 or Grind security relation")
    all_priv = "SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER"
    auth_priv = "INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER" if table == ARCHIVE_TABLE else all_priv
    query = (
        "SELECT relrowsecurity,"
        "has_table_privilege('anon',oid,'" + all_priv + "'),"
        "has_table_privilege('authenticated',oid,'" + auth_priv + "'),"
        "has_table_privilege('service_role',oid,'" + all_priv + "'),"
        "has_table_privilege('authenticated',oid,'SELECT') "
        "FROM pg_class WHERE oid='" + table + "'::regclass;"
    )
    result = subprocess.run(
        ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", query],
        capture_output=True, text=True, check=False, timeout=20,
    )
    expected = "t|f|f|f|t" if table == ARCHIVE_TABLE else "t|f|f|f|f"
    if result.returncode or result.stdout.strip() != expected:
        fail("Restored package 6 relation has unsafe RLS or grants: " + table)


def verify_db(root):
    files, _, _, _, _, _, manifest = validated_manifest(root)
    if not files["private-schema-local.sql"].is_file() or not files["private-data-local.sql"].is_file():
        fail("Private-schema/data restoration was never prepared")
    for table, expected in sorted(manifest["tables"].items()):
        rows = read_restored_rows(table, expected["columns"])
        if len(rows) != expected["rows"] or fingerprint(expected["columns"], rows) != expected["sha256"]:
            fail("Recovered private table rows differ from sealed offsite copy: " + table)
    for table in REQUIRED:
        verify_private_rls(table)
    if "package6" in manifest:
        expected = manifest["package6"]["archive"]
        rows = read_restored_rows(ARCHIVE_TABLE, expected["columns"])
        if len(rows) != expected["rows"] or fingerprint(expected["columns"], rows) != expected["sha256"]:
            fail("Recovered normal war archive differs from sealed offsite copy")
        for table in PACKAGE6_COLUMNS:
            verify_package6_rls(table)
        print("PASS: exact package 6 archive and private recovery tables; restored RLS and direct grants verified.")
    if "grind" in manifest:
        for table, expected in sorted(manifest["grind"]["public_tables"].items()):
            rows = read_restored_rows(table, expected["columns"])
            if len(rows) != expected["rows"] or fingerprint(expected["columns"], rows) != expected["sha256"]:
                fail("Recovered Grind ledger differs from sealed offsite copy: " + table)
        for table in GRIND_COLUMNS:
            verify_package6_rls(table)
        print("PASS: exact Grind checkpoints, events and release table; restored RLS and direct grants verified.")
    print("PASS: independent encrypted offsite artifact restored EVERY private "
          "table byte-for-byte (order-independent), including original receipt "
          "and multi-clan recovery checkpoints; witness rows: " +
          str(manifest["origin_witness_rows"]))


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 2 or argv[0] not in ("capture", "prepare", "verify-db"):
        print("Usage: verify_portable_witness_archive.py capture|prepare|verify-db DIR",
              file=sys.stderr)
        return 2
    try:
        root = Path(argv[1])
        if argv[0] == "capture":
            capture(root)
        elif argv[0] == "prepare":
            prepare(root)
        else:
            verify_db(root)
    except AuditError as exc:
        print("::error::Protected origin backup validation failed: " + str(exc),
              file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
