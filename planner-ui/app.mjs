// Composition root: state, actions (the only place that mutates), lazy route loading, UI-state preservation.
import { h, icon } from "./dom.mjs";
import { createStore } from "./store.mjs";
import { createThemeController } from "./theme.mjs";
import { createShell, renderMehr } from "./shell.mjs";
import { parseHash, buildNavigation, NAV_MODES, resolveVariant } from "./nav-config.mjs";
import { openDialog, button, enableSpotlight, iconButton } from "./components/ui.mjs";
import { topicsForContext, topicById } from "./help-content.mjs";
import { createFixtureRosterSource, RosterError } from "./roster-source.mjs";
import { manualRefreshPolicy } from "./data-status.mjs";
import { makeMembers, makeWarHistory, makeSyncSources, DEMO_CLANS } from "./fixtures.mjs";
import { ROLES } from "./permissions.mjs";

const VIEW_LOADERS = {
  plan: () => import("./views/plan.mjs").then(m => m.renderPlan),
  kader: () => import("./views/kader.mjs").then(m => m.renderKader),
  einsaetze: () => import("./views/einsaetze.mjs").then(m => m.renderEinsaetze),
  statistik: () => import("./views/statistik.mjs").then(m => m.renderStatistik),
  "clan-tools": () => import("./views/clan-tools.mjs").then(m => m.renderClanTools),
  "clan-konto": () => import("./views/clan-konto.mjs").then(m => m.renderClanKonto),
  einstellungen: () => import("./views/einstellungen.mjs").then(m => m.renderEinstellungen),
  hilfe: () => import("./views/hilfe.mjs").then(m => m.renderHilfe),
  mehr: () => Promise.resolve(renderMehr),
};

export function initialState(opts = {}) {
  const connected = opts.clan !== "none";
  const now = opts.now ?? Date.now();
  return {
    navMode: NAV_MODES.includes(opts.variant) ? opts.variant : "auto", variant: "A", role: ROLES.includes(opts.role) ? opts.role : "owner",
    route: "plan", sub: null, selectedDay: 3, themeMode: "dark",
    clan: connected ? { tag: "#2PQ", name: "Demo Fighters" } : null, clans: DEMO_CLANS.map(c => ({ ...c })),
    members: connected ? makeMembers(32) : [],
    cwl: { sizeConfirmed: opts.size !== "unconfirmed", size: 15 },
    playedDays: connected ? [1, 2] : [], lockedLineups: {},
    kader: { query: "", filter: "all" }, einsaetze: { query: "" },
    stats: { dataState: opts.stats || "ready", tab: "ueberblick", sort: "hitRate", duelA: null, duelB: null, data: makeWarHistory(makeMembers(32)) },
    sync: makeSyncSources(now), lastRefresh: { db: null, api: null }, newerAvailable: false,
    onboarding: { tag: "", status: "idle", error: null }, legacy: { result: null, fileName: null },
    help: { query: "", topic: null }, goldpassTab: "cwl",
  };
}

