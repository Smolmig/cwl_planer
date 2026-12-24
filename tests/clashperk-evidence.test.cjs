const {test,before}=require("node:test");
const assert=require("node:assert/strict");
const clan="#GYY2LGQ",team="Test ("+clan+")",p="#GQL";
let classifyBooks,collectEvidence,clashPerkScore;
before(async()=>({classifyBooks,collectEvidence,clashPerkScore}=await import("../cwl-clashperk-evidence.mjs")));
const sheet=(head,rows,name=team)=>({name,rows:[head.split("|"),...rows]});
const collect=(books,scope,parsed={})=>collectEvidence(parsed,
 classifyBooks(books.map((workbook,index)=>({workbook,index})),clan).extra,clan,
 {now:Date.UTC(2025,0,1),scopeFor:()=>scope}).facts;
const season=(value=0,name="1 Jan – 29 Jan 2024")=>sheet(
 "Name|Tag|Discord|Username|ID|Current Clan|Town Hall|Total Donated|Total Received|Total Attacks|Versus Attacks|Trophies Gained|Season-End Trophies|Versus-Trophies Gained|War-Stars Gained|CWL-Stars Gained|Gold Looted|Elixir Looted|Dark Elixir Looted|Clan Games|Capital Gold Looted|Capital Gold Contributed|Activity Score",
 [["Name",p,"private","private",999,"private",15,value,null,100,2,-7,1200,0,9,7,0,1,2,500,40,20,999]],name);
test("season scope, unknown vs zero, ignored Discord and uncertain metrics, conflicting overlap",()=>{
 const facts=collect([[season()],[season()],[season(10,"1 Feb – 29 Feb 2024")]]);
 assert.equal(facts.length,2);
 assert.equal(facts[0].data.donated,0);
 assert.equal(facts[0].data.trophies,-7);
 assert.ok(!("received" in facts[0].data));
 assert.doesNotMatch(JSON.stringify(facts),/private|999|totalAttacks|activity/i);
 assert.throws(()=>collect([[season()],[season(10)]]),/Abweichende/);
 assert.throws(()=>collect([[season(1,"31 Feb – 3 Mar 2024")]]));
 assert.throws(()=>collect([[season(-1)]]));
 assert.throws(()=>collect([[sheet("Name|Discord",[])]]));
});
const capital=date=>sheet("Weekend|League|Total Loot|Avg. Loot|Total Attacks|Raids Completed|Offensive Reward|Defensive Reward|Trophy Gained|Remark",
 [[date,"Gold",1200,200,6,2,100,50,-2,"Stayed"]]);
const raid=(count,used=6)=>sheet("Name|Tag|Total Loot|Attack Limit|Bonus Attack Limit|Attacks Used|Attacks Missed|Participation|Weekends",
 [["A",p,1200,5,1,used,0,1,count]]);
