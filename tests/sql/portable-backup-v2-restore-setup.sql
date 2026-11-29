-- Synthetic additional feature tables for the existing full v1 restore fixture.
-- No production data. DDL models the four feature business keys and immediate FKs.
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.cwl_goldpass_raffles(
 clan_id uuid REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 season text,clan_tag text,revision bigint,rules jsonb,eligibility jsonb,
 organizer_confirmed boolean,official jsonb,updated_at timestamptz,updated_by uuid REFERENCES auth.users(id),
 PRIMARY KEY(clan_id,season));
CREATE TABLE public.cwl_activity_campaigns(
 id uuid PRIMARY KEY,clan_id uuid REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 clan_tag text,title text,start_date date,end_date date,rules jsonb,decisions jsonb,revision bigint,
 official jsonb,created_at timestamptz,updated_at timestamptz);
CREATE TABLE public.cwl_activity_member_marks(
 clan_id uuid REFERENCES public.cwl_clans(id) ON DELETE CASCADE,clan_tag text,player_tag text,
 discord boolean,updated_at timestamptz,PRIMARY KEY(clan_id,clan_tag,player_tag));
CREATE TABLE public.cwl_activity_account_links(
 clan_id uuid REFERENCES public.cwl_clans(id) ON DELETE CASCADE,clan_tag text,player_tag text,
 primary_tag text,updated_at timestamptz,PRIMARY KEY(clan_id,clan_tag,player_tag),CHECK(player_tag<>primary_tag));
CREATE TABLE public.cwl_strategic_assignments(clan_id uuid PRIMARY KEY REFERENCES public.cwl_clans(id) ON DELETE CASCADE);
CREATE TABLE public.cwl_strategic_recompute_claims(clan_id uuid PRIMARY KEY REFERENCES public.cwl_clans(id) ON DELETE CASCADE);
INSERT INTO public.cwl_clans VALUES
 ('55555555-5555-4555-8555-555555555555','Original B','#PYQ','33333333-3333-4333-8333-333333333333'),
 ('66666666-6666-4666-8666-666666666666','Replacement B','#PYQ','33333333-3333-4333-8333-333333333333');
INSERT INTO public.cwl_clan_memberships SELECT id,owner_user_id,'owner' FROM public.cwl_clans
 WHERE id IN ('55555555-5555-4555-8555-555555555555','66666666-6666-4666-8666-666666666666');
INSERT INTO public.cwl_cloud_profiles(clan_id,profile_json,data_version,revision)
 VALUES ('55555555-5555-4555-8555-555555555555',public.synthetic_empty_profile('Original B'),9,1),
 ('66666666-6666-4666-8666-666666666666',public.synthetic_empty_profile('Replacement B'),9,1);
INSERT INTO public.cwl_goldpass_raffles VALUES
 ('11111111-1111-4111-8111-111111111111','2026-11','#P8Y2',2,'{}','{}',true,'{"winner":{"tag":"#PYY"},"drawnAt":"2026-11-20"}','2026-11-20','33333333-3333-4333-8333-333333333333'),
 ('55555555-5555-4555-8555-555555555555','2026-11','#PYQ',1,'{}','{}',false,NULL,'2026-11-20',NULL);
INSERT INTO public.cwl_activity_campaigns VALUES
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111','#P8Y2','Grind','2026-11-01','2026-11-20','[]','{}',2,'{"winner":{"tag":"#PYY"},"drawnAt":"2026-11-20"}','2026-11-01','2026-11-20'),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','55555555-5555-4555-8555-555555555555','#PYQ','Draft','2026-11-01','2026-11-20','[]','{}',1,NULL,'2026-11-01','2026-11-20');
INSERT INTO public.cwl_activity_member_marks VALUES
 ('11111111-1111-4111-8111-111111111111','#P8Y2','#PYY',false,'2026-11-20'),
 ('55555555-5555-4555-8555-555555555555','#PYQ','#PYY',true,'2026-11-20');
INSERT INTO public.cwl_activity_account_links VALUES
 ('11111111-1111-4111-8111-111111111111','#P8Y2','#PYQ','#PYY','2026-11-20');
