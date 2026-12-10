// Public Grind view contract v1. This module accepts ONLY a dedicated public
// response, never the private owner RPC. No network, authorization or draw.
const METRICS=Object.freeze({
 donations:"Spenden",cwStars:"Clankriegssterne",cwAttacks:"Clankriegsangriffe",cwTriples:"Clankriegs-Dreier",
 cwReliabilityPct:"CW-Angriffsquote",raidAttacks:"Raid-Angriffe",raidCompletedWeekends:"Raid-Wochenenden",
 raidParticipationPct:"Raid-Teilnahme",capitalGold:"Kapitalegold"
});
const CATEGORIES=Object.freeze({donations:"Spenden",wars:"Clankrieg",raids:"Raid-Wochenenden"});
const phases=new Set(["scheduled","running","review","drawn"]);
const statuses=new Set(["qualified","pending","notQualified"]);
const coverage=new Set(["complete","lower_bound","unknown"]);
const id=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{8,80}$/.test(x);
const label=x=>typeof x==="string"&&x.trim().length>0&&x.length<=120;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const date=x=>typeof x==="string"&&/^20\d{2}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(Date.parse(x+"T00:00:00Z")).toISOString().slice(0,10)===x;
function requireValue(ok){if(!ok)throw Error("invalid_public_grind");}
export function normalizePublicGrind(raw){
 requireValue(raw?.schema===1&&id(raw.id)&&label(raw.title)&&date(raw.start)&&date(raw.end)&&raw.start<=raw.end&&phases.has(raw.phase));
 requireValue(Array.isArray(raw.players)&&raw.players.length<=500&&Array.isArray(raw.goals)&&raw.goals.length<=10);
 const goals=raw.goals.map(g=>{
  requireValue(g&&Object.hasOwn(METRICS,g.metric)&&count(g.minimum)&&g.minimum>0&&(!g.metric.endsWith("Pct")||g.minimum<=100));
  return {metric:g.metric,minimum:g.minimum,label:METRICS[g.metric],unit:g.metric.endsWith("Pct")?"%":""};
 });
 const byMetric=new Map(goals.map(g=>[g.metric,g]));
 requireValue(byMetric.size===goals.length);
 const players=raw.players.map(p=>{
  requireValue(p&&id(p.id)&&label(p.name)&&statuses.has(p.status)&&count(p.tickets)&&p.tickets<=40&&typeof p.bonusPending==="boolean");
  requireValue(p.status==="qualified"||p.tickets===0);
  requireValue(Array.isArray(p.progress)&&p.progress.length===goals.length);
  const values=new Map();
  for(const v of p.progress){
   requireValue(v&&byMetric.has(v.metric)&&!values.has(v.metric)&&coverage.has(v.coverage));
   const pct=v.metric.endsWith("Pct");
   requireValue(v.value===null?v.coverage==="unknown":v.coverage!=="unknown"&&typeof v.value==="number"&&Number.isFinite(v.value)&&v.value>=0&&(pct?v.value<=100&&v.coverage==="complete":count(v.value)));
   values.set(v.metric,{value:v.value,coverage:v.coverage});
  }
  let choices=null;
  if(p.choices!=null){
   const c=p.choices;
   requireValue(count(c.met)&&count(c.minimum)&&c.met<=10&&c.minimum<=10&&Array.isArray(c.required)&&c.required.length<=10);
   requireValue(c.required.every(k=>Object.hasOwn(CATEGORIES,k))&&new Set(c.required).size===c.required.length);
   choices={met:c.met,minimum:c.minimum,required:c.required.map(k=>CATEGORIES[k])};
  }
  return {id:p.id,name:p.name,status:p.status,tickets:p.tickets,bonusPending:p.bonusPending,choices,
   progress:goals.map(g=>({...g,...values.get(g.metric)}))};
 });
 const ids=new Set(players.map(p=>p.id));
 requireValue(ids.size===players.length&&count(raw.totalTickets)&&players.reduce((sum,p)=>sum+p.tickets,0)===raw.totalTickets);
 let winner=null;
 if(raw.phase==="drawn"){
  requireValue(raw.winner&&id(raw.winner.id)&&ids.has(raw.winner.id));
  const p=players.find(p=>p.id===raw.winner.id);requireValue(p.tickets>0);
  winner={id:p.id,name:p.name};
 }else requireValue(raw.winner==null);
 return {schema:1,id:raw.id,title:raw.title,start:raw.start,end:raw.end,phase:raw.phase,goals,players,totalTickets:raw.totalTickets,winner};
}
export function progressPresentation(g){
 if(g.value===null)return {text:"Noch keine gesicherten Daten",percent:null};
 const prefix=g.coverage==="lower_bound"?"Mind. ":"";
 const suffix=g.unit?" "+g.unit:"";
 return {text:prefix+g.value+suffix+" / "+g.minimum+suffix,percent:Math.min(100,g.value/g.minimum*100)};
}
export function selectionKey(eventId){requireValue(id(eventId));return "cwl-public-grind:v1:"+eventId;}
export function readSelection(event,storage){
 try{const saved=storage?.getItem(selectionKey(event.id));return event.players.some(p=>p.id===saved)?saved:null;}catch{return null;}
}
export function writeSelection(event,storage,playerId){
 if(playerId!==null&&!event.players.some(p=>p.id===playerId))return false;
 try{if(!storage)return false;if(playerId===null)storage.removeItem(selectionKey(event.id));else storage.setItem(selectionKey(event.id),playerId);return true;}catch{return false;}
}
export function filterPlayers(event,query,selected){
 const q=String(query??"").trim().toLocaleLowerCase("de");
 return event.players.filter(p=>p.name.toLocaleLowerCase("de").includes(q))
  .sort((a,b)=>Number(b.id===selected)-Number(a.id===selected)||a.name.localeCompare(b.name,"de")||a.id.localeCompare(b.id));
}
