"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
test("cron dispatch covers automatic and manual queues without bypassing claim authorization",()=>{
 const sql=fs.readFileSync(path.resolve(__dirname,"../supabase/experimental/strategic-recompute-activate.sql"),"utf8");
 assert.match(sql,/manual_pending as \(/);
 assert.match(sql,/exists\(select 1 from pending\) or exists\(select 1 from manual_pending\)/);
 const gate=sql.slice(sql.indexOf("manual_pending as ("),sql.indexOf("), signing as ("));
 for(const check of ["t.status='queued'","t.requested_at>clock_timestamp()-interval '5 minutes'","t.base_revision=p.revision","t.cycle_id=r.cycle_id","t.locked=r.locked","m.role=t.actor_role","c.owner_user_id=t.actor_id","not r.locked","a.base_revision=p.revision","a.cycle_id=r.cycle_id","old.claimed_at<=a.updated_at","strategicAuto"])assert.ok(gate.includes(check),check);
 assert.doesNotMatch(gate,/\b(insert|update|delete)\s+(into|public|from)\b/i);
 assert.match(sql,/X-CWL-Collector-Cron-Signature/);
 assert.equal((sql.match(/net\.http_post\(/g)||[]).length,1);
});
