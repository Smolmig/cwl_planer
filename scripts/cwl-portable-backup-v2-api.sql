-- #178 Staging-only API boundary for format 2. Release is disabled by default.
-- Install after private v2 export + restore AND legacy pristine guard.
-- Never enable on hosted DB without RLS, contention, backup and UI sign-off.
BEGIN;
CREATE TABLE private.cwl_portable_backup_v2_release(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO private.cwl_portable_backup_v2_release(singleton,enabled) VALUES(true,false);
ALTER TABLE private.cwl_portable_backup_v2_release ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_portable_backup_v2_release FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_backup_v2_available()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT auth.uid() IS NOT NULL
 AND EXISTS(SELECT 1 FROM auth.users WHERE id=auth.uid())
 AND EXISTS(SELECT 1 FROM private.cwl_portable_backup_v2_release WHERE singleton AND enabled)
 AND EXISTS(SELECT 1 FROM public.cwl_clans c JOIN public.cwl_clan_memberships m
   ON m.clan_id=c.id AND m.user_id=auth.uid() AND m.role='owner'
   WHERE c.owner_user_id=auth.uid())
$fn$;
REVOKE ALL ON FUNCTION private.cwl_backup_v2_available() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_backup_v2_available() TO authenticated;

CREATE FUNCTION private.cwl_backup_v2_export_api(p_clan_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NOT private.cwl_backup_v2_available() THEN
  RAISE EXCEPTION 'Backup format 2 is not available' USING ERRCODE='42501';
 END IF;
 -- Lock release row while issuing a receipt, so an operator can disable
 -- subsequent operations without changing the outcome of an in-flight one.
 PERFORM 1 FROM private.cwl_portable_backup_v2_release WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Backup format 2 is not available' USING ERRCODE='42501'; END IF;
 IF p_clan_ids IS NULL OR pg_catalog.cardinality(p_clan_ids) NOT BETWEEN 1 AND 10 THEN
  RAISE EXCEPTION 'Format-2 app export supports 1–10 owned clans' USING ERRCODE='22023';
 END IF;
 RETURN private.cwl_issue_owned_backup_witness_v2(p_clan_ids);
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_backup_v2_export_api(uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_backup_v2_export_api(uuid[]) TO authenticated;

CREATE FUNCTION private.cwl_backup_v2_restore_api(
 p_receipt_id uuid,p_payload jsonb,p_targets uuid[],p_revisions bigint[],
 p_fingerprints text[],p_apply boolean,p_confirmation text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NOT private.cwl_backup_v2_available() THEN
  RAISE EXCEPTION 'Backup format 2 is not available' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM private.cwl_portable_backup_v2_release WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Backup format 2 is not available' USING ERRCODE='42501'; END IF;
 -- The private restore checks the actual owner receipt, every destination,
 -- tag, revision, pristine state, fingerprint and explicit confirmation.
 RETURN private.cwl_restore_owned_backup_v2(p_receipt_id,p_payload,p_targets,p_revisions,
   p_fingerprints,p_apply,p_confirmation);
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_backup_v2_restore_api(uuid,jsonb,uuid[],bigint[],text[],boolean,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_backup_v2_restore_api(uuid,jsonb,uuid[],bigint[],text[],boolean,text) TO authenticated;

-- PostgREST entry points are security invokers, not public definers.
CREATE FUNCTION public.cwl_backup_v2_available()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.cwl_backup_v2_available()
$fn$;
CREATE FUNCTION public.cwl_backup_v2_export(p_clan_ids uuid[])
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.cwl_backup_v2_export_api(p_clan_ids)
$fn$;
CREATE FUNCTION public.cwl_backup_v2_restore(
 p_receipt_id uuid,p_payload jsonb,p_targets uuid[],p_revisions bigint[],
 p_fingerprints text[] DEFAULT NULL,p_apply boolean DEFAULT false,p_confirmation text DEFAULT NULL
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.cwl_backup_v2_restore_api(p_receipt_id,p_payload,p_targets,p_revisions,
   p_fingerprints,p_apply,p_confirmation)
$fn$;
REVOKE ALL ON FUNCTION public.cwl_backup_v2_available(),public.cwl_backup_v2_export(uuid[]),
 public.cwl_backup_v2_restore(uuid,jsonb,uuid[],bigint[],text[],boolean,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_backup_v2_available(),public.cwl_backup_v2_export(uuid[]),
 public.cwl_backup_v2_restore(uuid,jsonb,uuid[],bigint[],text[],boolean,text) TO authenticated;
COMMIT;
