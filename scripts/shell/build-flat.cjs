#!/usr/bin/env node
"use strict";
// Flat packaging of the app shell. planner-ui/ stays the ONLY source; this writes generated root files
// (shell-*.mjs, shell-*.css) because the staging builder and GitHub Pages deliver flat root files only.
// Fixtures, the fixture source, the demo extension and preview.html are never packaged.
// Usage: node scripts/shell/build-flat.cjs [--check]   (--check fails when the committed files differ)
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..", "..");
const src = path.join(root, "planner-ui");
const EXCLUDED = new Set(["fixtures.mjs", "fixture-source.mjs", "demo-extension.mjs", "preview.html"]);
const CSS = { "tokens.css": "shell-tokens.css", "components.css": "shell-components.css" };

function walk(dir, base = "") {
  return fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, path.posix.join(base, e.name)) : [path.posix.join(base, e.name)]);
}
function flatName(rel) {
  const dir = path.posix.dirname(rel), file = path.posix.basename(rel);
  const prefix = dir === "." ? "shell-" : dir === "components" ? "shell-c-" : dir === "views" ? "shell-v-" : null;
  if (!prefix) throw new Error("Unbekannter Unterordner in planner-ui: " + rel);
  return prefix + file;
}
// Cache key of the release (same ?v= as every other module of the app), so a release bump forces fresh shell modules.
const VERSION = String(JSON.parse(fs.readFileSync(path.join(root, "cloud-version.json"), "utf8")).version).replace(/^v/, "");
const versioned = spec => spec + "?v=" + VERSION;
function modules() { return walk(src).filter(f => f.endsWith(".mjs") && !EXCLUDED.has(f)).sort(); }

function transform(rel, text, known) {
  const dir = path.posix.dirname(rel);
  const target = spec => {
    if (!/^\.\.?\//.test(spec)) return spec;                       // bare or absolute: untouched
    const resolved = path.posix.normalize(path.posix.join(dir, spec));
    if (resolved.startsWith("../")) return versioned("./" + resolved.slice(3)); // outside planner-ui: sibling root module
    if (!known.has(resolved)) throw new Error(`${rel}: Import ${spec} zeigt auf ein nicht gepacktes Modul (${resolved})`);
    return versioned("./" + flatName(resolved));
  };
  let out = text.replace(/(from\s+|import\s*\(\s*)(["'])(\.{1,2}\/[^"']+)\2/g, (m, pre, q, spec) => pre + q + target(spec) + q);
  // The bridge back to the existing app also clears the shell switch (?shell=0, only for that page load), otherwise the link would reload the shell.
  out = out.replace('new URL("../cloud-app.html", import.meta.url)', 'new URL("./cloud-app.html?shell=0", import.meta.url)');
  return `// GENERIERT aus planner-ui/${rel} durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.\n` + out;
}

function build() {
  const mods = modules(), known = new Set(mods), files = new Map();
  for (const rel of mods) files.set(flatName(rel), transform(rel, fs.readFileSync(path.join(src, rel), "utf8"), known));
  for (const [from, to] of Object.entries(CSS)) files.set(to, `/* GENERIERT aus planner-ui/${from} durch scripts/shell/build-flat.cjs. Nicht von Hand ändern. */\n` + fs.readFileSync(path.join(src, from), "utf8"));
  return files;
}
function existing() { return fs.readdirSync(root).filter(f => /^shell-[a-z0-9-]+\.(mjs|css)$/.test(f)); }

if (require.main === module) {
  const files = build(), check = process.argv.includes("--check");
  const problems = [];
  for (const [name, text] of files) {
    const file = path.join(root, name);
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) problems.push(name);
    if (!check) fs.writeFileSync(file, text);
  }
  const stale = existing().filter(f => !files.has(f));
  for (const f of stale) { problems.push(f + " (veraltet)"); if (!check) fs.unlinkSync(path.join(root, f)); }
  if (check && problems.length) { console.error("Generierte Shell-Dateien weichen ab: " + problems.join(", ") + "\nAusführen: node scripts/shell/build-flat.cjs"); process.exit(1); }
  console.log((check ? "Geprüft: " : "Geschrieben: ") + files.size + " Dateien");
}
module.exports = { build, flatName, modules, existing };
