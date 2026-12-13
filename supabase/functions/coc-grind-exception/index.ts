// No public client input. Only the existing HMAC-signed independent Cron
// may run this collector. Source, player and event come from a service RPC.
import {verifyIndependentCron} from "../coc-stats-collector/collector-cron-auth.mjs";
import {collectExceptionFacts} from "./collector.mjs";
const GAME="https://cocproxy.royaleapi.dev/v1";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({ok:false},405);
 const url=String(Deno.env.get("SUPABASE_URL")||"").replace(/\/+$/,"");
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",gameKey=Deno.env.get("COC_API_KEY")||"";
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!key||!gameKey)return reply({ok:false},503);
 if(!await verifyIndependentCron(req,{url,key}))return reply({ok:false},403);
 async function rpc(name:string,args:unknown){
  const r=await fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error("rpc_unavailable");
  return await r.json();
 }
 async function read(path:string){
  const r=await fetch(GAME+path,{headers:{Authorization:"Bearer "+gameKey,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(6000)});
  return r.status===200?{status:200,body:await r.json()}:{status:r.status};
 }
 try{
  const scopes=await rpc("cwl_grind_exception_scopes",{});
  if(!Array.isArray(scopes)||scopes.length>1)return reply({ok:false},503);
  if(!scopes.length)return reply({ok:true,active:false});
  const scope=scopes[0],result=await collectExceptionFacts(scope,read);
  const saved=await rpc("cwl_grind_exception_record",{p_campaign:scope.campaign_id,p_player:scope.player_tag,p_source:scope.extra_clan_tag,p_at:new Date().toISOString(),p_facts:result.facts});
  return reply({ok:true,active:true,profileObserved:result.profileObserved,saved});
 }catch{return reply({ok:false,error:"exception_collection_unavailable"},503);}
});
