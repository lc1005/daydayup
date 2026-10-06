-- Journal quotidien privé par utilisateur.
create table if not exists public.diary_entries (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date date not null,
  content text not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique (user_id, entry_date)
);

alter table public.diary_entries enable row level security;

create index if not exists diary_entries_user_date_idx
  on public.diary_entries(user_id, entry_date);

drop policy if exists "Users manage own diary entries" on public.diary_entries;
create policy "Users manage own diary entries"
  on public.diary_entries for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.set_diary_entry_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists diary_entries_updated_at on public.diary_entries;
create trigger diary_entries_updated_at
before update on public.diary_entries
for each row execute function public.set_diary_entry_updated_at();
