"use strict";
// Test-only stand-in for the supabase-js client of cloud-sync.mjs (no network, no real project). The page keeps the whole
// database in window.__FAKE (tables as arrays, a session, rpc log), so tests can compare the old account page and the
// shell against the same data and inspect every write. Only the query features cloud-sync uses are implemented.
const MODULE = String.raw`
const F = () => window.__FAKE;
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
function cond(spec) { // "col.is.null" | "col.gt.value" | "col.eq.value"
  const [col, op, ...rest] = spec.split("."); const val = rest.join(".");
  return row => op === "is" ? (val === "null" ? row[col] == null : row[col] === (val === "true")) : op === "gt" ? row[col] > val : op === "lt" ? row[col] < val : op === "eq" ? String(row[col]) === val : true;
}
class Q {
  constructor(table) { this.t = table; this.f = []; this.mode = "select"; this.ord = null; this.lim = null; this.one = null; this.payload = null; this.ret = false; }
  select() { if (this.mode !== "select") this.ret = true; return this; }
  insert(v) { this.mode = "insert"; this.payload = v; return this; }
  update(v) { this.mode = "update"; this.payload = v; return this; }
  delete() { this.mode = "delete"; return this; }
  eq(c, v) { this.f.push(r => r[c] === v); return this; }
  neq(c, v) { this.f.push(r => r[c] !== v); return this; }
  is(c, v) { this.f.push(r => (v === null ? r[c] == null : r[c] === v)); return this; }
  gte(c, v) { this.f.push(r => r[c] >= v); return this; }
  gt(c, v) { this.f.push(r => r[c] > v); return this; }
  in(c, vs) { this.f.push(r => vs.includes(r[c])); return this; }
  or(s) { const cs = s.split(",").map(cond); this.f.push(r => cs.some(c => c(r))); return this; }
  order(c, o = {}) { this.ord = [c, o.ascending !== false]; return this; }
  limit(n) { this.lim = n; return this; }
  range(a, b) { this.rng = [a, b]; return this; }
  upsert(v, o = {}) { this.mode = "upsert"; this.payload = v; this.conf = String(o.onConflict || "id").split(","); return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }
  then(res, rej) { return Promise.resolve().then(() => (F().delay?.[this.t] ? new Promise(r => setTimeout(r, F().delay[this.t])) : null)).then(() => this.run()).then(res, rej); } // F().delay = {table: ms} makes in-flight states observable
  run() {
    const db = F().db, rows = db[this.t] || (db[this.t] = []); F().log.push({ t: this.t, mode: this.mode, payload: clone(this.payload) });
    if (F().fail?.[this.t]) return { data: null, error: { message: F().fail[this.t] } };
    let hit = rows.filter(r => this.f.every(f => f(r)));
    if (this.mode === "insert") { const add = [].concat(clone(this.payload)).map(r => ({ id: "n" + (rows.length + 1), ...r })); rows.push(...add); hit = add; }
    else if (this.mode === "upsert") { for (const r0 of [].concat(clone(this.payload))) { const old = rows.find(r => this.conf.every(c => r[c] === r0[c])); if (old) Object.assign(old, r0); else rows.push(r0); } hit = []; }
    else if (this.mode === "update") { hit.forEach(r => Object.assign(r, clone(this.payload))); }
    else if (this.mode === "delete") { db[this.t] = rows.filter(r => !hit.includes(r)); }
    if (this.ord) { const [c, asc] = this.ord; hit = hit.slice().sort((a, b) => (asc ? 1 : -1) * cmp(a[c], b[c])); }
    if (this.rng) hit = hit.slice(this.rng[0], this.rng[1] + 1);
    if (this.lim != null) hit = hit.slice(0, this.lim);
    const out = this.mode === "select" || this.ret ? clone(hit) : null;
    if (this.one === "single") return hit.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: "single row expected" } };
    if (this.one === "maybe") return { data: out?.[0] ?? null, error: null };
    return { data: out, error: null };
  }
}
const uid = () => F().session?.user?.id;
const DEFAULT_RPC = {
  cwl_set_my_alias: (a, f) => { f.db.cwl_clan_memberships.filter(m => m.clan_id === a.p_clan && m.user_id === uid()).forEach(m => { m.display_name = a.p_name; }); return null; },
  cwl_create_copyable_invite: (a, f) => { const code = a.p_reusable ? "R".repeat(24) : "S".repeat(12); (f.db.cwl_clan_invites ||= []).push({ id: "i" + (f.db.cwl_clan_invites.length + 1), clan_id: a.p_clan, role: a.p_role, created_by: uid(), reusable: a.p_reusable, link_label: a.p_label, use_count: 0, used_at: null, expires_at: a.p_duration === "never" ? null : "2099-01-01T00:00:00Z", code }); return code; },
  cwl_read_copyable_invite: (a, f) => (f.db.cwl_clan_invites.find(i => i.id === a.p_id) || {}).code,
  cwl_remove_clan_member: (a, f) => { const m = f.db.cwl_clan_memberships.find(x => x.clan_id === a.p_clan && x.user_id === a.p_user); f.db.cwl_clan_memberships = f.db.cwl_clan_memberships.filter(x => x !== m); (f.db.cwl_access_blocks ||= []).push({ clan_id: a.p_clan, user_id: a.p_user, blocked_by: uid(), blocked_role: m?.role, display_name: m?.display_name, blocked_at: "2026-12-20T10:00:00Z", permanent: false }); return null; },
  cwl_ban_clan_member: (a, f) => { const m = f.db.cwl_clan_memberships.find(x => x.clan_id === a.p_clan && x.user_id === a.p_user); f.db.cwl_clan_memberships = f.db.cwl_clan_memberships.filter(x => x !== m); (f.db.cwl_access_blocks ||= []).push({ clan_id: a.p_clan, user_id: a.p_user, blocked_by: uid(), blocked_role: m?.role, display_name: m?.display_name, blocked_at: "2026-12-20T10:00:00Z", permanent: true }); return null; },
  cwl_unblock_clan_member: (a, f) => { f.db.cwl_access_blocks = f.db.cwl_access_blocks.filter(b => !(b.clan_id === a.p_clan && b.user_id === a.p_user)); return null; },
  cwl_update_reusable_invite: (a, f) => { const i = f.db.cwl_clan_invites.find(x => x.id === a.p_id); Object.assign(i, { role: a.p_role, link_label: a.p_label, expires_at: a.p_duration === "never" ? null : "2099-01-01T00:00:00Z" }); return null; },
  cwl_preview_invite: (a, f) => f.db.invitePreview || [{ planner_name: "Gastclan", invited_role: "viewer", valid_until: "2099-01-01T00:00:00Z" }],
  cwl_redeem_reusable_invite: (a, f) => { const m = (f.db.cwl_clan_memberships ||= []).find(x => x.clan_id === "c2" && x.user_id === uid()); if (m) m.display_name = a.p_name; else f.db.cwl_clan_memberships.push({ clan_id: "c2", user_id: uid(), role: "viewer", display_name: a.p_name, joined_at: "2026-12-20T10:00:00Z" }); return "c2"; },
  cwl_redeem_named_invite: (a, f) => { const m = (f.db.cwl_clan_memberships ||= []).find(x => x.clan_id === "c2" && x.user_id === uid()); if (m) m.display_name = a.p_name; else f.db.cwl_clan_memberships.push({ clan_id: "c2", user_id: uid(), role: "viewer", display_name: a.p_name, joined_at: "2026-12-20T10:00:00Z" }); return "c2"; },
  cwl_touch_presence: (a, f) => { (f.db.cwl_clan_presence ||= []).push({ clan_id: a.p_clan, user_id: uid(), seen_at: new Date().toISOString() }); return null; },
};
const listeners = [];
const session = () => (F().session ? { access_token: "fake", user: F().session.user } : null);
export function createClient() {
  const sbx = {
    from: t => new Q(t),
    async rpc(name, args) { const f = F(); f.rpcs.push({ name, args: clone(args) }); const h = f.rpc?.[name] ?? DEFAULT_RPC[name]; if (!h) return { data: null, error: null }; try { return { data: typeof h === "function" ? h(args, f) : h, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    // Edge functions: window.__FAKE.fn[name] = body => data (or { __error: { message } } for a failed call); every call is logged in __FAKE.invokes.
    functions: { invoke: async (name, opts) => { const f = F(); (f.invokes ||= []).push({ name, body: clone(opts?.body) }); const h = f.fn?.[name]; if (!h) return { data: null, error: { message: "offline" } };
      const r = await (typeof h === "function" ? h(opts?.body, f) : h); return r && r.__error ? { data: null, error: r.__error } : { data: clone(r), error: null }; } },
    channel() { const c = { on: () => c, subscribe: cb => { cb?.("SUBSCRIBED"); return c; } }; return c; },
    removeChannel: async () => {},
    auth: {
      async getSession() { return { data: { session: session() }, error: null }; },
      onAuthStateChange(cb) { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      async signOut() { F().session = null; F().signedOut = (F().signedOut || 0) + 1; return { error: null }; },
      async signInWithPassword({ email, password }) { const u = F().users?.find(x => x.email === email && x.password === password); if (!u) return { data: {}, error: { message: "Invalid login credentials" } }; F().session = { user: { id: u.id, email: u.email } }; return { data: { session: session() }, error: null }; },
      async signUp({ email }) { F().signups = (F().signups || []).concat(email); return { data: { session: null }, error: null }; },
      async resetPasswordForEmail(email) { F().resets = (F().resets || []).concat(email); return { error: null }; },
      async updateUser(patch) { (window.__FAKE.passwordUpdates ||= []).push(Object.keys(patch || {})); return { error: null }; },
    },
  };
  return sbx;
}
`;
/** Serves the fake in place of the CDN module and seeds window.__FAKE before any page script runs. */
async function install(page, fake) {
  await page.route(/^https:\/\/esm\.sh\/@supabase\/supabase-js/, r => r.fulfill({ status: 200, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: MODULE }));
  await page.addInitScript(seed => { window.__FAKE = Object.assign({ db: {}, log: [], rpcs: [], rpc: {}, session: null, users: [] }, JSON.parse(seed)); }, JSON.stringify(fake));
}
module.exports = { install, MODULE };
