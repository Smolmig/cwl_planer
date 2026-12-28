"use strict";
// Sicherheitsscan für einen Live-Spiegel-Kandidaten (Backup-JSON). Reine Funktion, keine Netzwerk-/DB-Zugriffe, keine Ausgabe von Inhalten.
// Zweck: Vor jeder Übernahme in einen privaten TEST-Clan sicherstellen, dass keine Identitäten, Tokens oder Secrets enthalten sind.
const FORBIDDEN_KEY=/(^|_|-)(password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|invite|invitation|jwt|service[_-]?role|encrypted|otp|recovery|session)(_|-|$)/i;
const EMAIL=/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const VALUE_RULES=[[/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,"JWT/Token"],[/sb_secret_[A-Za-z0-9_-]+/,"Supabase-Secret"],
 [/yjldnvfwposfwmzmcsow/i,"Produktions-Projektreferenz"],[EMAIL,"E-Mail-Adresse"],[/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i,"__uuid__"]];
// Erlaubte Datenbereiche (Allowlist, eng). Alles andere auf oberster Ebene wird gemeldet.
const ALLOWED_AREAS=["members","clan","wars","attacks","missed","lineups","plans","ranked","raid","activity","grind","goldpass","stats","checkpoints","meta"];
function scan(payload,{allowUuids=true}={}){
 const findings=[];const add=(kind,where)=>{if(findings.length<50)findings.push({kind,where});};
 const walk=(v,p,depth)=>{
  if(depth>40){add("zu tief",p);return;}
  if(Array.isArray(v)){v.forEach((x,i)=>walk(x,p+"["+i+"]",depth+1));return;}
  if(v&&typeof v==="object"){for(const [k,x] of Object.entries(v)){if(FORBIDDEN_KEY.test(k))add("verbotener Schlüssel "+k,p+"."+k);walk(x,p+"."+k,depth+1);}return;}
  if(typeof v==="string")for(const [re,why] of VALUE_RULES){if(why==="__uuid__"){continue;}if(re.test(v))add(why,p);}
 };
 walk(payload,"$",0);
 if(payload&&typeof payload==="object"&&!Array.isArray(payload))for(const k of Object.keys(payload))if(!ALLOWED_AREAS.includes(k))add("nicht zugelassener Bereich "+k,"$."+k);
 return {ok:findings.length===0,findings};
}
module.exports={scan,ALLOWED_AREAS};
