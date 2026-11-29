"""Synthetic PG17 concurrency checks; run ONLY in disposable CI database."""
import os
import subprocess
import json

BASE = ["docker", "exec", "-i", os.environ["PG_CONTAINER"], "psql", "-X",
        "-U", "postgres", "-d", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"]
OWNER = "33333333-3333-4333-8333-333333333333"
SOURCE = "cccccccc-1111-4111-8111-111111111111"
TARGET = "abcdefab-1111-4111-8111-111111111111"


def run(sql, check=True):
    return subprocess.run(BASE + ["-c", sql], stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True, check=check, timeout=15)


def send(proc, sql):
    proc.stdin.write(sql + "\n")
    proc.stdin.flush()


def close(proc):
    if proc.poll() is None:
        try:
            send(proc, "ROLLBACK;")
            send(proc, r"\q")
            proc.wait(timeout=5)
        except (BrokenPipeError, subprocess.TimeoutExpired):
            proc.kill()
            proc.wait()


# All fixture rows are synthetic. Do not use this script with a hosted DB.
run(f"""
INSERT INTO public.cwl_clans VALUES ('{TARGET}','Concurrency target','#PYQ','{OWNER}');
INSERT INTO public.cwl_clan_memberships VALUES ('{TARGET}','{OWNER}','owner');
INSERT INTO public.cwl_cloud_profiles(clan_id,profile_json,data_version,revision)
VALUES ('{TARGET}',public.synthetic_empty_profile('Concurrency target'),9,1);
UPDATE private.cwl_portable_backup_v2_release SET enabled=true WHERE singleton;
""")
witness = json.loads(run(f"""
SET request.jwt.claim.sub='{OWNER}'; SET ROLE authenticated;
SELECT public.cwl_backup_v2_export(ARRAY['{SOURCE}'::uuid]);
""").stdout)
payload = json.dumps(witness["snapshot"], separators=(",", ":")).replace("'", "''")
receipt = witness["server_receipt"]["id"]
call = f"""
SET request.jwt.claim.sub='{OWNER}'; SET ROLE authenticated;
SELECT public.cwl_backup_v2_restore('{receipt}'::uuid,'{payload}'::jsonb,
 ARRAY['{TARGET}'::uuid],ARRAY[1]::bigint[],ARRAY[repeat('a',64)],
 true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN_V2');
"""
# The source remains alive: apply is ineligible even without contention.
# Locks precede the complete target/source revalidation. In these cases we
# assert the precise busy error, no partial writes, and prompt release.
for label, hold in [
    ("legacy advisory lock", f"SELECT pg_advisory_xact_lock(hashtextextended('{TARGET}',424242));"),
    ("raffle writer", "LOCK TABLE public.cwl_goldpass_raffles IN ROW EXCLUSIVE MODE;"),
    ("campaign writer", "LOCK TABLE public.cwl_activity_campaigns IN ROW EXCLUSIVE MODE;"),
    ("target profile writer", f"SELECT revision FROM public.cwl_cloud_profiles WHERE clan_id='{TARGET}' FOR UPDATE;"),
    ("membership writer", f"SELECT role FROM public.cwl_clan_memberships WHERE clan_id='{TARGET}' AND user_id='{OWNER}' FOR UPDATE;"),
]:
    proc = subprocess.Popen(BASE, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, bufsize=1)
    try:
        send(proc, "BEGIN; " + hold + " SELECT 'ready';")
        for _ in range(4):
            line = proc.stdout.readline()
            if line.strip() == "ready":
                break
        else:
            raise AssertionError(f"Could not acquire synthetic {label} lock")
        result = run("SET statement_timeout='5s'; " + call, check=False)
        assert result.returncode != 0, (label, result.stdout)
        assert ("Backup restore is busy" in result.stdout or
                "could not obtain lock" in result.stdout), (label, result.stdout)
        assert run(f"SELECT revision FROM public.cwl_cloud_profiles WHERE clan_id='{TARGET}'").stdout.strip() == "1"
        assert run(f"SELECT count(*) FROM private.cwl_portable_v2_restore_checkpoints WHERE target_clan_id='{TARGET}'").stdout.strip() == "0"
        print(f"PASS: {label} rejected without mutation")
    finally:
        close(proc)
run("UPDATE private.cwl_portable_backup_v2_release SET enabled=false WHERE singleton;")
