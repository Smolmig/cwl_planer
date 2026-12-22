#!/usr/bin/env node
"use strict";
// Erzeugt aus tables.cjs den LIVE-Lese-Export und das Register im TEST-Import. Aufruf: build.cjs [--check]
const fs=require("node:fs"),path=require("node:path");
const tables=require("./tables.cjs");
const exportPath=path.join(__dirname,"live-export.sql"),importPath=path.join(__dirname,"../lab/lab-mirror.sql");
const BEGIN="-- <mirror-register> (erzeugt von scripts/staging/mirror/build.cjs)",END="-- </mirror-register>";
const arr=a=>a.length?"array["+a.map(x=>`'${x}'`).join(",")+"]::text[]":"'{}'::text[]";

// Schwärzung je Zeile statt über das ganze Dokument: E-Mail-Adressen, Zugangstokens, Live-Projektname.
// Ein JSON-Zeichen wie Zeilenumbruch direkt vor der Adresse bleibt stehen, damit die Datei gültig bleibt.
const redact=x=>`regexp_replace(regexp_replace(regexp_replace(${x},
  '(\\\\u[0-9a-f]{4}|\\\\[bfnrt])?[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}', '\\1entfernt', 'g'),
  'eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}', 'entfernt', 'g'),
  'yjldnvfwposfwmzmcsow', 'live', 'g')`;

