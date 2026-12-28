const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const sql=fs.readFileSync(path.join(__dirname,"..","supabase/migrations/20261228213000_grind_owner_review_timeout.sql"),"utf8").replace(/^--.*$/gm,"");

test("Grind closing review gets its own time limit and nothing else changes",()=>{
  assert.match(sql,/ALTER FUNCTION public\.cwl_grind_coverage_review\(uuid,uuid,text\) SET statement_timeout = '55s';/);
  assert.match(sql,/ALTER FUNCTION public\.cwl_grind_confirmed_review\(uuid,uuid,bigint,text,boolean\) SET statement_timeout = '30s';/);
  assert.doesNotMatch(sql,/\b(CREATE|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|TRUNCATE|ALTER ROLE|ALTER DATABASE)\b/i);
});
