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

from datetime import datetime, timedelta, timezone

owner_id, owner = actor("merge-owner")
editor_id, editor = actor("merge-editor")
viewer_id, viewer = actor("merge-viewer")
other_id, other = actor("merge-foreign")
clan, cycle = str(uuid.uuid4()), str(uuid.uuid4())
season = datetime.now(timezone.utc).strftime("%Y-%m")
base = {"id":"http-fixture","config":{"days":7,"slots":15},
        "cwlLive":{"season":season,"clanTag":"#P02"},
        "members":[{"id":"m1","participating":True,"fixed":False,"statuses":["auto"]*7},
                   {"id":"m2","participating":True,"fixed":False,"statuses":["auto"]*7}]}
def clone(value):
    return json.loads(json.dumps(value))
def quoted(value):
    return "'" + json.dumps(value).replace("'","''") + "'::jsonb"
sql(f"""
begin;
insert into public.cwl_clans(id,name,owner_user_id,clash_tag) values ('{clan}','HTTP merge fixture','{owner_id}','#P02');
insert into public.cwl_clan_memberships(clan_id,user_id,role) values ('{clan}','{editor_id}','editor'),('{clan}','{viewer_id}','viewer');
insert into public.cwl_plan_review_state(clan_id,cycle_id,season,locked) values ('{clan}','{cycle}','{season}',false);
select set_config('request.jwt.claim.sub','{owner_id}',true);
insert into public.cwl_cloud_profiles(clan_id,profile_json) values ('{clan}',{quoted(base)});
commit;
notify pgrst, 'reload schema';
""")
def rpc(name, token, body, admin=False):
    return http("/rest/v1/rpc/" + name, token, body, admin)
def read(token):
    return http("/rest/v1/cwl_cloud_profiles?select=revision,profile_json,updated_by&clan_id=eq."+clan, token)
def issue_payload(revision, expected, candidate, actor_id=editor_id, role="editor"):
    return {"p_actor":actor_id,"p_clan":clan,"p_tag":"#P02","p_role":role,"p_cycle":cycle,
        "p_season":season,"p_locked":False,"p_revision":revision,"p_expected":expected,
        "p_candidate":candidate,"p_write":expected!=candidate,
        "p_until":(datetime.now(timezone.utc)+timedelta(seconds=12)).isoformat()}
def issue(revision, expected, candidate, actor_id=editor_id, role="editor"):
    value=ok(rpc("cwl_issue_member_rule_ticket",service,issue_payload(revision,expected,candidate,actor_id,role),True),"trusted issue")
    return str(uuid.UUID(value))
def redeem(token,ticket):
    return rpc("cwl_redeem_member_rule_ticket",token,{"p_ticket":ticket})
def rejected(token,ticket,label):
    require(ok(redeem(token,ticket),label)=={"ok":False,"written":False},label)
def read_current():
    rows=ok(read(owner),"read current")
    require(len(rows)==1,"one authorized row")
    return rows[0]
for _ in range(20):
    if read(owner)[0]==200:
        # A harmless random ticket proves the RPC is available too.
        if redeem(editor,str(uuid.uuid4()))[0]==200:
            break
    time.sleep(1)
require(read_current()["revision"]==1,"wrong baseline")
a,b=clone(base),clone(base)
a["members"][0]["statuses"][1]="out"
b["members"][1]["statuses"][2]="out"
payload=issue_payload(1,base,a)
for name, token in [("anonymous",anon),("owner",owner),("editor",editor),("viewer",viewer),("foreign",other)]:
    denied(rpc("cwl_issue_member_rule_ticket",token,payload),"untrusted issuer "+name)
first=issue(1,base,a)
second=issue(1,base,b,owner_id,"owner")
denied(redeem(anon,first),"anonymous redemption")
rejected(viewer,first,"viewer stealing editor ticket")
rejected(other,first,"foreign stealing editor ticket")
rejected(owner,first,"owner stealing editor ticket")
# Two genuine JWTs race on the same baseline. Exactly one write.
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    f1=pool.submit(redeem,editor,first)
    f2=pool.submit(redeem,owner,second)
    receipts=[ok(f1.result(),"editor race"),ok(f2.result(),"owner race")]
require(sum(r.get("written") is True for r in receipts)==1,"race did not produce exactly one write")
row=read_current()
require(row["revision"]==2,"wrong race revision")
require(row["profile_json"] in (a,b),"race changed unrelated fields")
winner=row["profile_json"]
require(row["updated_by"]==(editor_id if winner==a else owner_id),"audit actor mismatch")
rejected(editor,first,"spent or stale editor ticket")
rejected(owner,second,"spent or stale owner ticket")
# A fresh validated combination preserves both independent edits.
combined=clone(winner)
combined["members"][0]["statuses"][1]="out"
combined["members"][1]["statuses"][2]="out"
ticket=issue(2,winner,combined)
require(ok(redeem(editor,ticket),"combined save")=={"ok":True,"written":True,"revision":3},"combined save rejected")
require(read_current()["profile_json"]==combined,"one edit lost")
noop=issue(3,combined,combined)
require(ok(redeem(editor,noop),"idempotent save")=={"ok":True,"written":False,"revision":3},"no-op created a revision")
locked=issue(3,combined,base)
sql(f"update public.cwl_plan_review_state set locked=true where clan_id='{clan}';")
rejected(editor,locked,"new lock rejects issued ticket")
sql(f"update public.cwl_plan_review_state set locked=false where clan_id='{clan}';")
revoked=issue(3,combined,base)
sql(f"update public.cwl_clan_memberships set role='viewer' where clan_id='{clan}' and user_id='{editor_id}';")
rejected(editor,revoked,"revoked editor old JWT")
sql(f"update public.cwl_clan_memberships set role='editor' where clan_id='{clan}' and user_id='{editor_id}';")
# Bounded active tickets and cleanup of expired rows for other actors.
sql("delete from private.cwl_member_rule_commit_tickets;")
tickets=[issue(3,combined,combined) for _ in range(8)]
limited=rpc("cwl_issue_member_rule_ticket",service,issue_payload(3,combined,combined),True)
require(limited[0]>=400,"actor capacity bypass")
sql(f"update private.cwl_member_rule_commit_tickets set valid_until=clock_timestamp()-interval '1 second' where actor='{editor_id}';")
new_ticket=issue(3,combined,combined,owner_id,"owner")
require(sql(f"select count(*) from private.cwl_member_rule_commit_tickets where actor='{editor_id}';")=="0","global expiry cleanup missing")
require(ok(redeem(owner,new_ticket),"owner no-op")=={"ok":True,"written":False,"revision":3},"owner no-op wrong")
require(read_current()["revision"]==3 and read_current()["profile_json"]==combined,"rejection mutated profile")
require(sql(f"select count(*) from public.cwl_change_events where clan_id='{clan}' and revision in (2,3);")=="2","wrong audit count")
require(ok(read(other),"foreign profile")==[],"cross-clan leak")
print("real GoTrue / PostgREST member-rule tickets: authorization, race, combined write, no-op, revocation, capacity, cleanup passed")
