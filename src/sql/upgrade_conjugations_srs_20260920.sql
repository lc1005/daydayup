alter table public.conjugations
  add column if not exists is_learning boolean default false not null;

alter table public.conjugations enable row level security;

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

drop view if exists public.all_reviews_due;

create view public.all_reviews_due as
  select id::text, 'mistakes' as source_table, category as tag, question as prompt, answer as solution, notes as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from public.mistakes where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_en' as source_table, concat('EN: ', category) as tag, term as prompt, definition as solution, example as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from public.vocab_en where is_mastered = false and next_review_at <= now()
  union all
  select id::text, 'vocab_fr' as source_table, concat('FR: ', category) as tag, term as prompt, definition as solution, example as context, stage, next_review_at, null::text as verb, null::text as mood, null::text as tense
  from public.vocab_fr where is_mastered = false and next_review_at <= now()
  union all
  select min(id)::text, 'conjugations' as source_table, concat('Conjugaison : ', verb) as tag,
    concat(verb, ' · ', mood, ' · ', tense) as prompt,
    string_agg(concat(case person when '1s' then 'je' when '2s' then 'tu' when '3s' then 'il / elle' when '1p' then 'nous' when '2p' then 'vous' when '3p' then 'ils / elles' else '' end, case when person is not null then ' ' else '' end, conjugation), ' · ' order by id) as solution,
    string_agg(notes, ' · ' order by id) filter (where notes is not null) as context,
    min(stage) as stage, min(next_review_at) as next_review_at, verb, mood, tense
  from public.conjugations
  where is_learning = true and is_mastered = false and next_review_at <= now()
  group by verb, mood, tense;
