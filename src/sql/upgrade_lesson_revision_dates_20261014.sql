alter table public.lessons
  add column if not exists revision_start_date date;
