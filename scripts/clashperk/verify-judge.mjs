// Pure verdict logic for scripts/clashperk/verify-originals.mjs (kept separate so negative controls can feed numbers).
// Rule: only an EXACT match with the independently derived, evidence-backed quantity is PASS. More than the files hold,
// or nothing although eligible data exists, is FAIL. Anything in between is MANUAL (not proven), never PASS.
import {createHash} from "node:crypto";
const cell=v=>v==null?"":String(v);
export const digest=lines=>createHash("sha256").update([...lines].sort().join("\n")).digest("hex").slice(0,16);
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
// Additional evidence (independent expectation in original-inventory.py, defined by header NAMES and the documented rules):
// wars with a complete missed log, Season Stats (decision + values) and Clan Members (values). Same rule as above: only an exact
// match is PASS; an app result beyond the files is FAIL; less is MANUAL. Absent file types produce no row (never a silent PASS).
export function judgeAdditional(expected,got){
 const rows=[];
 const eq=(name,exp,have,note)=>rows.push(exp===have?{name,result:"PASS"}:{name,result:"FAIL",hinweis:note||"weicht von der unabhängigen Berechnung ab"});
 const count=(name,exp,have)=>rows.push(have===exp?{name,belegtInDenDateien:exp,importNimmt:have,result:"PASS"}:
  have>exp?{name,belegtInDenDateien:exp,importNimmt:have,result:"FAIL",hinweis:"mehr als in den Dateien belegt"}:
  {name,belegtInDenDateien:exp,importNimmt:have,result:"MANUELL",hinweis:"weniger als belegt, Grund nicht unabhängig geklärt"});
 count("Kriege mit vollständigem Missed-Log",expected.completeMissedWars,got.completeMissedWars);
 eq("Welche Kriege als vollständig gelten (Menge)",expected.completeMissedWarsDigest,got.completeMissedWarsDigest,"andere Kriege als unabhängig berechnet");
 if(expected.seasons?.length){
  const strong=expected.seasons.filter(x=>x.strong);
  eq("Season: automatisch zugeordnete Blätter (Namensmehrheit UND Hälfte bekannt)",String(strong.length),String(got.seasonSheetsAuto),"Zuordnungsentscheidung weicht ab");
  eq("Season: Werte der automatisch zugeordneten Blätter",strong.map(x=>x.digest).sort().join(),got.seasonDigestsAuto.slice().sort().join());
  count("Season: Spielerzeilen nach bewusster Bestätigung",expected.seasons.reduce((n,x)=>n+x.known,0),got.seasonRowsAccepted);
  eq("Season: Werte aller Blätter nach bewusster Bestätigung",expected.seasons.map(x=>x.digest).sort().join(),got.seasonDigestsAccepted.slice().sort().join());
 }
 if(expected.members?.length){
  const m=expected.members[0];
  count("Members: bekannte Spieler",m.known,got.memberPlayers);
  eq("Members: Werte der übernommenen Felder (Datum aus der Datei)",m.digest,got.memberDigest);
 }
 const LABEL={round:"CWL Stats: Rundenergebnisse",defense:"CWL Stats: Angriffs-/Verteidigungswerte je Runde",ranking:"CWL Stats: Rangliste",
  league:"CWL Stats: Spieleraggregate",capital:"Clankapital: Wochenenden",raid:"Raids (ein Wochenende, datiert)"};
 for(const [kind,label] of Object.entries(LABEL)){
  const e=expected.evidence?.[kind];
  if(!e)continue;
  const have=got.evidence?.[kind];
  count(label+" (Werte-Zeilen)",e.lines,have?.lines??0);
  // Taken nothing at all is "not proven" (the app may refuse an inconsistent set on purpose); taken something different is FAIL.
  if(!have)rows.push({name:label+" (Werte)",result:"MANUELL",hinweis:"nichts übernommen, Grund nicht unabhängig geklärt"});
  else eq(label+" (Werte)",e.digest,have.digest);
 }
 for(const [kind,label] of [["war@undated","War Stats"],["raid@undated","Raids (mehrere Wochenenden)"]]){
  const w=expected.evidence?.[kind];
  if(!w)continue;
  const have=got.evidence?.[kind];
  count(label+": Dateien",w.files,have?.files??0);
  if(!have)rows.push({name:label+": Werte je Datei",result:"MANUELL",hinweis:"nichts übernommen, Grund nicht unabhängig geklärt"});
  else eq(label+": Werte je Datei",w.digests.slice().sort().join(),have.digests.slice().sort().join());
 }
 // More than the files prove is a FAIL, also for kinds this check does not know (raid, units, ...): nothing the independent
 // side cannot derive may be stored. Only kind names appear in the output, never data.
 for(const kind of Object.keys(got.evidence||{}))
  if(!expected.evidence?.[kind])rows.push({name:"Gespeicherte Belegart ohne Beleg in den Dateien: "+kind,result:"FAIL",hinweis:"mehr als in den Dateien unabhängig belegt"});
 if(!expected.seasons?.length&&got.seasonRowsAccepted>0)rows.push({name:"Season: gespeichert, ohne Season-Datei",result:"FAIL",hinweis:"mehr als in den Dateien belegt"});
 if(!expected.members?.length&&got.memberPlayers>0)rows.push({name:"Members: gespeichert, ohne Members-Datei",result:"FAIL",hinweis:"mehr als in den Dateien belegt"});
 if(expected.cwlStatsUnmatchedRounds)eq("CWL Stats: Runden ohne eindeutigen Kriegsbezug werden nicht übernommen",String(0),String(got.evidence?.round?.lines??0),"Runden trotz fehlender eindeutiger Zuordnung gespeichert");
 return rows;
}
export const MESSAGE={
 PASS:"ERGEBNIS: PASS – Kriege, eigene Angriffe, Angriffsbelege und Missed-Einträge dieses Clans stimmen in Menge UND Werten (Sterne, Zerstörung, Ziel, Rathaus, Missed-Anzahl) mit der unabhängigen Berechnung überein. Season Stats und Clan Members stehen, soweit in den Dateien vorhanden, unter „zusatzvergleich“ und gehen in dieses Ergebnis ein. Ebenso CWL Stats, War Stats, Clankapital und Raids, soweit die Dateien in der Auswahl sind. NICHT bewiesen: Zusatzbelege außer Season, Members, CWL Stats, War Stats, Clankapital und Raids (fehlt eine dieser Dateien, entsteht keine Zeile und nichts gilt als bewiesen) und die Wertungen daraus.",
 MANUELL:"ERGEBNIS: MANUELL ZU KLÄREN – nicht bewiesen, kein PASS. Bitte die Zeilen mit MANUELL oder die Meldung „keine geeigneten Daten“ (Clan-Tag?) prüfen.",
 FAIL:"ERGEBNIS: FAIL – bitte die Zeilen mit FAIL melden."
};
