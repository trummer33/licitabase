begin;

create or replace function public.minha_instituicao_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select p.instituicao_id from public.profiles p where p.id = auth.uid() limit 1; $$;

create or replace function public.meu_role()
returns text language sql stable security definer set search_path = ''
as $$ select p.role from public.profiles p where p.id = auth.uid() limit 1; $$;

revoke all on function public.minha_instituicao_id() from public, anon;
grant execute on function public.minha_instituicao_id() to authenticated;
revoke all on function public.meu_role() from public, anon;
grant execute on function public.meu_role() to authenticated;

create table if not exists public.contract_documents (
  id uuid primary key default gen_random_uuid(),
  instituicao_id uuid not null references public.instituicoes(id) on delete cascade,
  licitacao_id uuid references public.licitacoes(id) on delete set null,
  storage_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 255),
  content_type text not null check (content_type = 'application/pdf'),
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  uploaded_by uuid not null references auth.users(id) on delete restrict default auth.uid(),
  extracted_text text,
  ai_analysis jsonb,
  created_at timestamptz not null default now()
);
create index if not exists contract_documents_institution_created_idx on public.contract_documents (instituicao_id, created_at desc);
create index if not exists contract_documents_licitacao_idx on public.contract_documents (licitacao_id);
alter table public.contract_documents enable row level security;
grant select, insert, update, delete on public.contract_documents to authenticated;
create policy contract_documents_select on public.contract_documents for select to authenticated using (instituicao_id = public.minha_instituicao_id());
create policy contract_documents_insert on public.contract_documents for insert to authenticated with check (instituicao_id = public.minha_instituicao_id() and uploaded_by = auth.uid() and public.meu_role() in ('admin','gestor','licitacoes'));
create policy contract_documents_update on public.contract_documents for update to authenticated using (instituicao_id = public.minha_instituicao_id() and public.meu_role() in ('admin','gestor','licitacoes')) with check (instituicao_id = public.minha_instituicao_id() and public.meu_role() in ('admin','gestor','licitacoes'));
create policy contract_documents_delete on public.contract_documents for delete to authenticated using (instituicao_id = public.minha_instituicao_id() and public.meu_role() in ('admin','gestor'));

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  instituicao_id uuid not null references public.instituicoes(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 1 and 80),
  entity text not null check (char_length(entity) between 1 and 80),
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_events_institution_created_idx on public.audit_events (instituicao_id, created_at desc);
alter table public.audit_events enable row level security;
grant select on public.audit_events to authenticated;
create policy audit_events_select on public.audit_events for select to authenticated using (instituicao_id = public.minha_instituicao_id() and public.meu_role() in ('admin','gestor','auditor'));

create or replace function public.write_contract_document_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.audit_events (instituicao_id, actor_id, action, entity, entity_id, details)
  values (
    coalesce(new.instituicao_id, old.instituicao_id), auth.uid(),
    case tg_op when 'INSERT' then 'document.uploaded' when 'UPDATE' then 'document.updated' else 'document.deleted' end,
    'contract_document', coalesce(new.id, old.id),
    jsonb_build_object('name', coalesce(new.original_name, old.original_name), 'size_bytes', coalesce(new.size_bytes, old.size_bytes))
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.write_contract_document_audit() from public, anon, authenticated;
drop trigger if exists contract_documents_audit on public.contract_documents;
create trigger contract_documents_audit after insert or update or delete on public.contract_documents for each row execute function public.write_contract_document_audit();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contract-documents', 'contract-documents', false, 26214400, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 26214400, allowed_mime_types = array['application/pdf'];

drop policy if exists contract_files_read on storage.objects;
drop policy if exists contract_files_insert on storage.objects;
drop policy if exists contract_files_update on storage.objects;
drop policy if exists contract_files_delete on storage.objects;
create policy contract_files_read on storage.objects for select to authenticated using (bucket_id = 'contract-documents' and (storage.foldername(name))[1] = public.minha_instituicao_id()::text);
create policy contract_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'contract-documents' and (storage.foldername(name))[1] = public.minha_instituicao_id()::text and public.meu_role() in ('admin','gestor','licitacoes'));
create policy contract_files_update on storage.objects for update to authenticated using (bucket_id = 'contract-documents' and (storage.foldername(name))[1] = public.minha_instituicao_id()::text and public.meu_role() in ('admin','gestor','licitacoes')) with check (bucket_id = 'contract-documents' and (storage.foldername(name))[1] = public.minha_instituicao_id()::text and public.meu_role() in ('admin','gestor','licitacoes'));
create policy contract_files_delete on storage.objects for delete to authenticated using (bucket_id = 'contract-documents' and (storage.foldername(name))[1] = public.minha_instituicao_id()::text and public.meu_role() in ('admin','gestor'));

commit;
