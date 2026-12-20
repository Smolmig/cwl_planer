// GENERIERT aus planner-ui/components/stat-chart.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
// Line chart of percentages over time, one or two series. Unknown values (y === null) stay real gaps: nothing is interpolated or drawn as 0.
import { h } from "./shell-dom.mjs?v=1.74.0";
import { pct, date } from "./shell-stats-model.mjs?v=1.74.0";
const NS = "http://www.w3.org/2000/svg";
const COLORS = ["var(--pl-gold)", "var(--pl-info)"];

/** series: [{label, unit, values:[{t, n, y}]}]; returns {svg, points} where points are the plotted values (for tests and the legend). */
export function chartGeometry(series, { width = 600, height = 150, pad = 16 } = {}) {
  const all = series.flatMap(s => s.values.map(v => v.t).filter(Number.isFinite));
  const t0 = Math.min(...all), t1 = Math.max(...all);
  const x = t => all.length < 2 || t1 === t0 ? width / 2 : pad + (width - 2 * pad) * (t - t0) / (t1 - t0);
  const y = v => pad + (height - 2 * pad) * (1 - v / 100);
  return series.map(s => {
    const runs = []; let cur = [];
    for (const v of s.values) { if (v.y === null || v.y === undefined || !Number.isFinite(v.y)) { if (cur.length) runs.push(cur); cur = []; } else cur.push({ ...v, px: x(v.t), py: y(v.y) }); }
    if (cur.length) runs.push(cur);
    return { label: s.label, runs, known: runs.flat().length, total: s.values.length };
  });
}

export function statChart(series, { height = 150 } = {}) {
  const plain = series.every(x => x.unit === "");
  const geo = chartGeometry(series, { height });
  const known = geo.reduce((n, g) => n + g.known, 0);
  const wrap = h("div", { class: "pl-statchart" });
  if (!known) { wrap.append(h("p", { class: "pl-muted", text: "Noch keine Kriege mit belegten Angriffen." })); return wrap; }
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 600 ${height}`); svg.setAttribute("class", "pl-spark"); svg.setAttribute("role", "img"); svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-label", "Dreierquote je Krieg: " + geo.map(g => `${g.label} ${g.known} von ${g.total} Kriegen belegt`).join(", "));
  const gy = v => 16 + (height - 32) * (1 - v / 100);
  for (const v of [0, 50, 100]) { const l = document.createElementNS(NS, "line"); l.setAttribute("class", "grid"); l.setAttribute("x1", 0); l.setAttribute("x2", 600); l.setAttribute("y1", gy(v)); l.setAttribute("y2", gy(v)); svg.append(l); }
  const GAP = 2.2 * 86400000;
  geo.forEach((g, i) => {
    for (const run of g.runs) {
      // consecutive documented wars are connected; a long pause between two of them is drawn dashed (as in the old view), never filled with values
      run.forEach((v, k) => {
        if (!k) return;
        const prev = run[k - 1], p = document.createElementNS(NS, "path");
        p.setAttribute("class", "line"); p.setAttribute("style", `stroke:${COLORS[i % 2]}`);
        if (v.t - prev.t > GAP) p.setAttribute("stroke-dasharray", "5 5");
        p.setAttribute("d", `M${prev.px.toFixed(1)} ${prev.py.toFixed(1)} L${v.px.toFixed(1)} ${v.py.toFixed(1)}`); svg.append(p);
      });
      for (const v of run) {
        const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", v.px.toFixed(1)); c.setAttribute("cy", v.py.toFixed(1)); c.setAttribute("r", run.length > 1 ? 2.5 : 3.5); c.setAttribute("style", `fill:${COLORS[i % 2]}`);
        const label = `${g.label} · ${date(v.t)} · ${plain ? v.y.toLocaleString("de-AT", { maximumFractionDigits: 2 }) + " P" : pct(v.y)} · ${v.n} AG`;
        c.setAttribute("aria-label", label); c.setAttribute("role", "img");
        const t = document.createElementNS(NS, "title"); t.textContent = label;
        c.append(t); svg.append(c);
      }
    }
  });
  wrap.append(svg, h("div", { class: "pl-legend" }, geo.map((g, i) => h("span", { class: "pl-legend-item" }, h("i", { style: `background:${COLORS[i % 2]}` }), `${g.label} · ${g.known}/${g.total}`))));
  return wrap;
}
