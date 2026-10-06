-- Private family reward balances, reward catalogue, and atomic redemption.
create table if not exists public.family_reward_kids (
  kid text primary key check (kid in ('Edwin', 'Aimie')),
  points_balance integer not null default 0 check (points_balance >= 0),
  updated_at timestamptz not null default now()
);

insert into public.family_reward_kids (kid)
values ('Edwin'), ('Aimie')
on conflict (kid) do nothing;

create table if not exists public.family_rewards (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  description text,
  cost_points integer not null check (cost_points > 0),
  kid_scope text not null check (kid_scope in ('Edwin', 'Aimie', 'both')),
  image_url text,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.family_reward_purchases (
  id uuid primary key default gen_random_uuid(),
  reward_id uuid not null references public.family_rewards(id),
  reward_title text not null,
  kid text not null references public.family_reward_kids(kid),
  cost_points integer not null check (cost_points > 0),
  purchased_by uuid not null references auth.users(id),
  purchased_at timestamptz not null default now()
);

create table if not exists public.family_reward_points_ledger (
  id uuid primary key default gen_random_uuid(),
  kid text not null references public.family_reward_kids(kid),
  points_delta integer not null check (points_delta <> 0),
  reason text not null check (char_length(reason) between 1 and 240),
  purchase_id uuid references public.family_reward_purchases(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.family_reward_admin_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists family_rewards_active_idx on public.family_rewards(is_active, created_at desc);
create index if not exists family_reward_purchases_kid_idx on public.family_reward_purchases(kid, purchased_at desc);
create index if not exists family_reward_ledger_kid_idx on public.family_reward_points_ledger(kid, created_at desc);

alter table public.family_reward_kids enable row level security;
alter table public.family_rewards enable row level security;
alter table public.family_reward_purchases enable row level security;
alter table public.family_reward_points_ledger enable row level security;
alter table public.family_reward_admin_attempts enable row level security;

drop policy if exists "Service role manages family reward kids" on public.family_reward_kids;
drop policy if exists "Service role manages family rewards" on public.family_rewards;
drop policy if exists "Service role manages family reward purchases" on public.family_reward_purchases;
drop policy if exists "Service role manages family reward ledger" on public.family_reward_points_ledger;
drop policy if exists "Service role manages family reward admin attempts" on public.family_reward_admin_attempts;

create policy "Service role manages family reward kids"
  on public.family_reward_kids for all to service_role using (true) with check (true);
create policy "Service role manages family rewards"
  on public.family_rewards for all to service_role using (true) with check (true);
create policy "Service role manages family reward purchases"
  on public.family_reward_purchases for all to service_role using (true) with check (true);
create policy "Service role manages family reward ledger"
  on public.family_reward_points_ledger for all to service_role using (true) with check (true);
create policy "Service role manages family reward admin attempts"
  on public.family_reward_admin_attempts for all to service_role using (true) with check (true);

grant all on public.family_reward_kids to service_role;
grant all on public.family_rewards to service_role;
grant all on public.family_reward_purchases to service_role;
grant all on public.family_reward_points_ledger to service_role;
grant all on public.family_reward_admin_attempts to service_role;

create or replace function public.add_family_reward_points(
  p_kid text,
  p_points integer,
  p_reason text,
  p_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_balance integer;
begin
  if p_points < 1 or p_points > 10000 then
    raise exception 'Points must be between 1 and 10000.';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 1 or char_length(p_reason) > 240 then
    raise exception 'A reason of at most 240 characters is required.';
  end if;
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'A valid authenticated user is required.';
  end if;

  update public.family_reward_kids
  set points_balance = points_balance + p_points, updated_at = now()
  where kid = p_kid
  returning points_balance into new_balance;

  if new_balance is null then
    raise exception 'Unknown child.';
  end if;

  insert into public.family_reward_points_ledger (kid, points_delta, reason, created_by)
  values (p_kid, p_points, trim(p_reason), p_user_id);

  return new_balance;
end;
$$;

create or replace function public.redeem_family_reward(
  p_reward_id uuid,
  p_kid text,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_reward public.family_rewards%rowtype;
  new_balance integer;
  new_purchase_id uuid;
begin
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'A valid authenticated user is required.';
  end if;

  perform 1
  from public.family_reward_kids
  where kid = p_kid
  for update;
  if not found then
    raise exception 'Unknown child.';
  end if;

  select * into selected_reward
  from public.family_rewards
  where id = p_reward_id and is_active = true
  for update;
  if not found then
    raise exception 'This reward is no longer available.';
  end if;
  if selected_reward.kid_scope not in (p_kid, 'both') then
    raise exception 'This reward is not available for this child.';
  end if;

  update public.family_reward_kids
  set points_balance = points_balance - selected_reward.cost_points, updated_at = now()
  where kid = p_kid and points_balance >= selected_reward.cost_points
  returning points_balance into new_balance;
  if new_balance is null then
    raise exception 'Not enough points.';
  end if;

  insert into public.family_reward_purchases (reward_id, reward_title, kid, cost_points, purchased_by)
  values (selected_reward.id, selected_reward.title, p_kid, selected_reward.cost_points, p_user_id)
  returning id into new_purchase_id;

  insert into public.family_reward_points_ledger (kid, points_delta, reason, purchase_id, created_by)
  values (
    p_kid,
    -selected_reward.cost_points,
    'Récompense : ' || selected_reward.title,
    new_purchase_id,
    p_user_id
  );

  return jsonb_build_object('purchase_id', new_purchase_id, 'points_balance', new_balance);
end;
$$;

create or replace function public.family_rewards_admin_locked(p_user_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select coalesce(
    (select locked_until > now() from public.family_reward_admin_attempts where user_id = p_user_id),
    false
  );
$$;

create or replace function public.record_family_rewards_admin_attempt(p_user_id uuid, p_success boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt public.family_reward_admin_attempts%rowtype;
begin
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'A valid authenticated user is required.';
  end if;
  if p_success then
    delete from public.family_reward_admin_attempts where user_id = p_user_id;
    return false;
  end if;

  insert into public.family_reward_admin_attempts (user_id, failed_attempts)
  values (p_user_id, 1)
  on conflict (user_id) do update
  set failed_attempts = case
        when public.family_reward_admin_attempts.locked_until is not null
          and public.family_reward_admin_attempts.locked_until <= now() then 1
        else public.family_reward_admin_attempts.failed_attempts + 1
      end,
      locked_until = case
        when public.family_reward_admin_attempts.locked_until is not null
          and public.family_reward_admin_attempts.locked_until <= now() then null
        when public.family_reward_admin_attempts.failed_attempts + 1 >= 5 then now() + interval '15 minutes'
        else null
      end,
      updated_at = now()
  returning * into attempt;

  return attempt.locked_until > now();
end;
$$;

revoke all on function public.add_family_reward_points(text, integer, text, uuid) from public, anon, authenticated;
revoke all on function public.redeem_family_reward(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.family_rewards_admin_locked(uuid) from public, anon, authenticated;
revoke all on function public.record_family_rewards_admin_attempt(uuid, boolean) from public, anon, authenticated;
grant execute on function public.add_family_reward_points(text, integer, text, uuid) to service_role;
grant execute on function public.redeem_family_reward(uuid, text, uuid) to service_role;
grant execute on function public.family_rewards_admin_locked(uuid) to service_role;
grant execute on function public.record_family_rewards_admin_attempt(uuid, boolean) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-reward-images', 'family-reward-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
