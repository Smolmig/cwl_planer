const {test}=require("node:test");const assert=require("node:assert/strict");
const {scan}=require("../scripts/staging/mirror/scan.cjs");
test("synthetischer, zulässiger Spiegelkandidat besteht",()=>{
 const r=scan({meta:{takenAt:"2026-12-18T10:00:00Z"},clan:{tag:"#2PPP"},members:[{tag:"#2PPPQ0",name:"Alpha"}],wars:[{war_key:"normal:1:#8LLL"}],attacks:[],checkpoints:{raid:"2026-12-14"}});
 assert.deepEqual(r,{ok:true,findings:[]});
});
test("Identitäten, Tokens, Secrets, Einladungen und Produktionsbezug werden blockiert",()=>{
 const bad={clan:{},members:[{tag:"#A",email:"x@example.com"}],auth:{access_token:"abc"},plans:{invite_code:"zzz",note:"yjldnvfwposfwmzmcsow"},
  activity:{k:"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop"},grind:{service_role:"x"}};
 const kinds=scan(bad).findings.map(f=>f.kind).join("|");
 for(const k of ["nicht zugelassener Bereich auth","verbotener Schlüssel access_token","verbotener Schlüssel invite_code","Produktions-Projektreferenz","JWT/Token","E-Mail-Adresse","verbotener Schlüssel service_role"])assert.ok(kinds.includes(k),k);
 assert.equal(scan(bad).ok,false);
});
test("Ausgabe enthält nie Rohwerte",()=>{
 const r=scan({members:[{n:"geheim@example.com"}]});assert.ok(!JSON.stringify(r).includes("geheim"));
});
test("Spiegel-Register, Lese-Export und TEST-Import stammen aus derselben Quelle",()=>{
 require("node:child_process").execFileSync(process.execPath,["scripts/staging/mirror/build.cjs","--check"],{cwd:require("node:path").resolve(__dirname,"..")});
});