test("one weekend needs unique completed totals, 52 stays a separate observation",()=>{
 const books=[[raid(1)],[capital("2024-01-05")],[raid(52)]];
 const facts=collect(books,"2024-01-15");
 assert.deepEqual(facts.map(f=>f.scope),["2024-01-05","2024-01-05","2024-01-15/52"]);
 assert.throws(()=>collect([[raid(1)]]),/eindeutig/);
 assert.throws(()=>collect([[raid(52,5)]],"2024-01-15"));
 assert.throws(()=>collect([...books,[capital("2024-01-12")]],"2024-01-15"),/eindeutig/);
 assert.throws(()=>collect([[capital("2025-01-03")]]));
 const other=raid(1);other.name="Test (#QGL)";
 assert.throws(()=>collect([[other]]),/anderen Clan/);
});
test("members deduplicate levels by tag and reject inconsistent equipment",()=>{
 const book=[sheet("NAME|TAG|Discord|Username|ID|CLAN|ROLE|Trophies|League Tier|War Preference|Town-Hall|Rushed %|Lab Upgrades Done|Hero Upgrades Done|King|Gold Grab",
  [["A",p,"private","private",999,"Test","Mem",1200,"Gold","out",15,0,90,80,40,1234]],"All Members"),
  sheet("NAME|TAG|Town-Hall|Rushed %|King|Orb",[["B",p,15,0,40,8]],"Units"),
  sheet("NAME|TAG|Town-Hall|Orb",[["C",p,15,8]],"Equipment")];
 const [f]=collect([book],"2024-01-05");
 assert.equal(f.data["level:Orb"],8);assert.equal(f.data["achievement:Gold Grab"],1234);
 assert.doesNotMatch(JSON.stringify(f),/private|999/);
 assert.throws(()=>collect([book]));
 book[2].rows[1][3]=7;
 assert.throws(()=>collect([book],"2024-01-05"),/Ausrüstung/);
});
test("war participation cannot silently take dates from the filename",()=>{
 const last=sheet("Name|Tag|Clan|Total Wars|Last War Date|Duration",[["A",p,"Test",5,45292,"days"]],"All Clans");
 assert.throws(()=>collect([[last]],"2023-01-01/2023-12-01/cw"),/außerhalb/);
 assert.equal(collect([[last]],"2024-01-01/2024-02-01/cw")[0].data.lastDay,"2024-01-01");
 const stats=sheet("Name|Tag|Town Hall|Wars Participated|Number of Attacks|Total Stars|Avg. Stars|True Stars|Avg. True Stars|Total Dest|Avg. Dest|Three Stars|Two Stars|One Stars|Zero Stars|Missed|Total Defenses|Total Def Stars|Avg. Def Stars|Total Def Dest|Avg. Def Dest|Avg. Target Position|Avg. Target Distance|Avg. TH Distance|Test|"+clan,
  [["A",p,14,1,1,3,3,3,3,100,100,1,0,0,0,0,1,3,3,100,100,1,-1,0]]);
 assert.throws(()=>collect([[stats]]));
 assert.equal(collect([[stats]],"2024-01-01/2024-02-01/alle")[0].data.avgDistance,-1);
});
test("observed score prefers stars, then damage per target and uses whole team",()=>{
 const event=(stars,reportedDestruction)=>({defender_tag:p,stars,reportedDestruction});
 assert.deepEqual(clashPerkScore([event(1,95),event(2,60),event(2,80)],5),{attacks:3,stars:2,destruction:16});
 assert.equal(clashPerkScore([],5),null);
});
test("seven distinct CWL matches require both sides and keep league bonus separate",()=>{
 const parsed={wars:[],events:[]},opponents=[..."PYLQGRJ"].map(v=>"#GG"+v);
 const league=sheet("Name|Tag|Town Hall|Wars Participated|Number of Attacks|Attack Percentage|Total Stars|Avg. Stars|True Stars|Avg. True Stars|Total Dest|Avg Dest|Three Stars|Two Stars|One Stars|Zero Stars|Missed|Total Defenses|Defensive Stars|Avg. Defensive Stars|Total Defensive Destruction|Avg Defensive Destruction|Lower TH Hits (Dips)|Upper TH Hits (Reaches)|Avg. Target Position|Avg. Target Distance|Test|"+clan,
  [["A",p,15,7,7,100,21,3,21,3,700,100,7,0,0,0,0,7,14,2,560,80,0,0,1,0]]);
 const ranking=sheet("Rank|Clan|Tag|Attacks|Stars|Destruction",[clan,...opponents].map((t,i)=>[i+1,"Test",t,7,i?14:91,700]));
 const rounds=sheet("Round|Clan|Clan Tag|Attacks|Stars|Destruction|Opponent|Opponent Tag|Opponent Attacks|Opponent Stars|Opponent Destruction",
  opponents.map((t,i)=>[i+1,"Test",clan,1,3,100,"Other",t,1,2,80]));
 const days=opponents.map((tag,i)=>{
  const war_key="cp:"+(i+1);
  parsed.wars.push({war_key,opponent_tag:tag,team_size:1,war_type:"cwl",started_at:"2024-06-0"+(i+1)});
  for(const home of [true,false])parsed.events.push({war_key,home,globalOrder:home?1:2,
   attacker_tag:home?p:"#LYQ",defender_tag:home?"#LYQ":p,stars:home?3:2,gained:home?3:2,
   reportedDestruction:home?100:80,position:1,target:1,attacker_th:15,defender_th:15});
  return sheet("Clan|Opponent|Attacker|Attacker Tag|Stars|True Stars|Gained|Destruction|Defender|Defender Tag|Attacker Map|Attacker TH|Defender Map|Defender TH|Defensive Stars|Defensive Destruction",
   [["Test","Other","A",p,3,3,0,100,"B","#LYQ",1,15,1,15,2,80]],"Round "+(i+1)+" - Test");
 });
 const parse=()=>collect([[league,ranking,rounds,...days]],null,parsed);
 assert.equal(parse().filter(f=>f.kind==="round").length,7);
 assert.equal(parse().find(f=>f.kind==="ranking").data.bonusInclusiveStars,91);
 parsed.wars.push({...parsed.wars[0],war_key:"cp:88",started_at:"2024-06-20"});
 parsed.events.push({...parsed.events[0],war_key:"cp:88"});
 assert.throws(parse,/eindeutig/);
 parsed.wars.pop();parsed.events.pop();
 rounds.rows[1][10]=81;
 assert.throws(parse,/Rundenergebnis/);
});

