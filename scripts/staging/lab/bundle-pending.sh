#!/usr/bin/env bash
# Erzeugt install-pending.sql aus lab-sim.sql + probe-sim.sql (eine einzige Bestätigung im Supabase-Tool).
set -euo pipefail
cd "$(dirname "$0")"
{ echo "-- TEST-Labor: gebündelte ausstehende Installation (Test-Supabase pstthfgrkoklqstyftnx). Atomar: Installation + Probe; bei Fehler passiert nichts."
  echo "-- Erzeugt aus lab-sim.sql + probe-sim.sql (scripts/staging/lab/bundle-pending.sh)."
  echo "begin;"; cat lab-sim.sql; echo; cat probe-sim.sql; echo "commit;"; } > install-pending.sql
# Migration 0001 = dieselbe Installation + Probe, ohne begin/commit (der Runner kapselt die Transaktion).
{ echo "-- 0001: Simulationsclans + CI-Testidentitaet + Probe (Test-Supabase). Erzeugt aus lab-sim.sql + probe-sim.sql (bundle-pending.sh)."
  cat lab-sim.sql; echo; cat probe-sim.sql; } > ../migrations/0001_lab_sim_ci.sql
