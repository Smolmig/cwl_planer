-- New optional field roundtrip for actual portable export/restore functions.
-- Run only against the synthetic 17-area fixtures, not production.
ALTER TABLE public.cwl_clan_donation_observations
 ADD COLUMN interval_start timestamptz;
ALTER TABLE public.cwl_clan_donation_observations ADD CONSTRAINT test_interval
 CHECK(interval_start IS NULL OR (interval_start<observed_at AND observed_at-interval_start<=interval '3 hours'));
