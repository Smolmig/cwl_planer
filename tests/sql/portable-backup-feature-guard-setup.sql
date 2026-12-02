-- ISOLATED POSTGRES FIXTURE ONLY. Never run against a real application database.
-- Minimal dependencies to exercise the actual witnessed workers through the new
-- guard, then stop deliberately before any existing restore mutation.
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('fixture.actor', true),'')::uuid
$$;
CREATE TABLE public.cwl_clans(id uuid PRIMARY KEY,clash_tag text,owner_user_id uuid);
CREATE TABLE public.cwl_clan_memberships(clan_id uuid REFERENCES public.cwl_clans(id),user_id uuid,role text);
CREATE TABLE public.cwl_cloud_profiles(clan_id uuid PRIMARY KEY REFERENCES public.cwl_clans(id),revision bigint,profile_json jsonb);
CREATE TABLE public.cwl_plan_review_state(clan_id uuid PRIMARY KEY REFERENCES public.cwl_clans(id));
CREATE TABLE public.cwl_goldpass_raffles(clan_id uuid REFERENCES public.cwl_clans(id));
CREATE TABLE public.cwl_activity_campaigns(clan_id uuid REFERENCES public.cwl_clans(id));
CREATE TABLE public.cwl_activity_member_marks(clan_id uuid REFERENCES public.cwl_clans(id));
CREATE TABLE public.cwl_activity_account_links(clan_id uuid REFERENCES public.cwl_clans(id));
CREATE TABLE public.cwl_strategic_assignments(clan_id uuid REFERENCES public.cwl_clans(id));
CREATE TABLE public.cwl_strategic_recompute_claims(clan_id uuid REFERENCES public.cwl_clans(id));
CREATE FUNCTION public.cwl_verify_owned_backup_witness(p_receipt uuid,p_payload jsonb,p_targets uuid[])
 RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('verified',true,'owner_user_id',auth.uid(),'receipt_id',p_receipt)
$$;
CREATE FUNCTION public.cwl_export_owned_backup(p_targets uuid[])
 RETURNS jsonb LANGUAGE plpgsql AS $$
 BEGIN
  RAISE EXCEPTION 'fixture passed new guard; stop before legacy restore';
 END;
$$;
INSERT INTO public.cwl_clans VALUES
 ('00000000-0000-4000-8000-000000000001','#PYP','00000000-0000-4000-8000-000000000099'),
 ('00000000-0000-4000-8000-000000000002','#PYP','00000000-0000-4000-8000-000000000099');
INSERT INTO public.cwl_clan_memberships SELECT id,owner_user_id,'owner' FROM public.cwl_clans;
INSERT INTO public.cwl_cloud_profiles SELECT id,1,'{}'::jsonb FROM public.cwl_clans;
INSERT INTO public.cwl_plan_review_state SELECT id FROM public.cwl_clans;

CREATE TABLE public.cwl_normal_war_details(clan_id uuid REFERENCES public.cwl_clans(id));

CREATE TABLE public.cwl_grind_donation_checkpoints(clan_id uuid REFERENCES public.cwl_clans(id));
CREATE TABLE public.cwl_grind_donation_events(clan_id uuid REFERENCES public.cwl_clans(id));
