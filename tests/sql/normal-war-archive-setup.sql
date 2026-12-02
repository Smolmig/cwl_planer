-- Disposable PostgreSQL 17 fixture, no real users or clans.
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$fn$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE public.cwl_clans(id uuid PRIMARY KEY,clash_tag text);
CREATE TABLE public.cwl_clan_memberships(clan_id uuid REFERENCES public.cwl_clans(id) ON DELETE CASCADE,user_id uuid,role text,PRIMARY KEY(clan_id,user_id));
CREATE FUNCTION private.cwl_is_member(p_clan uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT EXISTS(SELECT 1 FROM public.cwl_clan_memberships WHERE clan_id=p_clan AND user_id=(SELECT auth.uid()))
$fn$;
REVOKE ALL ON FUNCTION private.cwl_is_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.cwl_is_member(uuid) TO authenticated;
ALTER TABLE public.cwl_clans ENABLE ROW LEVEL SECURITY;
CREATE POLICY clan_member ON public.cwl_clans FOR SELECT TO authenticated USING(private.cwl_is_member(id));
GRANT SELECT ON public.cwl_clans TO authenticated;
INSERT INTO public.cwl_clans VALUES
 ('11111111-1111-4111-8111-111111111111','#PYP'),
 ('22222222-2222-4222-8222-222222222222','#PYP'),
 ('33333333-3333-4333-8333-333333333333','#PYQ');
INSERT INTO public.cwl_clan_memberships VALUES
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-1111-4111-8111-111111111111','owner'),
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-2222-4222-8222-222222222222','editor'),
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-3333-4333-8333-333333333333','viewer'),
 ('22222222-2222-4222-8222-222222222222','bbbbbbbb-1111-4111-8111-111111111111','owner');