export async function mountPlanner(root, opts = {}) {
  const store = createStore(initialState(opts), s => ({ variant: resolveVariant(s.navMode, s.role) }));
  const theme = createThemeController();
  if (opts.theme) theme.set(opts.theme);
  store.set({ themeMode: theme.mode });
  const roster = opts.rosterSource || createFixtureRosterSource({ delayMs: opts.rosterDelayMs ?? 350 });
  const clock = { offset: 0 };
  const now = () => (opts.now ?? Date.now()) + clock.offset;
  const toastHost = h("div", { class: "pl-toast", role: "status", "aria-live": "polite" });
  document.body.append(toastHost);
  let toastTimer = null;

  const ctx = {
    get state() { return store.get(); },
    theme, now,
    set: patch => store.set(patch),
    navigate(route, sub = null) { location.hash = "#/" + [route, sub].filter(Boolean).join("/"); },
    toast(text) { toastHost.textContent = text; toastHost.style.display = "block"; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastHost.style.display = "none"; }, 3200); },
    async copyText(text) { try { await navigator.clipboard.writeText(text); ctx.toast("Gesamtplan kopiert"); } catch { ctx.toast("Kopieren nicht erlaubt. Markiere den Text bitte manuell."); } },
    helpButton: route => iconButton("help", "Hilfe zu dieser Ansicht", { key: "ctx-help", onClick: () => ctx.openHelpContext(route) }),
    refreshButton(mode) {
      const s = store.get();
      const pol = manualRefreshPolicy({ mode, role: s.role, lastRefreshAt: s.lastRefresh[mode], newerKnownAvailable: s.newerAvailable, now: now() });
      return pol.allowed ? button("Aktualisieren", { iconName: "refresh", key: "refresh-inline", onClick: () => ctx.refresh(mode) }) : null;
    },
    refresh(mode) {
      const s = store.get();
      const pol = manualRefreshPolicy({ mode, role: s.role, lastRefreshAt: s.lastRefresh[mode], newerKnownAvailable: s.newerAvailable, now: now() });
      if (!pol.allowed) { ctx.toast(pol.reason); return; }
      store.set({ sync: s.sync.map(x => mode === "api" || x.id !== "roster" ? { ...x, lastSuccessAt: now() } : x), lastRefresh: { ...s.lastRefresh, [mode]: now() }, newerAvailable: false });
      ctx.toast(mode === "api" ? "Abruf bei Clash angestoßen (Prototyp)" : "Aus Datenbank neu geladen");
    },
    openAuth() {
      const body = h("div", { class: "pl-stack" }, h("p", { text: "Mit Konto speicherst du Pläne, planst gemeinsam und nutzt private Statistik." }),
        h("ol", { class: "pl-steps" }, ...["Anmelden oder registrieren.", "Deinen Clan verbinden. Eine bewusste Übernahme deines Gast-Plans ist optional.", "Bestehende Cloud-Clans werden nie überschrieben."].map(t => h("li", {}, h("span", { text: t })))),
        h("div", { class: "pl-actions" }, h("a", { class: "pl-btn primary", href: "./cloud-app.html", "data-key": "auth-go" }, icon("user"), h("span", { text: "Zur Anmeldung" })), button("Später", { variant: "quiet", onClick: () => dlg.close(), key: "auth-later" })));
      const dlg = openDialog({ title: "Anmelden oder registrieren", body });
    },
    async openHelpContext(route) {
      const { contextHelpBody } = await import("./views/hilfe.mjs");
      const dlg = openDialog({ title: "Hilfe zu dieser Ansicht", body: contextHelpBody(topicsForContext(route), () => { dlg.close(); ctx.navigate("hilfe"); }) });
    },
    openHelpTopic(id) { store.set(s => ({ help: { ...s.help, topic: id, query: "" } })); ctx.navigate("hilfe"); },
    async openReport() {
      const { reportBody } = await import("./views/hilfe.mjs");
      const s = store.get();
      const dlg = openDialog({ title: "Problem melden", body: reportBody({ route: s.route, variant: s.variant, onSend: p => { ctx.lastReport = p; }, onCancel: () => dlg.close() }) });
    },
    setOnboardingTag: tag => store.set(s => ({ onboarding: { ...s.onboarding, tag, error: s.onboarding.status === "error" ? s.onboarding.error : null } }), "silent"),
    async loadClan() {
      const tag = store.get().onboarding.tag;
      store.set(s => ({ onboarding: { ...s.onboarding, status: "loading", error: null } }));
      try {
        const r = await roster.load(tag);
        store.set({ clan: r.clan, members: r.members, cwl: { sizeConfirmed: true, size: 15 }, playedDays: [], lockedLineups: {}, onboarding: { tag: r.clan.tag, status: "idle", error: null }, selectedDay: 1 });
      } catch (e) {
        store.set(s => ({ onboarding: { ...s.onboarding, status: "error", error: { code: e.code || "network", message: e.message } } }));
      }
    },
    resetGuestClan() { store.set({ clan: null, members: [], playedDays: [], lockedLineups: {}, onboarding: { tag: "", status: "idle", error: null } }); ctx.navigate("plan"); },
    adoptLegacy(draft) { store.set({ clan: { tag: "—", name: draft.clanName }, members: draft.members, cwl: { sizeConfirmed: false, size: 15 }, playedDays: [], lockedLineups: {} }); ctx.toast("Entwurf geöffnet. Er wird nicht gespeichert."); ctx.navigate("plan"); },
    switchClan(tag) {
      const c = store.get().clans.find(x => x.tag === tag); if (!c) return;
      store.set({ clan: { tag: c.tag, name: c.name }, members: makeMembers(Math.min(c.members, 40)), playedDays: tag === "#2PQ" ? [1, 2] : [], lockedLineups: {}, selectedDay: 1 });
      ctx.toast("Clan gewechselt: " + c.name);
    },
    updateMember(id, patch) { store.set(s => ({ members: s.members.map(m => m.id === id ? { ...m, ...patch } : m) })); },
    lockDay(day, lineup) { store.set(s => ({ playedDays: [...new Set([...s.playedDays, day])].sort(), lockedLineups: { ...s.lockedLineups, [day]: lineup }, selectedDay: Math.min(day + 1, 7) })); },
    unlockDay(day) { store.set(s => { const l = { ...s.lockedLineups }; delete l[day]; return { playedDays: s.playedDays.filter(d => d !== day && d < day), lockedLineups: l }; }); },
  };

  const shell = createShell(root, ctx);
  let lastRoute = null, renderToken = 0;

  async function renderRoute() {
    const token = ++renderToken;
    const s = store.get();
    const fn = await VIEW_LOADERS[s.route]();
    if (token !== renderToken) return;
    const snap = captureUi(shell.main);
    const page = fn(ctx);
    const sameRoute = lastRoute === s.route + "/" + s.sub;
    if (sameRoute) page.classList.add("pl-noanim");
    shell.main.replaceChildren(page);
    restoreUi(shell.main, snap, !sameRoute);
    lastRoute = s.route + "/" + s.sub;
  }
  const rerender = () => { shell.renderChrome(); return renderRoute(); };
  store.subscribe(() => { rerender(); });

  const applyHash = () => { const { route, sub } = parseHash(location.hash); store.set({ route, sub }); };
  window.addEventListener("hashchange", () => { applyHash(); document.getElementById("pl-main")?.focus({ preventScroll: true }); window.scrollTo(0, 0); });
  if (opts.route) location.hash = "#/" + opts.route;
  const { route, sub } = parseHash(location.hash);
  store.set({ route, sub });
  enableSpotlight(document.body);
  if (opts.dev) mountDevBar(ctx, store);
  const api = { store, ctx, theme, whenIdle: () => renderRoute(), simulateAutoRefresh() { store.set(s => ({ sync: s.sync.map(x => ({ ...x, lastSuccessAt: now() })), members: s.members.map(m => ({ ...m })) })); }, setNewerAvailable(v = true) { store.set({ newerAvailable: v }); } };
  window.__planner = api;
  return api;
}

