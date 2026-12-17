begin;

drop policy if exists "own profile" on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant update (nome) on public.profiles to authenticated;

drop policy if exists licitacoes_all on public.licitacoes;
drop policy if exists licitacoes_select_institution on public.licitacoes;
drop policy if exists licitacoes_insert_authorized on public.licitacoes;
drop policy if exists licitacoes_update_authorized on public.licitacoes;
drop policy if exists licitacoes_delete_authorized on public.licitacoes;
revoke all on public.licitacoes from public, anon, authenticated;
grant select, insert, update, delete on public.licitacoes to authenticated;
create policy licitacoes_select_institution on public.licitacoes for select to authenticated using (instituicao_id = public.minha_instituicao_id());
create policy licitacoes_insert_authorized on public.licitacoes for insert to authenticated with check (instituicao_id = public.minha_instituicao_id() and public.meu_role() in ('admin','gestor','licitacoes'));
create policy licitacoes_update_authorized on public.licitacoes for update to authenticated using (instituicao_id = public.minha_instituicao_id() and public.meu_role() in ('admin','gestor','licitacoes')) with check (instituicao_id = public.minha_instituicao_id() and public.meu_role() in ('admin','gestor','licitacoes'));
create policy licitacoes_delete_authorized on public.licitacoes for delete to authenticated using (instituicao_id = public.minha_instituicao_id() and public.meu_role() in ('admin','gestor'));

drop policy if exists audit_insert on public.audit_logs;
revoke insert, update, delete on public.audit_logs from public, anon, authenticated;
grant select on public.audit_logs to authenticated;

create or replace function public.write_licitacao_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  target_row jsonb;
  previous_row jsonb;
  changes jsonb := '{}'::jsonb;
begin
  if tg_op = 'DELETE' then target_row := to_jsonb(old); previous_row := to_jsonb(old);
  elsif tg_op = 'INSERT' then target_row := to_jsonb(new); previous_row := '{}'::jsonb;
  else
    target_row := to_jsonb(new); previous_row := to_jsonb(old);
    if old.numero is distinct from new.numero then changes := changes || jsonb_build_object('numero', jsonb_build_object('before', old.numero, 'after', new.numero)); end if;
    if old.fornecedor is distinct from new.fornecedor then changes := changes || jsonb_build_object('fornecedor', jsonb_build_object('before', old.fornecedor, 'after', new.fornecedor)); end if;
    if old.vigencia_inicio is distinct from new.vigencia_inicio then changes := changes || jsonb_build_object('vigencia_inicio', jsonb_build_object('before', old.vigencia_inicio, 'after', new.vigencia_inicio)); end if;
    if old.vigencia_fim is distinct from new.vigencia_fim then changes := changes || jsonb_build_object('vigencia_fim', jsonb_build_object('before', old.vigencia_fim, 'after', new.vigencia_fim)); end if;
    if old.orcamento_global is distinct from new.orcamento_global then changes := changes || jsonb_build_object('orcamento_global', jsonb_build_object('before', old.orcamento_global, 'after', new.orcamento_global)); end if;
    if old.saldo_financeiro is distinct from new.saldo_financeiro then changes := changes || jsonb_build_object('saldo_financeiro', jsonb_build_object('before', old.saldo_financeiro, 'after', new.saldo_financeiro)); end if;
  end if;

  insert into public.audit_events (instituicao_id, actor_id, action, entity, entity_id, details)
  values (
    coalesce((target_row ->> 'instituicao_id')::uuid, (previous_row ->> 'instituicao_id')::uuid), auth.uid(),
    case tg_op when 'INSERT' then 'tender.created' when 'UPDATE' then 'tender.updated' else 'tender.deleted' end,
    'licitacao', coalesce((target_row ->> 'id')::uuid, (previous_row ->> 'id')::uuid),
    case when tg_op = 'UPDATE' then changes else jsonb_build_object('numero', target_row ->> 'numero', 'fornecedor', target_row ->> 'fornecedor') end
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.write_licitacao_audit() from public, anon, authenticated;
drop trigger if exists licitacoes_audit_events on public.licitacoes;
create trigger licitacoes_audit_events after insert or update or delete on public.licitacoes for each row execute function public.write_licitacao_audit();

commit;