test("separately delivered CWL Stats resolve only to ONE stored war group; otherwise stay omitted",()=>{
 const parsed={wars:[],events:[]},opponents=[..."PYLQGRJ"].map(v=>"#GG"+v);
 const league=sheet("Name|Tag|Town Hall|Wars Participated|Number of Attacks|Attack Percentage|Total Stars|Avg. Stars|True Stars|Avg. True Stars|Total Dest|Avg Dest|Three Stars|Two Stars|One Stars|Zero Stars|Missed|Total Defenses|Defensive Stars|Avg. Defensive Stars|Total Defensive Destruction|Avg Defensive Destruction|Lower TH Hits (Dips)|Upper TH Hits (Reaches)|Avg. Target Position|Avg. Target Distance|Test|"+clan,
  [["A",p,15,7,7,100,21,3,21,3,700,100,7,0,0,0,0,7,14,2,560,80,0,0,1,0]]);
 const ranking=sheet("Rank|Clan|Tag|Attacks|Stars|Destruction",[clan,...opponents].map((t,i)=>[i+1,"Test",t,7,i?14:91,700]));
 const rounds=sheet("Round|Clan|Clan Tag|Attacks|Stars|Destruction|Opponent|Opponent Tag|Opponent Attacks|Opponent Stars|Opponent Destruction",
  opponents.map((t,i)=>[i+1,"Test",clan,1,3,100,"Other",t,1,2,80]));
 const days=opponents.map((tag,i)=>{
  const war_key="cp:"+(i+1);
  parsed.wars.push({war_key,opponent_tag:tag,team_size:1,war_type:"cwl",started_at:"2024-06-0"+(i+1)});
  for(const home of [true,false])parsed.events.push({war_key,home,globalOrder:home?1:2,
   attacker_tag:home?p:"#LYQ",defender_tag:home?"#LYQ":p,stars:home?3:2,gained:home?3:2,
   reportedDestruction:home?100:80,position:1,target:1,attacker_th:15,defender_th:15});
  return sheet("Clan|Opponent|Attacker|Attacker Tag|Stars|True Stars|Gained|Destruction|Defender|Defender Tag|Attacker Map|Attacker TH|Defender Map|Defender TH|Defensive Stars|Defensive Destruction",
   [["Test","Other","A",p,3,3,0,100,"B","#LYQ",1,15,1,15,2,80]],"Round "+(i+1)+" - Test");
 });
 const run=(batch,stored)=>collectEvidence(batch,classifyBooks([[league,ranking,rounds,...days]].map((workbook,index)=>({workbook,index})),clan).extra,
  clan,{now:Date.UTC(2025,0,1),automatic:true,stored,scopeFor:()=>assert.fail("no prompt")});
 const empty={wars:[],events:[]};
 const none=run(empty,null);
 assert.equal(none.facts.length,0);assert.match(none.skipped[0].reason,/CWL Attack Log/);
 const stored={wars:parsed.wars,events:parsed.events,weekends:[]};
 const hit=run(empty,stored);
 assert.equal(hit.skipped.length,0);
 assert.equal(hit.facts.filter(f=>f.kind==="round").length,7);
 assert.equal(hit.facts.find(f=>f.kind==="ranking").data.bonusInclusiveStars,91);
 // The stored context must not duplicate or override groups present in the same batch.
 assert.equal(run(parsed,stored).facts.filter(f=>f.kind==="round").length,7);
 // An ambiguous second stored group is never guessed.
 const twin={wars:[...parsed.wars,{...parsed.wars[0],war_key:"cp:88",started_at:"2024-06-20"}],
  events:[...parsed.events,{...parsed.events[0],war_key:"cp:88"}],weekends:[]};
 assert.equal(run(empty,twin).facts.length,0);
 // A changed result is rejected, not repaired from stored data.
 rounds.rows[1][10]=81;
 assert.throws(()=>run(empty,stored),/Rundenergebnis/);
});

