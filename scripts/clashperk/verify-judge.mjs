// Pure verdict logic for scripts/clashperk/verify-originals.mjs (kept separate so negative controls can feed numbers).
// Rule: only an EXACT match with the independently derived, evidence-backed quantity is PASS. More than the files hold,
// or nothing although eligible data exists, is FAIL. Anything in between is MANUAL (not proven), never PASS.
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
 const nothing=expected.wars===0&&expected.ownKeys===0&&expected.missedRecords===0;
 const verdict=rows.some(r=>r.result==="FAIL")?"FAIL":nothing||rows.some(r=>r.result==="MANUELL")?"MANUELL":"PASS";
 return {rows,verdict,nothingToCheck:nothing};
}
export const MESSAGE={
 PASS:"ERGEBNIS: PASS – Kriege, eigene Angriffe, Angriffsbelege und Missed-Einträge dieses Clans stimmen mengenmäßig exakt mit der unabhängigen Zählung überein. NICHT bewiesen: Zusatzbelege (CWL Stats, Raids, Season, …) und die richtige Zuordnung einzelner Zeilen.",
 MANUELL:"ERGEBNIS: MANUELL ZU KLÄREN – nicht bewiesen, kein PASS. Bitte die Zeilen mit MANUELL oder die Meldung „keine geeigneten Daten“ (Clan-Tag?) prüfen.",
 FAIL:"ERGEBNIS: FAIL – bitte die Zeilen mit FAIL melden."
};
