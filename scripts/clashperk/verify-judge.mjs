// Pure verdict logic for scripts/clashperk/verify-originals.mjs (kept separate so negative controls can feed numbers).
// Rule: only an EXACT match with the independently derived, evidence-backed quantity is PASS. More than the files hold,
// or nothing although eligible data exists, is FAIL. Anything in between is MANUAL (not proven), never PASS.
import {createHash} from "node:crypto";
const cell=v=>v==null?"":String(v);
const digest=lines=>createHash("sha256").update([...lines].sort().join("\n")).digest("hex").slice(0,16);
const id=key=>String(key).replace(/^cp:/,"");
// Same normalised tuples as original-inventory.py computes from the raw cells (never printed, only hashed).
export function digestsOf(plan,facts){
 return {
  ownAttacks:digest(plan.attacks.map(a=>[id(a.war_key),a.attacker_tag,a.attack_order,a.defender_tag,a.stars,a.destruction,cell(a.attacker_th),cell(a.defender_th)].join("|"))),
  hits:digest(facts.filter(f=>f.kind==="hit").map(f=>{const d=f.data;
   return [id(f.scope),f.subject,d.home?1:0,d.attacker,d.defender,d.stars,d.destruction,cell(d.gained),cell(d.position),cell(d.target),cell(d.th),cell(d.targetTh)].join("|")})),
  missed:digest(plan.missed.map(m=>[id(m.war_key),m.player_tag,m.missed_count].join("|")))
 };
}
export function judge(expected,got){
 const rows=[];
 const add=(name,exp,have)=>{
  let result,note="";
  if(have>exp){result="FAIL";note="mehr als in den Dateien belegt"}
  else if(have===exp)result="PASS";
  else if(have===0){result="FAIL";note="nichts übernommen, obwohl geeignete Daten vorhanden sind"}
  else{result="MANUELL";note="weniger als belegt, Grund nicht unabhängig geklärt"}
  rows.push({name,belegtInDenDateien:exp,importNimmt:have,result,...note?{hinweis:note}:{}});
 };
 add("Kriege des Clans",expected.wars,got.wars);
 add("Eigene Angriffe",expected.ownKeys,got.ownAttacks);
 add("Angriffsprotokoll-Belege (beide Seiten)",expected.ownKeys+expected.enemyKeys,got.hitFacts);
 add("Missed-Einträge",expected.missedRecords,got.missedRecords);
 add("Missed-Summe",expected.missedSum,got.missedSum);
 // Values: only when the quantities are equal can the content be compared; equal numbers with different values are a FAIL.
 for(const [name,key,qty] of [["Werte eigener Angriffe (Sterne, Zerstörung, Ziel, Rathaus)","ownAttacks","Eigene Angriffe"],["Werte der Angriffsbelege beider Seiten","hits","Angriffsprotokoll-Belege (beide Seiten)"],["Werte der Missed-Einträge","missed","Missed-Einträge"]]){
  const q=rows.find(r=>r.name===qty);
  if(!expected.digests||!got.digests){rows.push({name,result:"MANUELL",hinweis:"keine Werteprüfung möglich"});continue}
  if(q.result!=="PASS"){rows.push({name,result:"MANUELL",hinweis:"Werte erst vergleichbar, wenn die Menge exakt stimmt"});continue}
  rows.push(expected.digests[key]===got.digests[key]?{name,result:"PASS"}:{name,result:"FAIL",hinweis:"gleiche Anzahl, aber andere Werte als in den Dateien"});
 }
 const nothing=expected.wars===0&&expected.ownKeys===0&&expected.missedRecords===0;
 const verdict=rows.some(r=>r.result==="FAIL")?"FAIL":nothing||rows.some(r=>r.result==="MANUELL")?"MANUELL":"PASS";
 return {rows,verdict,nothingToCheck:nothing};
}
export const MESSAGE={
 PASS:"ERGEBNIS: PASS – Kriege, eigene Angriffe, Angriffsbelege und Missed-Einträge dieses Clans stimmen in Menge UND Werten (Sterne, Zerstörung, Ziel, Rathaus, Missed-Anzahl) mit der unabhängigen Berechnung überein. NICHT bewiesen: Zusatzbelege (CWL Stats, Raids, Season, …) und die Wertungen daraus.",
 MANUELL:"ERGEBNIS: MANUELL ZU KLÄREN – nicht bewiesen, kein PASS. Bitte die Zeilen mit MANUELL oder die Meldung „keine geeigneten Daten“ (Clan-Tag?) prüfen.",
 FAIL:"ERGEBNIS: FAIL – bitte die Zeilen mit FAIL melden."
};
