"""Real GoTrue / PostgREST authorization UAT; disposable loopback stack only."""
import concurrent.futures
import json
import os
import secrets
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

api = os.environ["API_URL"].rstrip("/")
db = os.environ["DB_URL"]
anon = os.environ["ANON_KEY"]
service = os.environ["SERVICE_ROLE_KEY"]
for value, schemes in [(api, ("http", "https")), (db, ("postgres", "postgresql"))]:
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme not in schemes or parsed.hostname not in ("localhost", "127.0.0.1", "::1"):
        raise RuntimeError("Only a disposable loopback Supabase stack is allowed")
# Disable ambient HTTP proxies, and never send local credentials to a redirect.
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
def http(path, token, body=None, admin=False):
    key = service if admin else anon
    request = urllib.request.Request(
        api + path, data=None if body is None else json.dumps(body).encode(),
        headers={"apikey": key, "Authorization": "Bearer " + token,
                 "Content-Type": "application/json"},
    )
    try:
        with opener.open(request, timeout=20) as res:
            raw = res.read()
            return res.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        return error.code, None

def require(condition, label):
    if not condition:
        raise AssertionError(label)
def ok(result, label):
    status, data = result
    require(200 <= status < 300, label + ": HTTP " + str(status))
    return data
def denied(result, label):
    require(result[0] in (401, 403, 404), label + ": HTTP " + str(result[0]))
def sql(text):
    result = subprocess.run(["psql", db, "-X", "-v", "ON_ERROR_STOP=1", "-Atq"],
                            input=text, text=True, capture_output=True)
    require(result.returncode == 0, "disposable fixture SQL failed: " + result.stderr)
    return result.stdout.strip()

def actor(name):
    email = name + "-" + secrets.token_hex(5) + "@example.com"
    password = secrets.token_urlsafe(24)
    created = ok(http("/auth/v1/admin/users", service, {
        "email": email, "password": password, "email_confirm": True
    }, admin=True), "admin create synthetic user")
    identity = str(uuid.UUID(created["id"]))
    session = ok(http("/auth/v1/token?grant_type=password", anon, {
        "email": email, "password": password
    }), "real password login")
    require(session["user"]["id"] == identity, "login identity mismatch")
    return identity, session["access_token"]

owner_id, owner = actor("owner")
editor_id, editor = actor("editor")
viewer_id, viewer = actor("viewer")
other_id, other = actor("other-owner")
clan = str(uuid.uuid4())
cycle = str(uuid.uuid4())
other_clan = str(uuid.uuid4())
other_cycle = str(uuid.uuid4())
# IDs are canonical UUIDs, never caller-provided SQL text. All data is synthetic.
sql(f"""
begin;
insert into public.cwl_clans(id,name,owner_user_id,clash_tag) values
 ('{clan}','HTTP fixture A','{owner_id}','#P02'),
 ('{other_clan}','HTTP fixture B','{other_id}','#P08');
insert into public.cwl_clan_memberships(clan_id,user_id,role) values
 ('{clan}','{editor_id}','editor'), ('{clan}','{viewer_id}','viewer');
insert into public.cwl_plan_review_state(clan_id,cycle_id,season,locked) values
 ('{clan}','{cycle}',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),true),
 ('{other_clan}','{other_cycle}',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),false);
select set_config('request.jwt.claim.sub','{owner_id}',true);
insert into public.cwl_cloud_profiles(clan_id,profile_json) values
 ('{clan}',jsonb_build_object('config',jsonb_build_object('strategicAuto',true,'strategicMode','balanced','days',7,'slots',15),
 'cwlLive',jsonb_build_object('season',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),'clanTag','#P02')));
select set_config('request.jwt.claim.sub','{other_id}',true);
insert into public.cwl_cloud_profiles(clan_id,profile_json) values
 ('{other_clan}',jsonb_build_object('config',jsonb_build_object('strategicAuto',true,'strategicMode','balanced','days',7,'slots',15),
 'cwlLive',jsonb_build_object('season',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),'clanTag','#P08')));
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
insert into public.cwl_strategic_assignments(clan_id,cycle_id,base_revision,observed_at,snapshot)
 values('{clan}','{cycle}',1,clock_timestamp(),jsonb_build_object('clanTag','#P02','season',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM')));
reset role;
commit;
notify pgrst, 'reload schema';
""")
def rpc(name, token, body, admin=False):
    return http("/rest/v1/rpc/" + name, token, body, admin)
