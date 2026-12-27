#!/usr/bin/env bash
# Builds the schema in a disposable database (PG* variables) and checks the roles.
set -euo pipefail
run(){ psql -X -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null; }
run tests/sql/clan-management-editor-read-fixture.sql
for migration in supabase/migrations/*.sql; do
  version="$(basename "$migration")"; version="${version%%_*}"
  # Cron/Vault setup needs hosted extensions and touches none of these tables.
  [[ "$migration" == *cron* ]] && continue
  [[ "$version" -le 20261118074000 ]] && run "$migration"
done
# Hosted Supabase grants these by default; the plain database does not.
psql -X -q -v ON_ERROR_STOP=1 -c "GRANT SELECT ON public.cwl_clans, public.cwl_clan_memberships, public.cwl_stat_wars, public.cwl_stat_attacks TO authenticated"
run supabase/migrations/20261227230000_cwl_management_editor_read.sql
psql -X -v ON_ERROR_STOP=1 -f tests/sql/clan-management-editor-read.sql
