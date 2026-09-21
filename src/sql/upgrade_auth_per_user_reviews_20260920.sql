-- Authentification et cartes de révision privées.
-- Les anciennes lignes sans user_id resteront présentes mais ne seront plus visibles
-- tant qu'elles ne sont pas associées manuellement à un compte.

alter table public.mistakes add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();
alter table public.vocab_en add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();
alter table public.vocab_fr add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();
alter table public.lessons add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();

create index if not exists mistakes_user_id_idx on public.mistakes(user_id);
create index if not exists vocab_en_user_id_idx on public.vocab_en(user_id);
create index if not exists vocab_fr_user_id_idx on public.vocab_fr(user_id);
create index if not exists lessons_user_id_idx on public.lessons(user_id);

drop policy if exists "Allow all public read/write" on public.mistakes;
drop policy if exists "Allow all vocab_en" on public.vocab_en;
drop policy if exists "Allow all vocab_fr" on public.vocab_fr;
drop policy if exists "Allow all public lessons" on public.lessons;

drop policy if exists "Authenticated users manage own mistakes" on public.mistakes;
drop policy if exists "Authenticated users manage own vocab_en" on public.vocab_en;
drop policy if exists "Authenticated users manage own vocab_fr" on public.vocab_fr;
drop policy if exists "Authenticated users manage own lessons" on public.lessons;

create policy "Authenticated users manage own mistakes"
  on public.mistakes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Authenticated users manage own vocab_en"
  on public.vocab_en for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Authenticated users manage own vocab_fr"
  on public.vocab_fr for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Authenticated users manage own lessons"
  on public.lessons for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Le catalogue reste commun. Seul l'état d'apprentissage est individuel.
create table if not exists public.user_conjugation_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  verb text not null,
  mood text not null,
  tense text not null,
  stage smallint default 0 not null,
  next_review_at timestamptz default now() not null,
  last_reviewed_at timestamptz,
  is_mastered boolean default false not null,
  primary key (user_id, verb, mood, tense)
);

alter table public.user_conjugation_progress enable row level security;
drop policy if exists "Users manage own conjugation progress" on public.user_conjugation_progress;
create policy "Users manage own conjugation progress"
  on public.user_conjugation_progress for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create index if not exists user_conjugation_progress_due_idx
  on public.user_conjugation_progress(user_id, next_review_at)
  where is_mastered = false;

alter table public.conjugations enable row level security;
drop policy if exists "Allow public conjugation updates" on public.conjugations;

create or replace view public.all_reviews_due as
  select id::text, 'mistakes' as source_table, category as tag, question as prompt, answer as solution, notes as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from public.mistakes where user_id = auth.uid() and is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_en' as source_table, concat('EN: ', category) as tag, term as prompt, definition as solution, example as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from public.vocab_en where user_id = auth.uid() and is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_fr' as source_table, concat('FR: ', category) as tag, term as prompt, definition as solution, example as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from public.vocab_fr where user_id = auth.uid() and is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'lessons' as source_table, concat(category, ' : ', sub_category) as tag, lesson as prompt, exercise as solution, notes as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from public.lessons where user_id = auth.uid() and is_mastered = false and next_review_at <= now()
  union all
  select min(c.id)::text, 'conjugations' as source_table, concat('Conjugaison : ', p.verb) as tag,
    concat(p.verb, ' · ', p.mood, ' · ', p.tense) as prompt,
    string_agg(concat(case c.person when '1s' then 'je' when '2s' then 'tu' when '3s' then 'il / elle' when '1p' then 'nous' when '2p' then 'vous' when '3p' then 'ils / elles' else '' end, case when c.person is not null then ' ' else '' end, c.conjugation), ' · ' order by c.id) as solution,
    string_agg(c.notes, ' · ' order by c.id) filter (where c.notes is not null) as context,
    p.stage, p.next_review_at, p.verb, p.mood, p.tense
  from public.conjugations c
  join public.user_conjugation_progress p on p.verb = c.verb and p.mood = c.mood and p.tense = c.tense and p.user_id = auth.uid()
  where p.is_mastered = false and p.next_review_at <= now()
  group by p.verb, p.mood, p.tense, p.stage, p.next_review_at;
