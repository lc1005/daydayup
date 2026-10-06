-- Allow parent-authorized point deductions while preserving the ledger.
create or replace function public.remove_family_reward_points(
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
  set points_balance = points_balance - p_points, updated_at = now()
  where kid = p_kid and points_balance >= p_points
  returning points_balance into new_balance;

  if new_balance is null then
    if not exists (select 1 from public.family_reward_kids where kid = p_kid) then
      raise exception 'Unknown child.';
    end if;
    raise exception 'Not enough points.';
  end if;

  insert into public.family_reward_points_ledger (kid, points_delta, reason, created_by)
  values (p_kid, -p_points, trim(p_reason), p_user_id);

  return new_balance;
end;
$$;

revoke all on function public.remove_family_reward_points(text, integer, text, uuid) from public, anon, authenticated;
grant execute on function public.remove_family_reward_points(text, integer, text, uuid) to service_role;
