"use strict";
// Test-only: kleiner PostgREST-Ersatz für Edge Functions gegen die lokale Wegwerf-DB (nur lokaler Unix-Socket).
// Unterstützt genau die Abfrageformen, die Collector und TEST-Labor benutzen; alles andere ist ein Fehler, kein leeres Ergebnis.
const { createStack } = require("./local-stack.cjs");
const q = v => "'" + String(v).replace(/'/g, "''") + "'";
const id = v => { if (!/^[a-z_][a-z0-9_]*$/.test(v)) throw Error("Bezeichner " + v); return '"' + v + '"'; };
function createRest({ port, users }) {
  const { psql } = createStack({ port });
  const as = (role, sub, sql) => psql(`begin;\nset local request.jwt.claims=${q(JSON.stringify({ role, sub }))};\nset local request.jwt.claim.sub=${q(sub || "")};\nset local request.jwt.claim.role=${q(role)};\nset local role ${role};\n${sql};\ncommit;`);
  return async request => {
    const url = new URL(request.url), path = url.pathname.replace("/rest/v1/", ""), bearer = (request.headers.get("authorization") || "").slice(7);
    const role = bearer === "service" ? "service_role" : users[bearer] ? "authenticated" : "anon", sub = users[bearer];
    const body = request.method === "POST" ? await request.json() : null;
    try {
      let sql;
      if (path.startsWith("rpc/")) {
        const name = path.slice(4), args = Object.entries(body || {});
        const types = JSON.parse(await psql(`select coalesce(jsonb_object_agg(n,t),'{}') from pg_proc p, unnest(p.proargnames[1:p.pronargs],p.proargtypes::oid[]) u(n,o), format_type(u.o,null) t where p.oid=(select oid from pg_proc where proname=${q(name)} and pronamespace='public'::regnamespace)`));
        const lit = (k, v) => { if (!types[k]) throw Error("Parameter " + k); return v === null ? "null" : /^jsonb?$/.test(types[k]) ? q(JSON.stringify(v)) + "::" + types[k] : /\[\]$/.test(types[k]) ? `array(select jsonb_array_elements_text(${q(JSON.stringify(v))}))::${types[k]}` : q(v) + "::" + types[k]; };
        const [set, ret] = (await psql(`select proretset||'|'||format_type(prorettype,null) from pg_proc where proname=${q(name)} and pronamespace='public'::regnamespace`)).split("|");
        const call = `public.${id(name)}(${args.map(([k, v]) => id(k) + "=>" + lit(k, v)).join(",")})`;
        sql = ret === "void" ? `select ${call}` : set === "true" ? `select coalesce(jsonb_agg(f),'[]') from ${call} f` : `select coalesce(to_jsonb(${call}),'null')`;
        const out = await as(role, sub, sql);
        return new Response(ret === "void" ? null : out, { status: ret === "void" ? 204 : 200 });
      }
      const p = [...url.searchParams], table = "public." + id(path);
      if (body) {
        const keys = Object.keys(body[0]), conf = url.searchParams.get("on_conflict").split(",");
        await as(role, sub, `insert into ${table}(${keys.map(id)}) select ${keys.map(id)} from jsonb_populate_recordset(null::${table},${q(JSON.stringify(body))}) on conflict(${conf.map(id)}) do update set ${keys.map(k => id(k) + "=excluded." + id(k))}`);
        return new Response(null, { status: 201 });
      }
      const cond = ([k, v]) => { const m = /^(eq|gte|lte|gt|lt|neq|is|in|like)\.(.*)$/s.exec(v); if (!m) throw Error("Filter " + k + "=" + v);
        if (m[1] === "in") return `${id(k)}::text in (${m[2].slice(1, -1).split(",").map(x => q(x.replace(/^"|"$/g, "")))})`;
        if (m[1] === "is") return `${id(k)} is ${/^(null|true|false)$/.exec(m[2])[0]}`;
        return `${id(k)} ${{ eq: "=", neq: "<>", gte: ">=", lte: "<=", gt: ">", lt: "<", like: "like" }[m[1]]} ${q(m[1] === "like" ? m[2].replace(/\*/g, "%") : m[2])}`; };
      const where = p.filter(([k]) => !["select", "order", "limit", "offset"].includes(k)).map(cond);
      const order = (url.searchParams.get("order") || "").split(",").filter(Boolean).map(o => { const [c, d] = o.split("."); return id(c) + (d === "desc" ? " desc" : ""); });
      sql = `select coalesce(jsonb_agg(r),'[]') from (select ${url.searchParams.get("select") === "*" ? "*" : url.searchParams.get("select").split(",").map(id)} from ${table}${where.length ? " where " + where.join(" and ") : ""}${order.length ? " order by " + order : ""} limit ${Number(url.searchParams.get("limit") || 1000)} offset ${Number(url.searchParams.get("offset") || 0)}) r`;
      return new Response(await as(role, sub, sql), { status: 200 });
    } catch (e) { return Response.json({ code: e.code, message: e.message }, { status: e.code === "42501" ? 403 : 400 }); }
  };
}
module.exports = { createRest };
