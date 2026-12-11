import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
export const ISSUE_TITLE='Grind: private Problemmeldungen prüfen';
export const ISSUE_BODY='Im privaten Grind-Posteingang liegen offene Meldungen vor. Bitte in der Eventverwaltung prüfen. Keine Spielerinformationen oder Meldungstexte in diesem öffentlichen Issue veröffentlichen.\n\n<!-- cwl-grind-private-inbox-notification-v1 -->';
export async function notify({hasOpenReports,listOpenIssues,createIssue}){
 const pending=await hasOpenReports();
 if(typeof pending!=='boolean')throw Error('Invalid notification signal');
 if(!pending)return 'no-open-reports';
 const issues=await listOpenIssues();
 if(!Array.isArray(issues))throw Error('Invalid issue list');
 if(issues.some(i=>!i.pull_request&&i.title===ISSUE_TITLE&&i.body===ISSUE_BODY&&i.user?.login==='github-actions[bot]'))return 'already-notified';
 await createIssue({title:ISSUE_TITLE,body:ISSUE_BODY});
 return 'notification-created';
}
// libpq does not reliably expand a URI supplied via PGDATABASE. Pass individual
// parameters, never credentials as command-line arguments or raw log messages.
export function connectionEnvironment(uri,path){
 let u,user,password;
 try{u=new URL(uri);user=decodeURIComponent(u.username);password=decodeURIComponent(u.password)}catch{throw Error("invalid-connection-url")}
 if(!["postgresql:","postgres:"].includes(u.protocol)||u.hostname!=="aws-1-eu-west-3.pooler.supabase.com"||u.port!=="5432"||u.pathname!=="/postgres"||user!=="cwl_grind_report_login.yjldnvfwposfwmzmcsow"||!password||u.hash||u.searchParams.get("sslmode")!=="require"||[...u.searchParams.keys()].some(k=>k!=="sslmode"))throw Error("invalid-connection-url");
 return {PATH:path,PGHOST:u.hostname,PGPORT:u.port,PGDATABASE:"postgres",PGUSER:user,PGPASSWORD:password,PGSSLMODE:"require",PGCONNECT_TIMEOUT:"10",PGOPTIONS:"-c statement_timeout=5000"};
}
export function connectionFailure(error){
 const s=String(error?.stderr??"").toLowerCase();
 if(error?.code==="ENOENT")return "psql-unavailable";
 if(error?.code==="ETIMEDOUT"||s.includes("timeout expired"))return "connection-timeout";
 if(/password authentication failed|authentication failed|eauthquery|invalid secret format/.test(s))return "authentication-failed";
 if(/permission denied|not permitted/.test(s))return "permission-denied";
 if(/does not exist|undefined function/.test(s))return "database-object-unavailable";
 if(/certificate|ssl|tls/.test(s))return "tls-failed";
 if(/could not translate host name|connection refused|network is unreachable|circuit breaker/.test(s))return "connection-unavailable";
 return "database-check-failed";
}
async function main(){
 const repo=process.env.GITHUB_REPOSITORY,token=process.env.GH_TOKEN,db=process.env.GRIND_REPORT_NOTIFY_DB_URL;
 if(repo!=='Smolmig/cwl_planer'||!token||!db)throw Error('Notification configuration missing');
 const request=async(path,options={})=>{
  const response=await fetch('https://api.github.com/repos/'+repo+path,{...options,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'},signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok)throw Error('GitHub API status '+response.status);
  return response.json();
 };
 const status=await notify({
  hasOpenReports:()=>{
   const env=connectionEnvironment(db,process.env.PATH);
   let value;try{value=execFileSync('psql',['-X','-qAt','-w','-v','ON_ERROR_STOP=1','-c','SELECT cwl_report_notify.has_open_reports()'],{env,encoding:'utf8',timeout:20000,stdio:['ignore','pipe','pipe']}).trim()}catch(error){throw Error(connectionFailure(error))}
   if(value!=='t'&&value!=='f')throw Error('Invalid database signal');
   return value==='t';
  },
  listOpenIssues:async()=>{
   const all=[];
   for(let page=1;page<=100;page++){
    const items=await request('/issues?state=open&per_page=100&page='+page);
    if(!Array.isArray(items))throw Error('Invalid GitHub response');
    all.push(...items);if(items.length<100)return all;
   }
   throw Error('Issue pagination limit');
  },
  createIssue:body=>request('/issues',{method:'POST',body:JSON.stringify(body)})
 });
 console.log(status);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{const safe=["invalid-connection-url","psql-unavailable","connection-timeout","authentication-failed","permission-denied","database-object-unavailable","tls-failed","connection-unavailable","database-check-failed"];console.error("Grind notification failed: "+(safe.includes(error?.message)?error.message:"configuration-or-service-unavailable"));process.exitCode=1;});
