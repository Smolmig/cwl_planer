#!/usr/bin/env node
"use strict";
// Extracts the help text of the existing app (#view-help in cloud-app.html) into planner-ui/help-legacy.mjs, so the shell shows the SAME
// content natively (no embedded old page). The text stays word for word; tests compare it with the old page (drift = red).
// Only exception: references to the old tab name "Mitglieder" read "Kader", the name of that tab in the shell, and the place of the planning mode and the standing (renameTabRefs).
// Usage: node scripts/shell/extract-help.cjs [--check]   (needs jsdom, as the other test tools)
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..", "..");
const out = path.join(root, "planner-ui", "help-legacy.mjs");

// Navigation references only; "Mitglieder" as the people of a clan stays.
const renameTabRefs = s => s.replace(/„Mitglieder“/g, "„Kader“").replace(/Mitglieder(?=\s*→|-Tab\b)/g, "Kader").replace(/(Kaderempfehlungen unter )Mitglieder\b/g, "$1Kader")
  // the planning mode is an area of the Kader page in the shell, not a second tab of the plan page
  .replace("Unter Plan → Planungsmodus", "Unter Kader → Planungsmodus").replace("führt „Kriegstage“ direkt zu den aktuellen Aufgaben; unter „Planungsmodus“", "führt „Plan“ direkt zu den aktuellen Aufgaben; im „Kader“ unter „Planungsmodus“").replace("Der Gruppenstand bleibt bei den Kriegstagen.", "Den Gruppenstand öffnest du im Plan ganz oben.");

function extract() {
  const { JSDOM } = require("jsdom");
  const doc = new JSDOM(fs.readFileSync(path.join(root, "cloud-app.html"), "utf8")).window.document;
  const page = doc.querySelector("#view-help .help-page");
  const sp = s => renameTabRefs(s.replace(/\s+/g, " "));
  // inline content: plain text and bold runs ({b})
  const segs = el => { const r = []; (function walk(n) { for (const c of n.childNodes) { if (c.nodeType === 3) r.push(sp(c.textContent)); else if (/^(B|STRONG)$/.test(c.tagName)) r.push({ b: sp(c.textContent) }); else walk(c); } })(el);
    const m = []; for (const x of r) { if (typeof x === "string" && typeof m[m.length - 1] === "string") m[m.length - 1] += x; else m.push(x); }
    if (typeof m[0] === "string") m[0] = m[0].replace(/^\s+/, ""); if (typeof m[m.length - 1] === "string") m[m.length - 1] = m[m.length - 1].replace(/\s+$/, ""); return m.filter(x => x !== ""); };
  const topics = []; let section = "Überblick", cloud = false;
  const add = (title, blocks, extra = {}) => topics.push({ id: "h" + String(topics.length + 1).padStart(2, "0"), section, title, ...(cloud ? { cloud: true } : {}), ...extra, blocks });
  const para = el => ({ p: segs(el), ...(el.getAttribute("lang") ? { lang: el.getAttribute("lang") } : {}) });
  // a paragraph that starts with a bold title ("Titel: Text") becomes a topic of its own
  const titled = el => { const first = el.firstElementChild; if (first && /^(B|STRONG)$/.test(first.tagName) && !(el.firstChild.nodeType === 3 && el.firstChild.textContent.trim())) { const t = sp(first.textContent).replace(/:$/, ""); const s = segs(el); s.shift(); if (typeof s[0] === "string") s[0] = s[0].replace(/^:?\s*/, ""); return { title: t, blocks: [{ p: s }] }; } return null; };
  // paragraphs without a bold title get their first sentence as title
  const lead = el => { const t = sp(el.textContent).trim(); const m = /^(.{12,70}?[.!?])(\s|$)/.exec(t); return m ? m[1].replace(/[.!?]$/, "") : t.split(" ").slice(0, 8).join(" "); };
  const intro = [];
  for (const el of page.children) {
    if (el.classList.contains("section-title") || el.id === "helpInstallOpen") continue;
    if (el.classList.contains("help-intro") || (el.tagName === "P" && el.classList.contains("statusline"))) { intro.push(para(el)); continue; }
    if (el.id === "cloudHelpSection") {
      if (intro.length) { add("Überblick", intro.splice(0), { titleSynthetic: true }); }
      section = "Gemeinsam planen im Cloud-Clan"; cloud = true;
      for (const c of el.children) {
        if (c.tagName === "H4") { section = sp(c.textContent); continue; }
        if (c.classList.contains("cloud-help-grid")) { for (const d of c.children) { const b = d.querySelector("b"); const t = sp(b.textContent); const blocks = [...d.querySelectorAll(":scope > p")].map(para); add(t, blocks); } continue; }
        if (c.classList.contains("cloud-help-note")) { add("Hinweise zur Planung", [para(c)], { titleSynthetic: true }); continue; }
        if (c.tagName === "P") { const t = titled(c); if (t) add(t.title, t.blocks); else add(section, [para(c)]); continue; }
        add(section, [para(c)]);
      }
      cloud = false; section = "Weitere Hinweise"; continue;
    }
    if (el.tagName === "H4") { section = sp(el.textContent); continue; }
    if (el.tagName === "P") { const t = titled(el); if (t) add(t.title, t.blocks); else add(lead(el), [para(el)], { titleSynthetic: true }); continue; }
    if (el.classList.contains("help-steps")) { add("So gehst du vor", [...el.children].map(d => ({ li: segs(d.querySelector("span")), n: sp(d.querySelector("b").textContent) }))); continue; }
    if (el.classList.contains("help-grid")) { for (const it of el.children) { const b = it.querySelector(":scope > b"); add(sp(b.textContent), [{ p: segs(it.querySelector(":scope > div")) }]); } continue; }
    add(section, [para(el)]);
  }
  if (intro.length) add("Überblick", intro, { titleSynthetic: true });
  return topics;
}

function render(topics) {
  return `// GENERIERT aus #view-help in cloud-app.html durch scripts/shell/extract-help.cjs. Nicht von Hand ändern.\n// Hilfetexte der bestehenden App, wortgleich (nur Orte, die in der Shell anders heißen, sind angepasst: „Mitglieder“ = „Kader“, Planungsmodus, Gruppenstand). Block: { p: Segmente } Absatz, { li: Segmente, n } Schritt; Segment: Text oder { b: Text } (fett).\nexport const LEGACY_HELP = Object.freeze(${JSON.stringify(topics, null, 1)});\n`;
}

if (require.main === module) {
  const text = render(extract());
  if (process.argv.includes("--check")) { if (!fs.existsSync(out) || fs.readFileSync(out, "utf8") !== text) { console.error("help-legacy.mjs weicht von #view-help ab. Bitte node scripts/shell/extract-help.cjs ausführen."); process.exit(1); } console.log("help-legacy.mjs aktuell."); }
  else { fs.writeFileSync(out, text); console.log("Geschrieben:", out, extract().length, "Themen"); }
}
module.exports = { renameTabRefs, extract, render };
