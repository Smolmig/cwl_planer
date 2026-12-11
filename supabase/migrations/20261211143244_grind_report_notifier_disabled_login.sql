-- Opt-in notification capability. No login password or scheduled job here.
-- Only a boolean leaves the private report store, never any report content.
CREATE ROLE cwl_grind_report_notifier NOLOGIN;
CREATE SCHEMA cwl_report_notify;
REVOKE ALL ON SCHEMA cwl_report_notify FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA cwl_report_notify TO cwl_grind_report_notifier;
CREATE FUNCTION cwl_report_notify.has_open_reports()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT EXISTS(SELECT 1 FROM private.cwl_grind_problem_reports WHERE resolved_at IS NULL) $$;
REVOKE ALL ON FUNCTION cwl_report_notify.has_open_reports() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cwl_report_notify.has_open_reports() TO cwl_grind_report_notifier;

-- Separate credential slot; deliberately cannot log in until the owner sets a password.
CREATE ROLE cwl_grind_report_login NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT cwl_grind_report_notifier TO cwl_grind_report_login;
