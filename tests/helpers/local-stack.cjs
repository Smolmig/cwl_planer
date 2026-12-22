"use strict";
// Test-only: the browser client of fake-supabase.cjs, but every table query and RPC runs against a throwaway local
// Postgres with the real migrations, RLS and functions (scripts/staging/localdb/bootstrap.sh). Auth stays simulated,
// edge functions stay offline. Never point this at a hosted project: the connection is a local unix socket only.
const { execFile } = require("node:child_process");
const fake = require("./fake-supabase.cjs");

const q = v => "'" + String(v).replace(/'/g, "''") + "'";
const ident = v => { if (!/^[a-z_][a-z0-9_]*$/i.test(v)) throw new Error("identifier " + v); return '"' + v + '"'; };

function createStack({ port, database = "cwl_local" }) {
  if (!/^cwl_local/.test(database)) throw new Error("local test database only");
  const psql = (sql) => new Promise((resolve, reject) => {
    const child = execFile("psql", ["-h", "/tmp", "-p", String(port), "-U", "postgres", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", database],
      { maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (!err) return resolve(stdout.trim());
        const m = /ERROR:\s+([0-9A-Z]{5}):\s+([^\n]*)/.exec(stderr);
        reject(Object.assign(new Error(m ? m[2] : stderr.trim()), { code: m ? m[1] : null }));
      });
    child.stdin.end(sql);
  });
  // Like the hosted API: authenticated requests are cancelled after 8 s unless the called function sets its own limit.
  const asUser = (uid, sql, timeout = "8s") => psql(`begin;\nset local statement_timeout=${q(timeout)};\nset local request.jwt.claim.sub=${q(uid || "")};\nset local request.jwt.claim.role=${q(uid ? "authenticated" : "anon")};\nset local request.jwt.claims=${q(JSON.stringify(uid ? { sub: uid, role: "authenticated" } : { role: "anon" }))};\nset local role ${uid ? "authenticated" : "anon"};\n${sql};\ncommit;\n`);

  let typesCache = null;
  async function columnTypes(table) {
    typesCache ||= JSON.parse(await psql("select coalesce(jsonb_object_agg(t,c),'{}') from (select c.relname t, jsonb_object_agg(a.attname, format_type(a.atttypid,null)) c from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped where n.nspname='public' and c.relkind in ('r','v','m','p') group by c.relname) x"));
    if (!typesCache[table]) throw Object.assign(new Error(`relation "public.${table}" does not exist`), { code: "42P01" });
    return typesCache[table];
  }
  const literal = (value, type) => {
    if (value === null || value === undefined) return "null";
    if (type?.endsWith("[]")) return value.length ? `array[${value.map(v => literal(v, type.slice(0, -2))).join(",")}]::${type}` : `'{}'::${type}`;
    if (type === "json" || type === "jsonb") return q(JSON.stringify(value)) + "::" + type;
    return q(typeof value === "object" ? JSON.stringify(value) : value) + (type ? "::" + type : "");
  };

  async function table(uid, spec) {
    const types = await columnTypes(spec.t), name = "public." + ident(spec.t);
    const col = c => { if (!types[c]) throw Object.assign(new Error(`column ${spec.t}.${c} does not exist`), { code: "42703" }); return ident(c); };
    const ops = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
    const cond = ([op, c, v]) => {
      if (op === "or") return "(" + c.split(",").map(part => { const [cc, o, ...rest] = part.split("."); return cond([o === "is" ? "is" : o, cc, o === "is" && rest.join(".") === "null" ? null : rest.join(".")]); }).join(" or ") + ")";
      if (op === "is") return `${col(c)} is ${v === null ? "null" : v ? "true" : "false"}`;
      if (op === "in") return v.length ? `${col(c)} in (${v.map(x => literal(x, types[c])).join(",")})` : "false";
      if (!ops[op]) throw new Error("filter " + op);
      return `${col(c)} ${ops[op]} ${literal(v, types[c])}`;
    };
    const where = spec.f.length ? " where " + spec.f.map(cond).join(" and ") : "";
    // PostgREST select syntax used by the app: "col", "alias:col", "alias:col->key", "alias:col->>key".
    const sel = part => {
      const m = /^(?:([a-z_0-9]+):)?([a-z_0-9]+)((?:->>?[a-z_0-9]+)*)$/i.exec(part.trim());
      if (!m) throw Object.assign(new Error(`select ${part}`), { code: "PGRST100" });
      let expr = col(m[2]), last = m[2];
      for (const [, op, key] of m[3].matchAll(/(->>?)([a-z_0-9]+)/gi)) { expr += op + q(key); last = key; }
      return m[1] || m[3] ? `${expr} as ${ident(m[1] || last)}` : expr;
    };
    const cols = !spec.columns || spec.columns.trim() === "*" ? "*" : spec.columns.split(",").map(sel).join(",");
    let out;
    if (spec.mode === "select") {
      const order = spec.ord.length ? " order by " + spec.ord.map(([c, asc]) => col(c) + (asc ? " asc" : " desc")).join(",") : "";
      const limit = (spec.rng ? ` limit ${spec.rng[1] - spec.rng[0] + 1} offset ${spec.rng[0]}` : "") || (spec.lim != null ? " limit " + Number(spec.lim) : "");
      out = await asUser(uid, `select coalesce(jsonb_agg(r),'[]') from (select ${cols} from ${name}${where}${order}${limit}) r`);
    } else {
      let stmt;
      const rows = [].concat(spec.payload || []);
      const keys = [...new Set(rows.flatMap(r => Object.keys(r).filter(k => r[k] !== undefined)))];
      const list = keys.map(col).join(",");
      if (spec.mode === "insert" || spec.mode === "upsert") {
        stmt = `insert into ${name}(${list}) select ${list} from jsonb_populate_recordset(null::${name}, ${q(JSON.stringify(rows))}::jsonb)`;
        if (spec.mode === "upsert") stmt += ` on conflict (${spec.conf.map(col).join(",")}) do update set ${keys.map(k => col(k) + "=excluded." + col(k)).join(",")}`;
      } else if (spec.mode === "update") stmt = `update ${name} set (${list}) = (select ${list} from jsonb_populate_record(null::${name}, ${q(JSON.stringify(rows[0]))}::jsonb))${where}`;
      else if (spec.mode === "delete") stmt = `delete from ${name}${where}`;
      else throw new Error("mode " + spec.mode);
      if (spec.ret) out = await asUser(uid, `with r as (${stmt} returning *) select coalesce(jsonb_agg(x),'[]') from (select ${cols} from r) x`);
      else { await asUser(uid, stmt); out = "null"; }
    }
    const data = JSON.parse(out);
    if (spec.one === "single") return data?.length === 1 ? { data: data[0], error: null } : { data: null, error: { code: "PGRST116", message: "single row expected" } };
    if (spec.one === "maybe") return data?.length > 1 ? { data: null, error: { code: "PGRST116", message: "multiple rows" } } : { data: data?.[0] ?? null, error: null };
    return { data, error: null };
  }

  async function rpc(uid, name, args = {}) {
    const list = JSON.parse(await psql(`select coalesce(jsonb_agg(x),'[]') from (select p.proargnames names, (select array_agg(format_type(t,null) order by i) from unnest(p.proargtypes) with ordinality u(t,i)) types, p.proretset retset, format_type(p.prorettype,null) ret, p.pronargdefaults defaults, (select split_part(c,'=',2) from unnest(p.proconfig) c where c like 'statement_timeout=%') timeout from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=${q(name)}) x`));
    const given = Object.keys(args || {}).filter(k => args[k] !== undefined);
    const fn = list.find(f => given.every(k => f.names?.slice(0, f.types?.length || 0).includes(k)) && given.length >= (f.types?.length || 0) - f.defaults);
    if (!fn) return { data: null, error: { code: "PGRST202", message: `Could not find the function public.${name}` } };
    const call = `public.${ident(name)}(${given.map(k => `${ident(k)} => ${literal(args[k], fn.types[fn.names.indexOf(k)])}`).join(",")})`;
    let out;
    if (fn.ret === "void") { await asUser(uid, `select ${call}`, fn.timeout || undefined); out = "null"; }
    else if (fn.retset) out = await asUser(uid, `select coalesce(jsonb_agg(f),'[]') from ${call} f`, fn.timeout || undefined);
    else if (fn.ret === "record") out = await asUser(uid, `select to_jsonb(f) from ${call} f`, fn.timeout || undefined);
    else out = await asUser(uid, `select coalesce(to_jsonb(${call}),'null')`, fn.timeout || undefined);
    return { data: JSON.parse(out || "null"), error: null };
  }

  async function handle(request) {
    const t0=Date.now();
    try {
      const r0 = request.rpc ? await rpc(request.uid, request.rpc, request.args) : await table(request.uid, request.spec);
      const ms=Date.now()-t0; if(process.env.CWL_STACK_TIMES&&ms>800)console.error("SLOW",ms,"ms",request.rpc||request.spec.t,request.args?.p_revision===null?"preview":request.args?.p_revision?"commit":"");
      return r0;
    } catch (e) { return { data: null, error: { code: e.code || null, message: e.message } }; }
  }

  return { psql, asUser, handle };
}

const CLIENT = String.raw`
class PgQ {
  constructor(t) { this.s = { t, f: [], mode: "select", ord: [], lim: null, rng: null, one: null, payload: null, ret: false, columns: null, conf: ["id"] }; }
  select(c) { if (this.s.mode !== "select") this.s.ret = true; this.s.columns = c || null; return this; }
  insert(v) { this.s.mode = "insert"; this.s.payload = v; return this; }
  update(v) { this.s.mode = "update"; this.s.payload = v; return this; }
  delete() { this.s.mode = "delete"; return this; }
  upsert(v, o = {}) { this.s.mode = "upsert"; this.s.payload = v; this.s.conf = String(o.onConflict || "id").split(","); return this; }
  eq(c, v) { this.s.f.push(["eq", c, v]); return this; }
  neq(c, v) { this.s.f.push(["neq", c, v]); return this; }
  is(c, v) { this.s.f.push(["is", c, v]); return this; }
  gt(c, v) { this.s.f.push(["gt", c, v]); return this; }
  gte(c, v) { this.s.f.push(["gte", c, v]); return this; }
  lt(c, v) { this.s.f.push(["lt", c, v]); return this; }
  lte(c, v) { this.s.f.push(["lte", c, v]); return this; }
  in(c, v) { this.s.f.push(["in", c, v]); return this; }
  or(s) { this.s.f.push(["or", s]); return this; }
  order(c, o = {}) { this.s.ord.push([c, o.ascending !== false]); return this; }
  limit(n) { this.s.lim = n; return this; }
  range(a, b) { this.s.rng = [a, b]; return this; }
  single() { this.s.one = "single"; return this; }
  maybeSingle() { this.s.one = "maybe"; return this; }
  then(res, rej) { const spec = this.s; return window.__pg({ uid: uid(), spec: JSON.parse(JSON.stringify(spec)) }).then(r => { F().log.push({ t: spec.t, mode: spec.mode, payload: spec.payload, error: r.error }); return r; }).then(res, rej); }
}
`;

/** Like fake.install, but data comes from the local database. `seed` = { session, users } only; `calls` collects every request. */
async function install(page, stack, seed, calls = []) {
  const module = fake.MODULE
    .replace("from: t => new Q(t),", "from: t => new PgQ(t),")
    .replace("auth: {", "auth: {\n      async getUser() { const s = session(); return s ? { data: { user: s.user }, error: null } : { data: { user: null }, error: { message: \"no session\" } }; },")
    .replace(/async rpc\(name, args\) \{ const f = F\(\);.*\n/, 'async rpc(name, args) { const r = await window.__pg({ uid: uid(), rpc: name, args: clone(args) || {} }); F().rpcs.push({ name, args: clone(args), error: r.error }); return r; },\n')
    + CLIENT;
  if (!module.includes("new PgQ") || !module.includes("window.__pg({ uid: uid(), rpc")) throw new Error("fake client changed");
  await page.exposeFunction("__pg", async request => { const r = await stack.handle(request); calls.push({ ...request, error: r.error }); return r; });
  await fake.install(page, seed);
  await page.route(/^https:\/\/esm\.sh\/@supabase\/supabase-js/, r => r.fulfill({ status: 200, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: module }));
}

module.exports = { createStack, install };
