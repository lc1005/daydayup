create table mistakes (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  category text not null,       -- ortho, grammaire, vocabulaire, math, geom
  sub_category text not null,   -- 具体小类
  question text not null,       -- 错题内容
  answer text not null,         -- 答案与解析
  notes text                    -- 备注/关键词
);

-- 开启行级安全策略（允许公开匿名读写，方便单人/轻量使用）
alter table mistakes enable row level security;
create policy "Allow all public read/write" on mistakes for all using (true) with check (true);

-- 1. Ensure mistakes table has spaced repetition fields
alter table mistakes 
add column if not exists stage int default 0,
add column if not exists next_review_at timestamptz default now(),
add column if not exists last_reviewed_at timestamptz,
add column if not exists is_mastered boolean default false;

-- 2. English Vocab & Expressions table
create table if not exists vocab_en (
  id uuid default gen_random_uuid() primary key,
  created_at timestamptz default now() not null,
  term text not null,                -- The expression/word
  definition text not null,          -- Meaning/translation
  example text,                      -- Example sentence
  img text,                          -- Optional image for the vocabulary item
  category text default 'vocab',     -- 'expression' or 'vocab'
  stage int default 0,
  next_review_at timestamptz default now(),
  last_reviewed_at timestamptz,
  is_mastered boolean default false
);

-- 3. French Vocab & Expressions table
create table if not exists vocab_fr (
  id uuid default gen_random_uuid() primary key,
  created_at timestamptz default now() not null,
  term text not null,
  definition text not null,
  example text,
  img text,                          -- Optional image for the vocabulary item
  category text default 'vocab',
  stage int default 0,
  next_review_at timestamptz default now(),
  last_reviewed_at timestamptz,
  is_mastered boolean default false
);

-- Enable RLS for all
alter table vocab_en enable row level security;
alter table vocab_fr enable row level security;
create policy "Allow all vocab_en" on vocab_en for all using (true) with check (true);
create policy "Allow all vocab_fr" on vocab_fr for all using (true) with check (true);

-- 4. Lessons and exercises
create table if not exists public.lessons (
  id uuid default gen_random_uuid() primary key,
  created_at timestamptz default now() not null,
  category text not null,
  sub_category text not null,
  lesson text not null,
  exercise text not null,
  notes text,
  revision_start_date date,
  stage int default 0 not null,
  next_review_at timestamptz default now() not null,
  last_reviewed_at timestamptz,
  is_mastered boolean default false not null
);

alter table public.lessons enable row level security;
create policy "Allow all public lessons" on public.lessons for all using (true) with check (true);



create or replace view all_reviews_due as
  select 
    id::text,
    'mistakes' as source_table,
    category as tag,
    question as prompt,
    answer as solution,
    notes as context,
    stage,
    next_review_at
  from mistakes
  where is_mastered = false and next_review_at <= now()

  union all

  select 
    id::text,
    'vocab_en' as source_table,
    concat('EN: ', category) as tag,
    term as prompt,
    definition as solution,
    example as context,
    img,
    stage,
    next_review_at
  from vocab_en
  where is_mastered = false and next_review_at <= now()

  union all

  select 
    id::text,
    'vocab_fr' as source_table,
    concat('FR: ', category) as tag,
    term as prompt,
    definition as solution,
    example as context,
    img,
    stage,
    next_review_at
  from vocab_fr
  where is_mastered = false and next_review_at <= now();



  create table if not exists public.conjugations (
  -- Primary Key & Timestamps
  id bigint generated always as identity primary key,
  created_at timestamp with time zone default now() not null,

  -- Verb Metadata
  verb text not null,                       -- Renamed from 'term' (e.g., 'aller', 'conduire')
  mood text not null,                       -- Renamed from 'mode' (e.g., 'indicatif', 'subjonctif')
  tense text not null,                      -- Renamed from 'temp' (e.g., 'présent', 'passé simple')
  person text,                              -- e.g., '1s', '2s', '3p' (nullable for infinitif/participe)
  conjugation text not null,                -- Corrected spelling (e.g., 'conduisons')
  notes text,

  -- Spaced Repetition (SRS) State
  stage smallint default 0 not null,        -- Current review box/level (0 to N)
  next_review_at timestamp with time zone default now() not null,
  last_reviewed_at timestamp with time zone,
  is_mastered boolean default false not null,
  is_learning boolean default false not null,

  -- Optional SRS tracking metrics
  ease_factor numeric(3, 2) default 2.50 not null,
  interval_days integer default 0 not null
);

-- Performance Indexes

create index idx_conjugations_lookup
  on public.conjugations (verb, mood, tense);

-- Read-only public access for the conjugation catalogue
alter table public.conjugations enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'conjugations'
      and policyname = 'Allow public conjugation reads'
  ) then
    create policy "Allow public conjugation reads"
      on public.conjugations
      for select
      using (true);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'conjugations'
      and policyname = 'Allow public conjugation updates'
  ) then
    create policy "Allow public conjugation updates"
      on public.conjugations
      for update
      using (true)
      with check (true);
  end if;
