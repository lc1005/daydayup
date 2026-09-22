-- Add image support to all review sources and expose it consistently.
alter table public.vocab_en add column if not exists img text;
alter table public.vocab_fr add column if not exists img text;

create table if not exists public.vocab_cn (
  id uuid default gen_random_uuid() primary key,
  created_at timestamptz default now() not null,
  term text not null,
  definition text not null,
  example text,
  img text,
  category text default 'vocab',
  stage int default 0,
  next_review_at timestamptz default now(),
  last_reviewed_at timestamptz,
  is_mastered boolean default false
);

alter table public.vocab_cn enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'vocab_cn'
      and policyname = 'Allow all vocab_cn'
  ) then
    create policy "Allow all vocab_cn"
      on public.vocab_cn for all using (true) with check (true);
  end if;
end
$$;

drop view if exists public.all_reviews_due;

create view public.all_reviews_due as
  select id::text, 'mistakes' as source_table, category as tag,
    question as prompt, answer as solution, notes as context,
    null::text as img, stage, next_review_at,
    null::text as verb, null::text as mood, null::text as tense
  from public.mistakes
  where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_en' as source_table, concat('EN: ', category) as tag,
    term as prompt, definition as solution, example as context,
    img, stage, next_review_at,
    null::text as verb, null::text as mood, null::text as tense
  from public.vocab_en
  where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_fr' as source_table, concat('FR: ', category) as tag,
    term as prompt, definition as solution, example as context,
    img, stage, next_review_at,
    null::text as verb, null::text as mood, null::text as tense
  from public.vocab_fr
  where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_cn' as source_table, concat('CN: ', category) as tag,
    term as prompt, definition as solution, example as context,
    img, stage, next_review_at,
    null::text as verb, null::text as mood, null::text as tense
  from public.vocab_cn
  where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'lessons' as source_table, concat(category, ' : ', sub_category) as tag,
    lesson as prompt, exercise as solution, notes as context,
    null::text as img, stage, next_review_at,
    null::text as verb, null::text as mood, null::text as tense
  from public.lessons
  where is_mastered = false and next_review_at <= now()
  union all
  select min(id)::text, 'conjugations' as source_table, concat('Conjugaison : ', verb) as tag,
    concat(verb, ' · ', mood, ' · ', tense) as prompt,
    string_agg(concat(
      case person when '1s' then 'je' when '2s' then 'tu'
      when '3s' then 'il / elle' when '1p' then 'nous'
      when '2p' then 'vous' when '3p' then 'ils / elles' else '' end,
      case when person is not null then ' ' else '' end,
      conjugation
    ), ' · ' order by id) as solution,
    string_agg(notes, ' · ' order by id) filter (where notes is not null) as context,
    null::text as img, min(stage) as stage, min(next_review_at) as next_review_at,
    verb, mood, tense
  from public.conjugations
  where is_learning = true and is_mastered = false and next_review_at <= now()
  group by verb, mood, tense;
