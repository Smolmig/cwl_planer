-- Disposable portable CI fixture has owner membership but no import helpers.
create function private.cwl_can_edit(c uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from public.cwl_clan_memberships where user_id=auth.uid() and clan_id=c and role in ('owner','editor'))
$$;
