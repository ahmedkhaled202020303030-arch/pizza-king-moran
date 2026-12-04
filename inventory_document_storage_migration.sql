-- Inventory source-document storage and deferred reconciliation
-- Run once in Supabase SQL Editor after the existing inventory migration.
alter table public.inventory_documents
  add column if not exists source_file_path text,
  add column if not exists source_file_name text,
  add column if not exists source_file_type text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'inventory-documents',
  'inventory-documents',
  false,
  15728640,
  array['image/jpeg','image/png','image/webp','image/heic','application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','text/csv']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "inventory_documents_storage_select" on storage.objects;
create policy "inventory_documents_storage_select"
on storage.objects for select to authenticated
using (
  bucket_id = 'inventory-documents'
  and exists (
    select 1 from public.inventory_documents d
    where d.id::text = (storage.foldername(name))[1]
  )
);

drop policy if exists "inventory_documents_storage_insert" on storage.objects;
create policy "inventory_documents_storage_insert"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'inventory-documents'
  and exists (
    select 1 from public.inventory_documents d
    where d.id::text = (storage.foldername(name))[1]
  )
);

drop policy if exists "inventory_documents_storage_update" on storage.objects;
create policy "inventory_documents_storage_update"
on storage.objects for update to authenticated
using (
  bucket_id = 'inventory-documents'
  and exists (
    select 1 from public.inventory_documents d
    where d.id::text = (storage.foldername(name))[1]
  )
)
with check (
  bucket_id = 'inventory-documents'
  and exists (
    select 1 from public.inventory_documents d
    where d.id::text = (storage.foldername(name))[1]
  )
);

drop policy if exists "inventory_documents_storage_delete" on storage.objects;
create policy "inventory_documents_storage_delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'inventory-documents'
  and exists (
    select 1 from public.inventory_documents d
    where d.id::text = (storage.foldername(name))[1]
  )
);