end
$$;

create or replace view all_reviews_due as
  select id::text, 'mistakes' as source_table, category as tag, question as prompt, answer as solution, notes as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from mistakes where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_en' as source_table, concat('EN: ', category) as tag, term as prompt, definition as solution, example as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from vocab_en where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_fr' as source_table, concat('FR: ', category) as tag, term as prompt, definition as solution, example as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from vocab_fr where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'lessons' as source_table, concat(category, ' : ', sub_category) as tag, lesson as prompt, exercise as solution, notes as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from lessons where is_mastered = false and next_review_at <= now()
  union all
  select min(id)::text, 'conjugations' as source_table, concat('Conjugaison : ', verb) as tag,
    concat(verb, ' · ', mood, ' · ', tense) as prompt,
    string_agg(concat(case person when '1s' then 'je' when '2s' then 'tu' when '3s' then 'il / elle' when '1p' then 'nous' when '2p' then 'vous' when '3p' then 'ils / elles' else '' end, case when person is not null then ' ' else '' end, conjugation), ' · ' order by id) as solution,
    string_agg(notes, ' · ' order by id) filter (where notes is not null) as context,
    min(stage) as stage, min(next_review_at) as next_review_at, verb, mood, tense
  from conjugations
  where is_learning = true and is_mastered = false and next_review_at <= now()
  group by verb, mood, tense;

  -- ==========================================
-- 1. 创建 vocab_cn 表并开启 RLS 权限
-- ==========================================
CREATE TABLE IF NOT EXISTS vocab_cn (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at timestamptz DEFAULT now() NOT NULL,
  term text NOT NULL,
  definition text NOT NULL,
  example text,
  img text,                          -- 新增的图片列
  category text DEFAULT 'vocab',
  stage int DEFAULT 0,
  next_review_at timestamptz DEFAULT now(),
  last_reviewed_at timestamptz,
  is_mastered boolean DEFAULT false
);

ALTER TABLE vocab_cn ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all vocab_cn" ON vocab_cn FOR ALL USING (true) WITH CHECK (true);

-- ==========================================
-- 2. 更新 all_reviews_due 视图，加入 vocab_cn
-- ==========================================
CREATE OR REPLACE VIEW all_reviews_due AS
  SELECT id::text, 'mistakes' AS source_table, category AS tag, question AS prompt, answer AS solution, notes AS context, stage, next_review_at, null::text AS verb, null::text AS mood, null::text AS tense
  FROM mistakes WHERE is_mastered = false AND next_review_at <= now()
  UNION ALL
  SELECT id::text, 'vocab_en' AS source_table, concat('EN: ', category) AS tag, term AS prompt, definition AS solution, example AS context, img, stage, next_review_at, null::text AS verb, null::text AS mood, null::text AS tense
  FROM vocab_en WHERE is_mastered = false AND next_review_at <= now()
  UNION ALL
  SELECT id::text, 'vocab_fr' AS source_table, concat('FR: ', category) AS tag, term AS prompt, definition AS solution, example AS context, img, stage, next_review_at, null::text AS verb, null::text AS mood, null::text AS tense
  FROM vocab_fr WHERE is_mastered = false AND next_review_at <= now()
  UNION ALL
  SELECT id::text, 'vocab_cn' AS source_table, concat('CN: ', category) AS tag, term AS prompt, definition AS solution, example AS context, stage, next_review_at, null::text AS verb, null::text AS mood, null::text AS tense
  FROM vocab_cn WHERE is_mastered = false AND next_review_at <= now()
  UNION ALL
  SELECT id::text, 'lessons' AS source_table, concat(category, ' : ', sub_category) AS tag, lesson AS prompt, exercise AS solution, notes AS context, stage, next_review_at, null::text AS verb, null::text AS mood, null::text AS tense
  FROM lessons WHERE is_mastered = false AND next_review_at <= now()
  UNION ALL
  SELECT min(id)::text, 'conjugations' AS source_table, concat('Conjugaison : ', verb) AS tag,
    concat(verb, ' · ', mood, ' · ', tense) AS prompt,
    string_agg(concat(case person when '1s' then 'je' when '2s' then 'tu' when '3s' then 'il / elle' when '1p' then 'nous' when '2p' then 'vous' when '3p' then 'ils / elles' else '' end, case when person is not null then ' ' else '' end, conjugation), ' · ' order by id) AS solution,
    string_agg(notes, ' · ' order by id) filter (where notes is not null) AS context,
    min(stage) AS stage, min(next_review_at) AS next_review_at, verb, mood, tense
  FROM conjugations
  WHERE is_learning = true AND is_mastered = false AND next_review_at <= now()
  GROUP BY verb, mood, tense;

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
