import test from 'node:test';
import assert from 'node:assert/strict';
import {notify,ISSUE_TITLE,ISSUE_BODY,connectionEnvironment,connectionFailure} from '../scripts/grind-report-notify.mjs';
test('no pending report means no GitHub request',async()=>{
 assert.equal(await notify({hasOpenReports:async()=>false,listOpenIssues:async()=>{throw Error('unexpected')},createIssue:async()=>{throw Error('unexpected')}}),'no-open-reports');
});
test('fixed public payload only; duplicate bot issue prevents another',async()=>{
 const writes=[];
 const api={hasOpenReports:async()=>true,listOpenIssues:async()=>[],createIssue:async x=>writes.push(x)};
 assert.equal(await notify(api),'notification-created');
 assert.deepEqual(writes,[{title:ISSUE_TITLE,body:ISSUE_BODY}]);
 api.listOpenIssues=async()=>[{title:ISSUE_TITLE,body:ISSUE_BODY,user:{login:'github-actions[bot]'}}];
 assert.equal(await notify(api),'already-notified');assert.equal(writes.length,1);
});
test('nonboolean data rejected; untrusted issue not treated as notifier',async()=>{
 const api={hasOpenReports:async()=>({description:'private'}),listOpenIssues:async()=>[],createIssue:async()=>{throw Error('unexpected')}};
 await assert.rejects(notify(api),/Invalid notification signal/);
 let writes=0;api.hasOpenReports=async()=>true;api.listOpenIssues=async()=>[{title:ISSUE_TITLE,body:ISSUE_BODY,user:{login:'other'}}];api.createIssue=async()=>writes++;
 assert.equal(await notify(api),'notification-created');assert.equal(writes,1);
});

test('URI converted to explicit libpq environment; special password decoded exactly once',()=>{
 const uri='postgresql://cwl_grind_report_login.yjldnvfwposfwmzmcsow:p%40ss%25word@aws-1-eu-west-3.pooler.supabase.com:5432/postgres?sslmode=require';
 const env=connectionEnvironment(uri,'/bin');
 assert.equal(env.PGDATABASE,'postgres');assert.equal(env.PGPASSWORD,'p@ss%word');assert.equal(env.PGSSLMODE,'require');assert.equal(env.PGPORT,'5432');
 for(const bad of [uri.replace('cwl_grind_report_login','postgres'),uri.replace('sslmode=require','sslmode=disable'),uri.replace('aws-1-eu-west-3.pooler.supabase.com','example.invalid'),uri+'#fragment',uri+'&options=bad'])assert.throws(()=>connectionEnvironment(bad,'/bin'),/invalid-connection-url/);
});
test('Connection failure classification cannot leak credentials or provider error strings',()=>{
 assert.equal(connectionFailure({stderr:'FATAL: password authentication failed for user secret-password'}),'authentication-failed');
 assert.equal(connectionFailure({stderr:'permission denied for schema secret'}),'permission-denied');
 assert.equal(connectionFailure({stderr:'private unexpected message'}),'database-check-failed');
 assert.equal(connectionFailure({code:'ENOENT'}),'psql-unavailable');
});
