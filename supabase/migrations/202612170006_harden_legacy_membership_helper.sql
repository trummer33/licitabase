begin;
create or replace function public.is_org_member(org_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.organization_members m where m.organization_id = $1 and m.user_id = auth.uid());
$$;
revoke all on function public.is_org_member(uuid) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;
commit;
