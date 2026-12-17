begin;

create table if not exists public.document_analysis_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  document_id uuid not null references public.contract_documents(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists document_analysis_usage_user_created_idx on public.document_analysis_usage (user_id, created_at desc);
alter table public.document_analysis_usage enable row level security;
revoke all on public.document_analysis_usage from public, anon, authenticated;

create or replace function public.reserve_document_analysis(target_document_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_institution uuid;
  caller_role text;
  document_institution uuid;
  recent_count integer;
begin
  if caller_id is null then return false; end if;
  select p.instituicao_id, p.role into caller_institution, caller_role from public.profiles p where p.id = caller_id;
  if caller_institution is null or caller_role not in ('admin','gestor','licitacoes') then return false; end if;
  select d.instituicao_id into document_institution from public.contract_documents d where d.id = target_document_id;
  if document_institution is null or document_institution <> caller_institution then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended(caller_id::text, 0));
  select count(*)::integer into recent_count from public.document_analysis_usage u
  where u.user_id = caller_id and u.created_at > now() - interval '1 hour';
  if recent_count >= 8 then return false; end if;
  insert into public.document_analysis_usage (user_id, document_id) values (caller_id, target_document_id);
  return true;
end;
$$;
revoke all on function public.reserve_document_analysis(uuid) from public, anon;
grant execute on function public.reserve_document_analysis(uuid) to authenticated;

commit;
