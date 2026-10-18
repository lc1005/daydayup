-- Catalogue public de fichiers, modifiable uniquement par les utilisateurs connectés.
create table if not exists public.download_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (
    name = btrim(name)
    and name <> ''
    and name not in ('.', '..')
    and position('/' in name) = 0
  ),
  parent_id uuid references public.download_folders(id) on delete restrict,
  created_at timestamptz not null default now()
);

create unique index if not exists download_folders_parent_name_idx
  on public.download_folders (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table if not exists public.download_files (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  folder_id uuid references public.download_folders(id) on delete restrict,
  content_type text not null default 'application/octet-stream',
  size_bytes bigint not null check (size_bytes >= 0 and size_bytes <= 52428800),
  created_at timestamptz not null default now()
);

create index if not exists download_files_folder_name_idx
  on public.download_files(folder_id, name);

alter table public.download_folders enable row level security;
alter table public.download_files enable row level security;

drop policy if exists "Anyone can read download folders" on public.download_folders;
create policy "Anyone can read download folders"
  on public.download_folders for select to anon, authenticated
  using (true);
drop policy if exists "Authenticated users manage download folders" on public.download_folders;
create policy "Authenticated users manage download folders"
  on public.download_folders for all to authenticated
  using (true) with check (true);

drop policy if exists "Anyone can read download files" on public.download_files;
create policy "Anyone can read download files"
  on public.download_files for select to anon, authenticated
  using (true);
drop policy if exists "Authenticated users manage download files" on public.download_files;
create policy "Authenticated users manage download files"
  on public.download_files for all to authenticated
  using (true) with check (true);

grant select on public.download_folders, public.download_files to anon, authenticated;
grant insert, delete on public.download_folders, public.download_files to authenticated;
grant update (name) on public.download_folders to authenticated;
grant update (folder_id) on public.download_files to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('daydayup-downloads', 'daydayup-downloads', true, 52428800, null)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can list downloaded files" on storage.objects;
create policy "Anyone can list downloaded files"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'daydayup-downloads');
drop policy if exists "Authenticated users upload downloaded files" on storage.objects;
create policy "Authenticated users upload downloaded files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'daydayup-downloads'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );
drop policy if exists "Authenticated users delete downloaded files" on storage.objects;
create policy "Authenticated users delete downloaded files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'daydayup-downloads');