/* ---- UI state preservation across re-renders (focus, caret, scroll of inner containers) ---- */
function captureUi(main) {
  const a = document.activeElement;
  const key = a && main.contains(a) ? a.getAttribute("data-key") : null;
  return { key, start: key && "selectionStart" in a ? a.selectionStart : null, end: key && "selectionEnd" in a ? a.selectionEnd : null, scrollY: window.scrollY, listScroll: [...main.querySelectorAll(".pl-seg")].map(e => e.scrollLeft) };
}
function restoreUi(main, snap, routeChanged) {
  if (routeChanged) { return; }
  window.scrollTo(0, snap.scrollY);
  main.querySelectorAll(".pl-seg").forEach((e, i) => { if (snap.listScroll[i]) e.scrollLeft = snap.listScroll[i]; });
  if (snap.key) {
    const el = [...main.querySelectorAll("[data-key]")].find(e => e.getAttribute("data-key") === snap.key);
    if (el && !el.disabled) { el.focus({ preventScroll: true }); if (snap.start !== null && el.setSelectionRange) try { el.setSelectionRange(snap.start, snap.end); } catch { /* not a text field */ } }
  }
}

/* ---- Dev bar (preview only): switch variant, role, theme, states. Never part of the product UI. ---- */
function mountDevBar(ctx, store) {
  const bar = h("div", { class: "pl-devbar", "aria-label": "Prototyp-Steuerung" });
  const chipBtn = (label, fn) => h("button", { class: "pl-chip", type: "button", onClick: fn, "data-dev": label }, label);
  const q = (k, v) => { const u = new URL(location.href); u.searchParams.set(k, v); location.href = u.toString(); };
  bar.append(chipBtn("Nav auto", () => store.set({ navMode: "auto" })), chipBtn("Nav A", () => store.set({ navMode: "A" })), chipBtn("Nav B", () => store.set({ navMode: "B" })),
    ...["owner", "editor", "viewer", "guest"].map(r => chipBtn(r, () => { store.set({ role: r }); })),
    chipBtn("Größe offen", () => store.set(s => ({ cwl: { ...s.cwl, sizeConfirmed: !s.cwl.sizeConfirmed } }))),
    chipBtn("Neuer Stand", () => store.set({ newerAvailable: true })),
    chipBtn("Stats lädt", () => store.set(s => ({ stats: { ...s.stats, dataState: "loading" } }))), chipBtn("Stats Fehler", () => store.set(s => ({ stats: { ...s.stats, dataState: "error" } }))), chipBtn("Stats leer", () => store.set(s => ({ stats: { ...s.stats, dataState: "empty" } }))), chipBtn("Stats ok", () => store.set(s => ({ stats: { ...s.stats, dataState: "ready" } }))),
    chipBtn("Kein Clan", () => ctx.resetGuestClan()));
  document.body.append(bar);
}
