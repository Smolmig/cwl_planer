import test from 'node:test';
import assert from 'node:assert/strict';
import {notify,ISSUE_TITLE,ISSUE_BODY} from '../scripts/grind-report-notify.mjs';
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
