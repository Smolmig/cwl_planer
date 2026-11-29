"""Run exclusively in the isolated CI PostgreSQL container after setup/cases."""
import os
import subprocess
import time

BASE = ["docker", "exec", "-i", os.environ["PG_CONTAINER"], "psql",
        "-X", "-U", "postgres", "-d", "postgres", "-qAt",
        "-v", "ON_ERROR_STOP=1"]
TARGET = "00000000-0000-4000-8000-000000000001"
OTHER = "00000000-0000-4000-8000-000000000002"
ACTOR = "00000000-0000-4000-8000-000000000099"
RECEIPT = "00000000-0000-4000-8000-000000000098"
SOURCE = '{"clans":[{"source_clan_id":"00000000-0000-4000-8000-000000000011","clash_tag":"#PYP"}]}'
MULTI = '{"clans":[{"source_clan_id":"00000000-0000-4000-8000-000000000011","clash_tag":"#PYP"},{"source_clan_id":"00000000-0000-4000-8000-000000000012","clash_tag":"#PYP"}]}'
GUARD_ERROR = "Replacement clan already contains raffle, member metadata or strategic planning data"


def query(sql, check=True):
    return subprocess.run(BASE + ["-c", sql], check=check, text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=15)


def session():
    return subprocess.Popen(BASE, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, bufsize=1)


def send(proc, sql):
    proc.stdin.write(sql + "\n")
    proc.stdin.flush()


def wait_until_blocked(name, child):
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        result = query("select count(*) from pg_stat_activity where "
                       f"application_name='{name}' and wait_event_type='Lock' "
                       "and cardinality(pg_blocking_pids(pid))>0")
        if result.stdout.strip() == "1":
            return
        if child.poll() is not None:
            raise AssertionError("Restore exited before waiting for clan parent lock: "
                                 + child.communicate(timeout=2)[0])
        time.sleep(0.1)
    raise AssertionError("Restore did not wait for the concurrent child insert")


def close(proc):
    if proc.poll() is None:
        try:
            send(proc, "ROLLBACK;")
            send(proc, r"\q")
            proc.wait(timeout=5)
        except (BrokenPipeError, subprocess.TimeoutExpired):
            proc.kill()
            proc.wait()


def late_insert(multi):
    # Start with a target that was empty at preview, then hold a newly inserted
    # child row uncommitted while the actual apply worker attempts FOR UPDATE.
    holder = session()
    restore = None
    name = "fixture_restore_multi" if multi else "fixture_restore_single"
    try:
        send(holder, f"BEGIN; INSERT INTO public.cwl_goldpass_raffles VALUES ('{TARGET}'); SELECT 'ready';")
        assert holder.stdout.readline().strip() == "ready", "Child insert did not start"
        if multi:
            call = (f"private.cwl_restore_witnessed_multi_member_worker('{RECEIPT}',"
                    f"'{MULTI}'::jsonb,0,ARRAY['{TARGET}'::uuid,'{OTHER}'::uuid],"
                    f"'{TARGET}',1,repeat('a',64),true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN')")
        else:
            call = (f"private.cwl_restore_witnessed_pristine_clan_worker('{RECEIPT}',"
                    f"'{SOURCE}'::jsonb,'{TARGET}',1,repeat('a',64),true,"
                    "'RESTORE_ORIGINAL_TO_EMPTY_CLAN')")
        restore = subprocess.Popen(BASE + ["-c",
            f"SET application_name='{name}'; SELECT set_config('fixture.actor','{ACTOR}',false); SELECT {call}"],
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        wait_until_blocked(name, restore)
        send(holder, "COMMIT; SELECT 'committed';")
        assert holder.stdout.readline().strip() == "committed"
        out = restore.communicate(timeout=15)[0]
        assert restore.returncode != 0 and GUARD_ERROR in out, out
        assert query(f"SELECT count(*) FROM public.cwl_goldpass_raffles WHERE clan_id='{TARGET}'").stdout.strip() == "1"
        print(f"{name}: committed concurrent insert is visible and restore rejects it")
    finally:
        if restore is not None and restore.poll() is None:
            restore.kill()
            restore.wait()
        close(holder)
        query(f"DELETE FROM public.cwl_goldpass_raffles WHERE clan_id='{TARGET}'")


def parent_first():
    # Test the actual FK lock relationship used by the apply guard for all
    # seven tables: an insert cannot pass the locked clan parent.
    holder = session()
    try:
        send(holder, f"BEGIN; SELECT id FROM public.cwl_clans WHERE id='{TARGET}' FOR UPDATE; SELECT 'ready';")
        assert holder.stdout.readline().strip() == TARGET
        assert holder.stdout.readline().strip() == "ready"
        for table in ("cwl_goldpass_raffles", "cwl_activity_campaigns",
                      "cwl_activity_member_marks", "cwl_activity_account_links",
                      "cwl_strategic_assignments", "cwl_strategic_recompute_claims", "cwl_normal_war_details"):
            result = query(f"SET lock_timeout='500ms'; INSERT INTO public.{table} VALUES ('{TARGET}')", check=False)
            assert result.returncode != 0 and "lock timeout" in result.stdout, (table, result.stdout)
        print("All seven immediate child foreign keys respect the restore parent lock")
    finally:
        close(holder)


late_insert(False)
late_insert(True)
parent_first()