// Das Dokument entsteht aus vielen kleinen Textstücken (je Zeile eines) und wird in Teilen von rund 1 MB ausgegeben
// (die Sortierung lagert bei Bedarf auf die Platte aus). Ein großes jsonb-Dokument, verschachtelte
// Zusammenfügungen oder eine Suche über den ganzen Text brauchen ein Vielfaches an Speicher und können eine kleine Datenbank abstürzen lassen.
function exportSql(){
 const clanExpr=w=>w.replace(/\$CLAN/g,"c.id");
 const lit=x=>`'${x.replace(/'/g,"''")}'`;
 const exported=tables.filter(t=>!t.newerThanLive);
 const parts=exported.map((t,i)=>{
  // Actor columns keep only "was set" (value "actor"), never who it was.
  const actors=t.actors.map(a=>` || jsonb_build_object('${a}', case when t.${a} is null then null else 'actor' end)`).join("");
  const drop=[...t.drop,...t.helpers||[]],from=t.exportFrom||`${t.name} t where ${t.where}`,o=i+1;
  return `  select c.n, ${o}, 0, ${lit(`${i?",":""}"${t.name}":[`)} from clans c
  union all select c.n, ${o}, r.k, case when r.k > 1 then ',' else '' end || ${redact("r.j")} from clans c cross join lateral (
   select row_number() over () k, (to_jsonb(t)${drop.length?" - "+arr(drop):""}${actors})::text j from ${clanExpr(from)}) r
  union all select c.n, ${o}, 2000000000, ']' from clans c`;
 });
 // Gesamtzahl in LIVE je gekürzter Tabelle, damit im Labor sichtbar ist, was nicht mitkommt.
 const counts=exported.filter(t=>t.exportFrom).map(t=>`   '${t.name}', (select count(*) from ${t.name} t where ${clanExpr(t.where)})`);
 return `-- LIVE-Spiegel: reiner LESE-Export (erzeugt von scripts/staging/mirror/build.cjs aus tables.cjs, nicht von Hand ändern).
-- Führt NUR der Clanbesitzer selbst im SQL-Editor des Live-Projekts aus. Eine einzige SELECT-Anweisung: ändert nichts.
-- Vorher in der Zeile "wanted" den Clan-Tag (oder * für alle eigenen Clans) und die eigene Anmelde-E-Mail eintragen; das
-- TEST-Labor setzt beides beim Kopieren ein. Exportiert werden nur Clans, die diesem Konto gehören (gleiche Tags anderer Konten bleiben außen vor). Gibt es davon mehrere mit demselben
-- Tag (z. B. einen Ersatzclan), zählt der mit den meisten Kriegen. Ergebnis als JSON oder CSV speichern und NUR auf der
-- Testseite im TEST-Labor hochladen. Nicht in Chats, Tickets oder das Repository legen (private Clandaten).
-- Nicht enthalten: Konten, E-Mail-Adressen, Mitgliedschaften, Einladungen, Sperren, Tokens, Problemmeldungen.
-- E-Mail-Adressen, Zugangstokens und der Live-Projektname werden auch in Freitexten geschwärzt.
with wanted(tag, owner_email) as (values ('#DEIN_CLANTAG', 'DEINE_LOGIN_EMAIL')),
picked as (
 select distinct on (upper(c.clash_tag)) c.id, c.name, c.clash_tag from public.cwl_clans c
 join wanted w on c.clash_tag is not null and (w.tag = '*' or upper(c.clash_tag) = upper(w.tag))
 join auth.users u on u.id = c.owner_user_id and lower(u.email) = lower(w.owner_email)
 order by upper(c.clash_tag), (select count(*) from public.cwl_stat_wars s where s.clan_id = c.id) desc, c.created_at, c.id
),
clans as (select p.*, row_number() over (order by p.name, p.id) n from picked p),
pieces(clan_no, table_no, row_no, piece) as (
  select 0::bigint, 0, 0::bigint, concat('{"format":"cwl-live-mirror","version":1,"createdAt":', to_jsonb(now())::text, ',"clans":[')
  union all select c.n, 0, 0, concat(case when c.n > 1 then ',' else '' end, '{"sourceClanId":', to_jsonb(c.id)::text,
   ',"name":', ${redact("to_jsonb(c.name)::text")}, ',"tag":', to_jsonb(c.clash_tag)::text,
   ',"sourceRows":', jsonb_build_object(
${counts.join(",\n")})::text, ',"tables":{') from clans c
  union all
${parts.join("\n  union all\n")}
  union all select c.n, 1000000, 0, '}}' from clans c
  union all select 9000000000000, 0, 0, ']}'
)
-- Das Ergebnis kommt in Teilen von rund 1 MB (Zeile für Zeile aneinandergehängt ergibt sie das Dokument), damit die
-- Datenbank nie das ganze Dokument auf einmal im Speicher halten muss. Das TEST-Labor setzt die Teile wieder zusammen.
select string_agg(piece, '' order by clan_no, table_no, row_no) as mirror
from (select p.*, (sum(octet_length(p.piece)) over (order by p.clan_no, p.table_no, p.row_no)) / 1000000 part from pieces p) s
group by part order by part;
`;
}

function registerSql(){
 const rows=tables.map((t,i)=>{const [s,n]=t.name.split(".");return ` (${(i+1)*10},'${s}','${n}',$f$${t.where.replace(/\$CLAN/g,"$$1")}$f$,${arr(t.actors)},${arr(t.drop)})`;});
 return `${BEGIN}
truncate cwl_staging_pstthfgrkoklqstyftnx.mirror_registry;
insert into cwl_staging_pstthfgrkoklqstyftnx.mirror_registry(seq,schema_name,table_name,clan_where,actor_cols,dropped_cols) values
${rows.join(",\n")};
${END}`;
}

function withRegister(sql){
 const a=sql.indexOf(BEGIN),b=sql.indexOf(END);
 if(a<0||b<0)throw new Error("Registermarken fehlen in lab-mirror.sql");
 return sql.slice(0,a)+registerSql()+sql.slice(b+END.length);
}

const current=p=>fs.existsSync(p)?fs.readFileSync(p,"utf8"):"";
const want=[[exportPath,exportSql()],[importPath,withRegister(current(importPath))]];
if(require.main===module){
 if(process.argv.includes("--check")){
  const stale=want.filter(([p,t])=>current(p)!==t).map(([p])=>path.basename(p));
  if(stale.length){console.error("veraltet: "+stale.join(", ")+" (node scripts/staging/mirror/build.cjs)");process.exit(1);}
 }else for(const [p,t] of want)fs.writeFileSync(p,t);
}
module.exports={exportSql,registerSql,withRegister};