test("stored context is read defensively and a missing or malformed RPC means no context",async()=>{
 const {readStoredContext}=await import("../cwl-clashperk-import-db.mjs");
 const ok={hits:[{war_key:"cp:1",order:"1",data:{home:true,attacker:"#QGL",defender:"#GGL",th:13,targetTh:13,position:1,target:1,gained:2,stars:2,destruction:80}}],
  capital:[{scope:"2024-01-05",data:{loot:1000,attacks:30}}]};
 const sb=data=>({rpc:async()=>data});
 const wars=[{war_key:"cp:1",war_type:"cwl",source:"import"},{war_key:"cp:2",war_type:"cwl",source:"api"}];
 const got=await readStoredContext(sb({data:ok,error:null}),"c",wars);
 assert.equal(got.wars.length,1);assert.equal(got.events[0].attacker_tag,"#QGL");assert.deepEqual(got.weekends,[["2024-01-05",{loot:1000,attacks:30}]]);
 assert.equal(await readStoredContext(sb({data:null,error:{code:"42883"}}),"c",wars),null);
 assert.equal(await readStoredContext(sb({data:{...ok,hits:[{...ok.hits[0],war_key:"x"}]},error:null}),"c",wars),null);
 assert.equal(await readStoredContext(sb({data:{...ok,capital:[{scope:"bad",data:{}}]},error:null}),"c",wars),null);
 assert.equal(await readStoredContext({rpc:async()=>{throw Error("net")}},"c",wars),null);
});

test("automatic import never requests metadata or fabricates a date; safe tagged rows survive",()=>{
 const tagged=season(0,"1 Jan – 29 Jan 2024 ("+clan+")");
 const books=[[raid(1)],[capital("2024-01-05")],[raid(52)],[season()],[tagged]];
 const {extra}=classifyBooks(books.map((workbook,index)=>({workbook,index})),clan);
 const result=collectEvidence({},extra,clan,{now:Date.UTC(2025,0,1),automatic:true,
  scopeFor:()=>assert.fail("Metadata prompt must not be used")});
 assert.deepEqual(result.facts.map(f=>[f.kind,f.scope]),[
  ["capital","2024-01-05"],["raid","2024-01-05"],["season","2024-01-01/2024-01-29"]]);
 assert.deepEqual(result.skipped.map(f=>f.index),[2,3]);
 assert.equal(result.facts[2].data.donated,0);
 assert.ok(!("received" in result.facts[2].data));
});
test("a single-weekend Raid resolves to ONE stored Clankapital weekend and never to two",()=>{
 const {extra}=classifyBooks([[raid(1)]].map((workbook,index)=>({workbook,index})),clan);
 const run=stored=>collectEvidence({wars:[],events:[]},extra,clan,{now:Date.UTC(2025,0,1),automatic:true,stored});
 const one=run({wars:[],events:[],weekends:[["2024-01-05",{loot:1200,attacks:6}]]});
 assert.deepEqual(one.facts.map(f=>[f.kind,f.scope]),[["raid","2024-01-05"]]);
 const two=run({wars:[],events:[],weekends:[["2024-01-05",{loot:1200,attacks:6}],["2024-01-12",{loot:1200,attacks:6}]]});
 assert.equal(two.facts.length,0);assert.equal(two.skipped.length,1);
 assert.equal(run({wars:[],events:[],weekends:[["2024-01-05",{loot:1,attacks:6}]]}).facts.length,0);
});

