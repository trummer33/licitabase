begin;
drop policy if exists contract_documents_insert on public.contract_documents;
create policy contract_documents_insert on public.contract_documents for insert to authenticated with check (instituicao_id = public.minha_instituicao_id() and uploaded_by = auth.uid() and public.meu_role() in ('admin','gestor','licitacoes'));
drop policy if exists contract_files_cleanup_unregistered on storage.objects;
create policy contract_files_cleanup_unregistered on storage.objects for delete to authenticated using (
  bucket_id = 'contract-documents'
  and (storage.foldername(name))[1] = public.minha_instituicao_id()::text
  and public.meu_role() in ('admin','gestor','licitacoes')
  and not exists (select 1 from public.contract_documents d where d.storage_path = storage.objects.name)
);
commit;
