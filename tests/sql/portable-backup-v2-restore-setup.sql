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
 ('bbbbbbbb-1111-4111-8111-111111111111','Original B','#PYQ','33333333-3333-4333-8333-333333333333'),
 ('cccccccc-1111-4111-8111-111111111111','Replacement B','#PYQ','33333333-3333-4333-8333-333333333333');
INSERT INTO public.cwl_clan_memberships SELECT id,owner_user_id,'owner' FROM public.cwl_clans
 WHERE id IN ('bbbbbbbb-1111-4111-8111-111111111111','cccccccc-1111-4111-8111-111111111111');
INSERT INTO public.cwl_cloud_profiles(clan_id,profile_json,data_version,revision)
 VALUES ('bbbbbbbb-1111-4111-8111-111111111111',public.synthetic_empty_profile('Original B'),9,1),
 ('cccccccc-1111-4111-8111-111111111111',public.synthetic_empty_profile('Replacement B'),9,1);
INSERT INTO public.cwl_goldpass_raffles VALUES
 ('11111111-1111-4111-8111-111111111111','2026-11','#P8Y2',2,'{}','{}',true,'{"winner":{"tag":"#PYY"},"drawnAt":"2026-11-20"}','2026-11-20','33333333-3333-4333-8333-333333333333'),
 ('bbbbbbbb-1111-4111-8111-111111111111','2026-11','#PYQ',1,'{}','{}',false,NULL,'2026-11-20',NULL);
INSERT INTO public.cwl_activity_campaigns VALUES
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111','#P8Y2','Grind','2026-11-01','2026-11-20','[]','{}',2,'{"winner":{"tag":"#PYY"},"drawnAt":"2026-11-20"}','2026-11-01','2026-11-20'),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','bbbbbbbb-1111-4111-8111-111111111111','#PYQ','Draft','2026-11-01','2026-11-20','[]','{}',1,NULL,'2026-11-01','2026-11-20');
INSERT INTO public.cwl_activity_member_marks VALUES
 ('11111111-1111-4111-8111-111111111111','#P8Y2','#PYY',false,'2026-11-20'),
 ('bbbbbbbb-1111-4111-8111-111111111111','#PYQ','#PYY',true,'2026-11-20');
INSERT INTO public.cwl_activity_account_links VALUES
 ('11111111-1111-4111-8111-111111111111','#P8Y2','#PYQ','#PYY','2026-11-20');

CREATE TABLE public.cwl_normal_war_details(
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 war_key text NOT NULL CHECK(length(war_key) BETWEEN 1 AND 100),
 started_at timestamptz NOT NULL,
 ended_at timestamptz NOT NULL CHECK(ended_at>started_at),
 report jsonb NOT NULL CHECK(jsonb_typeof(report)='object' AND octet_length(report::text)<=262144),
 captured_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(clan_id,source_clash_tag,war_key),
 UNIQUE(clan_id,source_clash_tag,started_at),
 CHECK((report->>'source_clash_tag'=source_clash_tag
 AND report->>'war_key'=war_key
 AND report->>'state'='warEnded'
 AND report->'format_version'='1'::jsonb
 AND report->'complete'='true'::jsonb
 AND report->>'source'='api'
 AND report->'attacksPerMember'='2'::jsonb) IS TRUE)
);
INSERT INTO public.cwl_normal_war_details VALUES
('11111111-1111-4111-8111-111111111111','#PYG','normal:20261120T100000.000Z:#PYQ','2026-11-20T10:00:00Z','2026-11-21T10:00:00Z','{"format_version":1,"war_key":"normal:20261120T100000.000Z:#PYQ","source_clash_tag":"#PYG","state":"warEnded","teamSize":5,"attacksPerMember":2,"startTime":"20261120T100000.000Z","endTime":"20261121T100000.000Z","started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-21T10:00:00Z","source":"api","complete":true,"result":"draw","clan":{"tag":"#PYG","name":"Own","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#P2P","name":"P0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Y","name":"P1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Q","name":"P2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2G","name":"P3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2R","name":"P4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]},"opponent":{"tag":"#PYQ","name":"Enemy","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#Q2P","name":"Q0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Y","name":"Q1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Q","name":"Q2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2G","name":"Q3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2R","name":"Q4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]}}'::jsonb,'2026-11-21T10:01:00Z'),
('bbbbbbbb-1111-4111-8111-111111111111','#PYG','normal:20261120T100000.000Z:#PYQ','2026-11-20T10:00:00Z','2026-11-21T10:00:00Z','{"format_version":1,"war_key":"normal:20261120T100000.000Z:#PYQ","source_clash_tag":"#PYG","state":"warEnded","teamSize":5,"attacksPerMember":2,"startTime":"20261120T100000.000Z","endTime":"20261121T100000.000Z","started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-21T10:00:00Z","source":"api","complete":true,"result":"draw","clan":{"tag":"#PYG","name":"Own","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#P2P","name":"P0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Y","name":"P1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Q","name":"P2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2G","name":"P3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2R","name":"P4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]},"opponent":{"tag":"#PYQ","name":"Enemy","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#Q2P","name":"Q0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Y","name":"Q1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Q","name":"Q2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2G","name":"Q3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2R","name":"Q4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]}}'::jsonb,'2026-11-21T10:01:00Z');
