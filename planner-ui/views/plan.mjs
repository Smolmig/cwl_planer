import { h, icon, fmtNum } from "../dom.mjs";
import { surface, row, list, chip, button, segmented, banner, emptyState, errorState, lockedPanel } from "../components/ui.mjs";
import { computePlan, participants, planToText } from "../plan-adapter.mjs";
import { can } from "../permissions.mjs";
import { renderOnboarding } from "./onboarding.mjs";

export const planModel = state => {
  const slots = state.cwl.sizeConfirmed ? state.cwl.size : null;
  return computePlan({ members: participants(state.members), lockedLineups: state.lockedLineups, slots });
};

export function renderPlan(ctx) {
  const { state } = ctx;
  if (!state.clan) return renderOnboarding(ctx);
  const plan = planModel(state);
  const part = participants(state.members);
  const page = h("div", { class: "pl-page" });
  page.append(h("div", { class: "pl-pagehead" },
    h("div", {}, h("span", { class: "pl-eyebrow", text: "Planung" }), h("h1", { text: "CWL-Plan" }),
      h("p", { class: "pl-sub", text: `${state.clan.name} · ${state.playedDays.length}/7 gespielt` })),
    h("div", { class: "pl-actions" }, ctx.helpButton("plan"))));
  if (state.role === "guest") page.append(banner({ title: "Gastmodus · temporäre Planung", iconName: "info", tone: "info",
    text: "Dein Plan wird nirgends gespeichert, auch nicht in der Cloud. Beim Neuladen oder Wechseln des Clans geht er verloren. Zum Speichern und gemeinsamen Planen anmelden.",
    actions: [button("Anmelden oder registrieren", { variant: "primary", onClick: ctx.openAuth, key: "guest-auth" })] }));

  if (plan.status === "provisional") {
    page.append(surface({ title: "Vorläufige Teilnehmerplanung" },
      h("p", { class: "pl-muted", text: "Die offizielle CWL-Größe steht noch nicht fest. Lege schon jetzt fest, wer dabei sein soll. Die Aufstellung pro Tag erscheint, sobald Clash die Größe bestätigt." }),
      h("div", { class: "pl-kpis" },
        kpi(part.length, "Teilnehmer vorgemerkt"), kpi(state.members.filter(m => m.fixed && m.participating).length, "Fixspieler"), kpi(state.members.length - part.length, "Nicht dabei")),
      h("div", { class: "pl-actions", style: "margin-top:10px" }, button(can(state.role, "kaderEdit") ? "Kader bearbeiten" : "Kader ansehen", { onClick: () => ctx.navigate("kader"), variant: "primary", key: "to-kader" }))));
    page.append(lockedPanel({ title: "Tagesaufstellung", reason: "Wird freigeschaltet, sobald die offizielle Größe bestätigt ist." }));
    return page;
  }
  if (plan.status === "error") { page.append(errorState({ title: "Plan nicht berechenbar", message: plan.message })); return page; }
  if (!plan.days.length) { page.append(emptyState({ title: "Noch keine Teilnehmer", message: "Wähle im Kader mindestens einen Teilnehmer aus.", action: button("Zum Kader", { onClick: () => ctx.navigate("kader") }) })); return page; }

  const day = Math.min(Math.max(state.selectedDay, 1), 7);
  const d = plan.days.find(x => x.day === day);
  const byId = new Map(state.members.map(m => [m.id, m]));
  const editable = can(state.role, "planEdit"); // guests never get a "played" state: that is a cloud-clan record
  const lastPlayed = state.playedDays.length ? Math.max(...state.playedDays) : 0;

  const daybar = h("div", { class: "pl-daybar", role: "group", "aria-label": "Kriegstag wählen" });
  for (let i = 1; i <= 7; i++) daybar.append(h("button", { class: "pl-day", type: "button", "aria-pressed": String(i === day), "data-key": "day:" + i, onClick: () => ctx.set({ selectedDay: i }), "aria-label": `Tag ${i}${state.playedDays.includes(i) ? ", gespielt" : ""}` },
    h("span", { text: "Tag" }), h("b", { text: String(i) }), state.playedDays.includes(i) ? icon("check", "pl-lockmark") : h("span", { text: "·" })));

  const lineup = h("ul", { class: "pl-lineup" }, d.lineup.map(id => { const m = byId.get(id); return h("li", {}, h("span", { class: "pl-row-title", text: m?.name ?? id }), m?.fixed ? h("span", { class: "pl-fixmark", text: "FIX", title: "Fix gesetzt" }) : null, h("span", { class: "pl-th", text: "RH" + (m?.townHall ?? "?") })); }));
  const names = ids => ids.length ? ids.map(id => byId.get(id)?.name ?? id).join(", ") : "Keine Wechsel";
  const played = state.playedDays.includes(day);
  const dayCard = surface({ title: `Tag ${day}`, actions: chip(played ? "Gespielt" : day === state.playedDays.length + 1 ? "Nächster" : "Geplant", played ? "good" : "gold") },
    h("p", { class: "pl-muted", style: "margin-bottom:8px", text: `${d.lineup.length}/${state.cwl.size} Spieler${played ? " · tatsächlich gespielt" : " · automatisch berechnet"}` }),
    d.warnings?.length ? banner({ title: "Hinweis", text: d.warnings.join(" "), tone: "info", iconName: "alert" }) : null,
    lineup,
    day > 1 ? h("div", { class: "pl-swap", style: "margin-top:14px" },
      h("div", { class: "in" }, h("h3", { text: "Rein" }), h("p", { class: "pl-muted", text: names(d.rein) })),
      h("div", { class: "out" }, h("h3", { text: "Raus" }), h("p", { class: "pl-muted", text: names(d.raus) }))) : null,
    h("div", { class: "pl-actions", style: "margin-top:14px" },
      editable ? (played ? (day === lastPlayed ? button("Tag entsperren", { onClick: () => ctx.unlockDay(day), key: "unlock" }) : h("p", { class: "pl-hint", text: "Gespielte Tage sind gespeichert. Nur der zuletzt gespielte Tag lässt sich wieder entsperren." }))
                       : day === lastPlayed + 1 ? button("Als gespielt speichern", { variant: "primary", onClick: () => ctx.lockDay(day, d.lineup), key: "lock", iconName: "check" }) : h("p", { class: "pl-hint", text: "Spiele zuerst die davor liegenden Tage ab." }))
               : lockedPanel({ title: state.role === "guest" ? "Nicht gespeichert" : "Nur lesen", reason: state.role === "guest" ? "Gespielte Tage speichert nur ein Cloud-Clan mit Konto." : "Aufstellungen speichern Vize und Eigentümer." }),
      button("Gesamtplan kopieren", { onClick: () => ctx.copyText(planToText(plan, state.members, state.clan.name)), iconName: "share", key: "copy" })));

  const side = surface({ title: "Überblick" },
    h("div", { class: "pl-kpis" }, kpi(part.length, "Teilnehmer"), kpi(state.members.filter(m => m.fixed && m.participating).length, "Fixspieler"), kpi(state.cwl.size, "pro Krieg"), kpi(rotation(part.length, state.cwl.size), "Rotation")),
    h("p", { class: "pl-hint", style: "margin-top:6px", text: "Größe laut Clash-Saisondaten bestätigt (Vorschau: Fixture). Sie lässt sich nicht manuell ändern." }));

  page.append(h("div", { class: "pl-split" }, h("div", { class: "pl-stack" }, surface({}, daybar), dayCard), h("div", { class: "pl-stack" }, side, state.role !== "guest" ? null : lockedPanel({ title: "Intelligenter Planer", reason: "Mit Konto und verbundenem Clan verfügbar." }))));
  return page;
}

const kpi = (v, label) => h("div", { class: "pl-kpi" }, h("b", { text: typeof v === "number" ? fmtNum(v) : v }), h("span", { text: label }));
function rotation(n, size) { if (!n || !size) return "–"; const per = (7 * size) / n; return `${Math.floor(per)}–${Math.ceil(per)}×`; }