def request(token, rev=1, c=clan, cy=cycle):
    return rpc("cwl_request_strategic_recompute", token,
               {"p_clan": c, "p_revision": rev, "p_cycle": cy})
def read(token, c=clan):
    return rpc("cwl_read_strategic_request", token, {"p_clan": c})
def claim(token, admin=False):
    return rpc("cwl_claim_manual_strategic_recompute", token, {}, admin)
def finish(token, request_id, status, admin=False):
    return rpc("cwl_finish_manual_strategic_recompute", token,
               {"p_request": request_id, "p_status": status}, admin)
# Read-only readiness retry for schema cache; never retry a write on timeout.
for _ in range(20):
    if read(owner)[0] == 200:
        break
    time.sleep(1)
require(ok(read(owner), "owner initial read") is None, "unexpected initial request")
denied(request(anon), "anon request")
denied(read(anon), "anon read")
denied(request(viewer), "viewer write")
denied(request(editor), "locked editor write")
denied(request(other), "foreign owner write")
denied(read(other), "foreign owner read")
denied(read(owner, other_clan), "cross-clan read")
denied(claim(owner), "owner worker claim")
denied(finish(owner, str(uuid.uuid4()), "unchanged"), "owner worker finish")
denied(http("/rest/v1/cwl_strategic_manual_requests?select=*", owner), "direct queue table read")
require(ok(request(owner, rev=2), "stale revision")["status"] == "scope_changed", "stale revision accepted")
require(ok(request(owner, cy=other_cycle), "stale cycle")["status"] == "scope_changed", "stale cycle accepted")
require(ok(request(other, c=other_clan, cy=other_cycle), "automatic queue precedence")["status"] == "automatic_pending",
        "manual job duplicated automatic pending job")
# Independent requests with the same real actor JWT; one accepted queue ID.
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    receipts = [ok(r, "parallel request") for r in pool.map(request, [owner]*4)]
require(all(r["status"] in ("queued", "busy") for r in receipts), "unexpected parallel request result")
accepted = ok(request(owner), "dedup follow-up")
rid = accepted["requestId"]
require(accepted["status"] == "queued" and any(r["status"] == "queued" for r in receipts),
        "no accepted job")
require(all(r.get("requestId", rid) == rid for r in receipts), "parallel duplicate IDs")
receipt = ok(read(viewer), "viewer receipt")
require(receipt["requestId"] == rid and receipt["status"] == "queued" and
        set(receipt) <= {"requestId", "status", "revision", "cycleId", "requestedAt", "claimedAt", "finishedAt"},
        "receipt leaks fields or is incorrect")
job = ok(claim(service, True), "service claim")
require(job["requestId"] == rid and job["clanId"] == clan, "wrong claimed job")
require(ok(claim(service, True), "duplicate service claim") is None, "double claim")
require(ok(read(owner), "running receipt")["status"] == "running", "missing running status")
require(ok(finish(service, rid, "unchanged", True), "service finish") is True, "finish failed")
require(ok(finish(service, rid, "published", True), "late service finish") is False, "late finish accepted")
cooldown = ok(request(owner), "cooldown")
require(cooldown["status"] == "unchanged" and cooldown["requestId"] == rid and cooldown["cooldown"] is True,
        "cooldown not enforced")
# A changed plan lock invalidates the old request; editor can now request, but
# a role change after intake prevents service claiming it with an old JWT.
sql(f"update public.cwl_plan_review_state set locked=false where clan_id='{clan}';")
second = ok(request(editor), "unlocked editor request")
require(second["status"] == "queued" and second["requestId"] != rid, "unlock scope failed")
sql(f"update public.cwl_clan_memberships set role='viewer' where clan_id='{clan}' and user_id='{editor_id}';")
denied(request(editor), "revoked editor with old JWT")
require(ok(claim(service, True), "claim after role revocation") is None, "revoked actor claimed")
require(ok(read(owner), "superseded receipt")["status"] == "superseded", "revocation status missing")
require(sql(f"select count(*) from public.cwl_cloud_profiles where clan_id in ('{clan}','{other_clan}') and revision=1;") == "2",
        "queue changed approved profile revisions")
require(sql(f"select count(*) from public.cwl_strategic_assignments where clan_id='{clan}' and base_revision=1;") == "1",
        "queue changed derived result")
require(sql(f"select count(*) from public.cwl_strategic_recompute_claims where clan_id in ('{clan}','{other_clan}');") == "0",
        "manual queue changed automatic claims")
print("Real login / REST UAT: roles, tenant scope, concurrent dedup, service-only operations, cooldown, revocation and no profile writes passed.")
