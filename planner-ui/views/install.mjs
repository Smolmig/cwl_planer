import { h } from "../dom.mjs";
import { surface, segmented } from "../components/ui.mjs";
import { PLATFORMS, detectInstallEnvironment, installGuide, INSTALL_CHECK, INSTALL_TROUBLE, INSTALL_TROUBLE_TEXT } from "../install-guide.mjs";

const readEnv = () => detectInstallEnvironment({ userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints,
  standalone: navigator.standalone, displayStandalone: Boolean(globalThis.matchMedia?.("(display-mode: standalone)").matches) });

export function renderInstall(ctx) {
  const { state } = ctx;
  const g = installGuide(readEnv(), state.install.platform);
  const page = h("div", { class: "pl-page" });
  page.append(h("div", { class: "pl-pagehead" }, h("div", {}, h("span", { class: "pl-eyebrow", text: "Zugang" }), h("h1", { text: "CWL Cloud als App" }),
    h("p", { class: "pl-sub", text: "Ein eigener Startbildschirm-Eintrag für den gemeinsamen Planer mit Clan-Anmeldung, Einsätzen und Statistik." }))));
  page.append(surface({}, segmented(PLATFORMS.map(p => ({ value: p.id, label: p.label })), g.platform, v => ctx.set(s => ({ install: { platform: v } })), { label: "Anleitung für Gerät auswählen", key: "install-platform" }),
    h("h2", { class: "pl-h2", "data-key": "install-title", text: g.title }), h("p", { text: g.text, "data-key": "install-text" }),
    g.steps.length ? h("ol", { class: "pl-steps", "data-key": "install-steps" }, g.steps.map(s => h("li", {}, h("span", { text: s })))) : null,
    h("p", { class: "pl-muted" }, h("strong", { text: "Wichtig: " }), h("span", { text: INSTALL_CHECK, INSTALL_TROUBLE, INSTALL_TROUBLE_TEXT })),
    h("details", { class: "pl-upd-day", "data-key": "install-trouble" }, h("summary", { text: INSTALL_TROUBLE }), h("p", { class: "pl-muted", text: INSTALL_TROUBLE_TEXT }))));
  return page;
}