test("automatic import leaves ambiguous single-weekend raids untouched, keeps dated capital facts",()=>{
 const books=[[raid(1)],[capital("2024-01-05")],[capital("2024-01-12")]];
 const {extra}=classifyBooks(books.map((workbook,index)=>({workbook,index})),clan);
 const result=collectEvidence({},extra,clan,{now:Date.UTC(2025,0,1),automatic:true});
 assert.equal(result.facts.length,2);
 assert.ok(result.facts.every(f=>f.kind==="capital"));
 assert.equal(result.skipped.length,1);
});
test("automatic import keeps contradictory proven evidence fail-closed",()=>{
 const a=season(1,"1 Jan – 29 Jan 2024 ("+clan+")"),b=season(2,a.name);
 const {extra}=classifyBooks([[a],[b]].map((workbook,index)=>({workbook,index})),clan);
 assert.throws(()=>collectEvidence({},extra,clan,{now:Date.UTC(2025,0,1),automatic:true}),/Abweichende/);
});

test("automatic classification skips explicitly foreign files without accepting mixed sources",()=>{
 const foreign=raid(1);foreign.name="Foreign (#QGL)";
 const {extra,skipped}=classifyBooks([[foreign],[capital("2024-01-05")]].map((workbook,index)=>({workbook,index})),clan,{automatic:true});
 assert.equal(extra.length,1);assert.equal(skipped.length,1);assert.equal(skipped[0].index,0);
 const mixed=[{name:"Test ("+clan+")",rows:[["Tag","Name","Position","Town Hall","War ID","Attack Order"],Array.from({length:17},(_,i)=>i===16?"#QGL":null)]}];
 // Contradictory row and sheet tags remain for the strict history parser.
 assert.equal(classifyBooks([{workbook:mixed,index:0}],clan,{automatic:true}).history.length,1);
});
test("automatic supplementary families exclude all contradictory copies; independent data remains",async()=>{
 const {collectAutomaticEvidence}=await import("../cwl-clashperk-evidence.mjs");
 const a=season(1,"1 Jan – 29 Jan 2024 ("+clan+")"),b=season(2,a.name);
 for(const books of [[[a],[b],[capital("2024-01-05")],[raid(1)]],[[b],[a],[capital("2024-01-05")],[raid(1)]]]){
  const {extra}=classifyBooks(books.map((workbook,index)=>({workbook,index})),clan);
  const result=await collectAutomaticEvidence({},extra,clan,{now:Date.UTC(2025,0,1)});
  assert.deepEqual(result.facts.map(f=>f.kind),["capital","raid"]);
  assert.deepEqual(result.skipped.map(f=>f.index),[0,1]);
 }
});
test("a conflicting capital family cannot leave dependent raid evidence behind",async()=>{
 const {collectAutomaticEvidence}=await import("../cwl-clashperk-evidence.mjs");
 const a=capital("2024-01-05"),b=capital("2024-01-05");b.rows[1][2]=1300;
 const {extra}=classifyBooks([[a],[raid(1)],[b],[season(0,"1 Jan – 29 Jan 2024 ("+clan+")")]].map((workbook,index)=>({workbook,index})),clan);
 const result=await collectAutomaticEvidence({},extra,clan,{now:Date.UTC(2025,0,1)});
 assert.deepEqual(result.facts.map(f=>f.kind),["season"]);
 assert.deepEqual(result.skipped.map(f=>f.index),[0,1,2]);
});
test("an invalid supplementary header blocks its dependent family but not independent data",async()=>{
 const {collectAutomaticEvidence}=await import("../cwl-clashperk-evidence.mjs");
 const broken=capital("2024-01-05");broken.rows[0].push("Unknown");
 const {extra,skipped}=classifyBooks([[broken],[raid(1)],[season(0,"1 Jan – 29 Jan 2024 ("+clan+")")]].map((workbook,index)=>({workbook,index})),clan,{automatic:true});
 const result=await collectAutomaticEvidence({},extra,clan,{now:Date.UTC(2025,0,1),skipped});
 assert.deepEqual(result.facts.map(f=>f.kind),["season"]);
 assert.deepEqual(result.skipped.map(f=>f.index),[0,1]);
});
test("an excluded CWL war removes the complete dependent group, not unrelated hits or capital",async()=>{
 const {evidenceForWars}=await import("../cwl-clashperk-evidence.mjs");
 const facts=[
  {kind:"round",scope:"cp:1",data:{anchor:"cp:1"}},
  {kind:"round",scope:"cp:2",data:{anchor:"cp:1"}},
  {kind:"ranking",scope:"cp:1"},{kind:"league",scope:"cp:1"},{kind:"defense",scope:"cp:1"},
  {kind:"hit",scope:"cp:1"},{kind:"hit",scope:"cp:2"},
  {kind:"round",scope:"cp:3",data:{anchor:"cp:3"}},{kind:"ranking",scope:"cp:3"},
  {kind:"capital",scope:"2024-01-05"}
 ];
 const result=evidenceForWars(facts,new Set(["cp:1","cp:2","cp:3"]),new Set(["cp:2"]));
 assert.equal(result.omittedLeagueGroups,1);
 assert.deepEqual(result.facts.map(f=>[f.kind,f.scope]),[
  ["hit","cp:1"],["round","cp:3"],["ranking","cp:3"],["capital","2024-01-05"]]);
});
test("clan-bound undated multiweek raids are content-addressed, not dated or additive",async()=>{
 const {collectAutomaticEvidence}=await import("../cwl-clashperk-evidence.mjs");
 const a=raid(52);a.rows.push(["B","#QGL",500,5,0,4,1,1,52]);
 const b={...a,rows:[a.rows[0],...a.rows.slice(1).reverse()]};
 const changed=raid(52);changed.rows[1][2]=1300;
 const {extra}=classifyBooks([[a],[b],[changed]].map((workbook,index)=>({workbook,index})),clan);
 const result=await collectAutomaticEvidence({},extra,clan,{now:Date.UTC(2025,0,1)});
 assert.equal(result.facts.length,3);
 assert.equal(new Set(result.facts.map(f=>f.scope)).size,2);
 assert.ok(result.facts.every(f=>/^u:[0-9a-f]{64}$/.test(f.scope)&&f.kind==="raid"));
 assert.equal(result.skipped.length,0);
 const single=await collectAutomaticEvidence({},classifyBooks([{workbook:[raid(52)],index:0}],clan).extra,clan);
 assert.equal(single.facts[0].scope,"u:"+require("node:crypto").createHash("sha256").update(JSON.stringify([
  "raid",[[p,[["attacks","6"],["bonus","1"],["limit","5"],["loot","1200"],["missed","0"],["participation","1"],["weekends","52"]]]]
 ])).digest("hex"));
});
test("clan-bound War Stats preserve undated aggregates without creating attacks",async()=>{
 const {collectAutomaticEvidence}=await import("../cwl-clashperk-evidence.mjs");
 const stats=sheet("Name|Tag|Town Hall|Wars Participated|Number of Attacks|Total Stars|Avg. Stars|True Stars|Avg. True Stars|Total Dest|Avg. Dest|Three Stars|Two Stars|One Stars|Zero Stars|Missed|Total Defenses|Total Def Stars|Avg. Def Stars|Total Def Dest|Avg. Def Dest|Avg. Target Position|Avg. Target Distance|Avg. TH Distance|Test|"+clan,
  [["A",p,14,1,1,3,3,3,3,100,100,1,0,0,0,0,1,3,3,100,100,1,-1.25,0]]);
 const {extra}=classifyBooks([{workbook:[stats],index:0}],clan);
 const result=await collectAutomaticEvidence({},extra,clan);
 assert.equal(result.facts.length,1);
 assert.equal(result.facts[0].kind,"war");
 assert.match(result.facts[0].scope,/^u:[0-9a-f]{64}$/);
 assert.equal(result.facts[0].data.avgDistance,-1.25);
 assert.equal(result.facts[0].data.missed,0);
});

