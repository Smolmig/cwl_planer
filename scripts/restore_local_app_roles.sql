-- Used only by the disposable backup restore. The schema dump contains ACLs
-- for this group role. Production roles.sql also contains credential state.
DO $bootstrap$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'cwl_grind_report_notifier') THEN
    CREATE ROLE cwl_grind_report_notifier
      NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS (
    SELECT FROM pg_roles WHERE rolname = 'cwl_grind_report_notifier'
      AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'Unsafe notifier role in isolated restore';
  END IF;
END
$bootstrap$;
