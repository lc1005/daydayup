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

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'lessons'
      and policyname = 'Allow all public lessons'
  ) then
    create policy "Allow all public lessons"
      on public.lessons for all using (true) with check (true);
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