// TEST-Labor Etappe B. Nur im Test-Supabase deployen. Manueller, lesender Clash-API-Sync für einen
// privaten Praxisclan. Nutzer-JWT eines Testadmins zwingend; Schreibzugriff über service_role nur danach.
// Importe "./collector-*.mjs" sind beim Deployment Kopien aus supabase/functions/coc-stats-collector.
import {tag,validTag,buildWarSnapshot} from "./collector-core.mjs";
import {rosterEvidence} from "./collector-roster.mjs";
const GAME="https://cocproxy.royaleapi.dev/v1";
const json=(b:unknown,s=200)=>Response.json(b,{status:s,headers:{"Cache-Control":"no-store","Access-Control-Allow-Origin":"https://cwl-planer-test.github.io","Vary":"Origin"}});
async function pg(path:string,key:string,bearer:string,body:unknown){
 const r=await fetch(Deno.env.get("SUPABASE_URL")+"/rest/v1/"+path,{method:"POST",
  headers:{apikey:key,Authorization:"Bearer "+bearer,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const text=await r.text();let data:any=null;try{data=text?JSON.parse(text):null}catch{}
 if(!r.ok)throw Error("db:"+String(data?.message||r.status).slice(0,160));
 return data;
}
async function game(path:string,key:string){
 for(let a=0;a<2;a++){
  let r:Response;
  try{r=await fetch(GAME+path,{headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(8000)})}
  catch(e){if(a===0){await new Promise(x=>setTimeout(x,400));continue}throw Error("clash_api:"+((e as Error)?.name==="TimeoutError"?"timeout":"network"))}
  if(r.status===404)return null;
  if(!r.ok){if(a===0&&(r.status===429||r.status>=500)){await new Promise(x=>setTimeout(x,r.status===429?1000:400));continue}throw Error("clash_api:http_"+r.status)}
  try{return await r.json()}catch{throw Error("clash_api:invalid_json")}
 }
 throw Error("clash_api:network");
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":"https://cwl-planer-test.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST"}});
 if(req.method!=="POST")return json({ok:false,error:"method"},405);
 const url=String(Deno.env.get("SUPABASE_URL")||"");
 if(!/^https:\/\/pstthfgrkoklqstyftnx\.supabase\.co$/.test(url))return json({ok:false,error:"falsches Projekt"},500);
 const jwt=(req.headers.get("authorization")||"").replace(/^Bearer /i,"");
 const anon=Deno.env.get("SUPABASE_ANON_KEY")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",gameKey=Deno.env.get("COC_API_KEY")||"";
 if(!jwt||!anon||!service||!gameKey)return json({ok:false,error:"nicht konfiguriert"},503);
 let clan="";try{clan=String((await req.json()).clanId||"")}catch{}
 if(!/^[a-f0-9-]{36}$/.test(clan))return json({ok:false,error:"clanId"},400);
 let begin:any;
 try{begin=await pg("rpc/cwl_lab_sync_begin",anon,jwt,{p_clan:clan})}catch(e){return json({ok:false,error:(e as Error).message},403)}
 const gameTag=tag(begin.tag);
 if(!validTag(gameTag))return json({ok:false,error:"Clan-Tag ungültig"},400);
 const summary:any={source:"live",observedAt:new Date().toISOString(),supported:["members","currentwar"],
  unsupported:["cwl-group","raid","ranked","warlog (keine abgeleiteten historischen Daten)"]};
 try{
  const started=new Date().toISOString();
  const members=await game("/clans/"+encodeURIComponent(gameTag)+"/members",gameKey);
  if(members===null)throw Error("clash_api:clan_not_found");
  const evidence=rosterEvidence(members);
  summary.members=evidence.length;
  await pg("rpc/cwl_observe_clan_roster_evidence_at",service,service,{p_clan:clan,p_clash_tag:gameTag,p_members:evidence,p_read_started:started,p_fast:false});
  const current=await game("/clans/"+encodeURIComponent(gameTag)+"/currentwar",gameKey);
  summary.currentWar=current?.state??"notInWar";
  if(current&&current.type!=="cwl"&&current.type!=="league"&&["inWar","warEnded"].includes(current.state)){
   const snap=buildWarSnapshot(current,gameTag,{warType:"normal"});
   if(snap){
    const res=await pg("rpc/cwl_record_api_stat_war",service,service,{p_clan:clan,p_war:snap.war,p_attacks:snap.attacks,p_missed:snap.missed});
    summary.war={result:res,finalized:snap.war.finalized,attacks:snap.attacks.length,missedLogComplete:snap.war.missed_log_complete};
   }else summary.war={result:"noch nicht final lesbar"};
  }
  await pg("rpc/cwl_lab_sync_finish",service,service,{p_clan:clan,p_ok:true,p_summary:summary});
  return json({ok:true,summary});
 }catch(e){
  const msg=String((e as Error)?.message||"fehler").replace(/#[0289PYLQGRJCUV]{3,15}/g,"#…").slice(0,160);
  summary.error=msg;
  try{await pg("rpc/cwl_lab_sync_finish",service,service,{p_clan:clan,p_ok:false,p_summary:summary})}catch{}
  return json({ok:false,error:msg,summary},502);
 }
});