test("Server refusals become actionable German text without raw SQL", async()=>{
 const {refusalText,commitClashPerkMerge}=await import("../cwl-clashperk-import-db.mjs");
 assert.match(refusalText({message:"Ambiguous CWL match"}),/Nichts wurde übernommen.*CWL Attack Log/);
 assert.match(refusalText({message:"Ambiguous weekend"}),/Nichts wurde übernommen.*Clankapital-Export/);
 assert.match(refusalText({message:"Unverified CWL ranking"}),/sieben gespeicherten Runden/);
 assert.equal(refusalText({message:"permission denied for table x"}),null);
 // Refusals the migrations actually raise (no errcode: P0001) must reach the user as their own text, not as the generic one.
 assert.match(refusalText({message:"API/ClashPerk overlap requires complete attack evidence"}),/noch lief.*weglassen/);
 assert.match(refusalText({message:"API/ClashPerk identity is ambiguous or attacks differ; no changes saved"}),/nicht eindeutig/);
 assert.match(refusalText({message:"Stored ClashPerk attack evidence differs in war x; no changes saved"}),/stimmt nicht mit diesem Export/);
 assert.match(refusalText({message:"Not authorized"}),/Berechtigung/);
 const {diagnosticCode}=await import("../cwl-clashperk-import-db.mjs");
 assert.equal(diagnosticCode({code:"P0001",message:"secret detail"})," (Diagnose: P0001)");
 assert.equal(diagnosticCode({code:"PGRST203"})," (Diagnose: PGRST203)");
 assert.equal(diagnosticCode({code:"oops secret"}),"");
 const plan={conflicts:[],skip:[],insert:[],extend:[],review:{revision:"r",added:1,enriched:0},
  facts:[],wars:[],attacks:[],missed:[]};
 const sb={rpc:async()=>({data:null,error:{code:"P0001",message:"Ambiguous weekend"}})};
 // The payload builder needs at least one fact or war to reach the RPC; keep the call minimal.
 await assert.rejects(commitClashPerkMerge(sb,{...plan,facts:[{kind:"raid",scope:"2024-01-05",subject:"#QGL",data:{}}]},
  {clanId:"c",clanTag:"#QGL",assertCurrent:()=>true}),/Clankapital-Export/);
 const unknown={rpc:async()=>({data:null,error:{code:"P0001",message:"something internal"}})};
 await assert.rejects(commitClashPerkMerge(unknown,{...plan,facts:[{kind:"raid",scope:"2024-01-05",subject:"#QGL",data:{}}]},
  {clanId:"c",clanTag:"#QGL",assertCurrent:()=>true}),e=>/Import nicht bestätigt.*\(Diagnose: P0001\)$/.test(e.message)&&!/something internal/.test(e.message));
});

test("zu große Importe werden schon vor der Vorschau abgelehnt, ohne Serveraufruf",async()=>{
 const {previewClashPerkEvidence}=await import("../cwl-clashperk-import-db.mjs");
 let calls=0;const sb={rpc:async()=>{calls++;return {data:null,error:null}}};
 const facts=[{kind:"hit",scope:"cp:1",subject:"1",data:{note:"x".repeat(9000001)}}];
 await assert.rejects(previewClashPerkEvidence(sb,"c","#GYY2LGQ",{insert:[],extend:[],attacks:[],missed:[],facts}),/Zu viele Daten/);
 assert.equal(calls,0);
});
