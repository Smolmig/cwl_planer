#!/usr/bin/env node
"use strict";
// Erzeugt aus tables.cjs den LIVE-Lese-Export und das Register im TEST-Import. Aufruf: build.cjs [--check]
const fs=require("node:fs"),path=require("node:path");
const tables=require("./tables.cjs");
const exportPath=path.join(__dirname,"live-export.sql"),importPath=path.join(__dirname,"../lab/lab-mirror.sql");
const BEGIN="-- <mirror-register> (erzeugt von scripts/staging/mirror/build.cjs)",END="-- </mirror-register>";
const arr=a=>a.length?"array["+a.map(x=>`'${x}'`).join(",")+"]::text[]":"'{}'::text[]";

function exportSql(){
 const parts=tables.filter(t=>!t.newerThanLive).map(t=>{
  // Actor columns keep only "was set" (value "actor"), never who it was.
  const actors=t.actors.map(a=>` || jsonb_build_object('${a}', case when t.${a} is null then null else 'actor' end)`).join("");
  return `    '${t.name}', (select coalesce(jsonb_agg(to_jsonb(t)${t.drop.length?" - "+arr(t.drop):""}${actors}), '[]'::jsonb) from ${t.name} t where ${t.where.replace(/\$CLAN/g,"c.id")})`;
 });
 // jsonb_build_object takes at most 100 arguments: build the table map in blocks.
 const blocks=[];for(let i=0;i<parts.length;i+=40)blocks.push("   jsonb_build_object(\n"+parts.slice(i,i+40).join(",\n")+")");
 return `-- LIVE-Spiegel: reiner LESE-Export (erzeugt von scripts/staging/mirror/build.cjs aus tables.cjs, nicht von Hand ändern).
-- Führt NUR der Clanbesitzer selbst im SQL-Editor des Live-Projekts aus. Eine einzige SELECT-Anweisung: ändert nichts.
-- Vorher in der Zeile "wanted" den Clan-Tag (oder * für alle eigenen Clans) und die eigene Anmelde-E-Mail eintragen; das
-- TEST-Labor setzt beides beim Kopieren ein. Exportiert werden nur Clans, die diesem Konto gehören (gleiche Tags anderer Konten bleiben außen vor). Gibt es davon mehrere mit demselben
-- Tag (z. B. einen Ersatzclan), zählt der mit den meisten Kriegen. Ergebnis als JSON oder CSV speichern und NUR auf der
-- Testseite im TEST-Labor hochladen. Nicht in Chats, Tickets oder das Repository legen (private Clandaten).
-- Nicht enthalten: Konten, E-Mail-Adressen, Mitgliedschaften, Einladungen, Sperren, Tokens, Problemmeldungen.
with wanted(tag, owner_email) as (values ('#DEIN_CLANTAG', 'DEINE_LOGIN_EMAIL')),
clans as (
 select distinct on (upper(c.clash_tag)) c.id, c.name, c.clash_tag from public.cwl_clans c
 join wanted w on c.clash_tag is not null and (w.tag = '*' or upper(c.clash_tag) = upper(w.tag))
 join auth.users u on u.id = c.owner_user_id and lower(u.email) = lower(w.owner_email)
 order by upper(c.clash_tag), (select count(*) from public.cwl_stat_wars s where s.clan_id = c.id) desc, c.created_at, c.id
),
mirror as (
 select jsonb_build_object('format', 'cwl-live-mirror', 'version', 1, 'createdAt', now(), 'clans',
  coalesce((select jsonb_agg(jsonb_build_object('sourceClanId', c.id, 'name', c.name, 'tag', c.clash_tag, 'tables',
${blocks.join("\n   ||\n")}
  ) order by c.name) from clans c), '[]'::jsonb)) as doc
)
-- Zur Sicherheit werden E-Mail-Adressen, Zugangstokens und der Live-Projektname auch in Freitexten geschwärzt.
-- Ein JSON-Zeichen wie Zeilenumbruch direkt vor der Adresse bleibt stehen, damit die Datei gültig bleibt.
select regexp_replace(regexp_replace(regexp_replace(doc::text,
  '(\\\\u[0-9a-f]{4}|\\\\[bfnrt])?[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}', '\\1entfernt', 'g'),
  'eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}', 'entfernt', 'g'),
  'yjldnvfwposfwmzmcsow', 'live', 'g') as mirror
from mirror;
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
