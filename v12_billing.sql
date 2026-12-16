-- v12: subscription plans, Paddle billing state and server-side plan limits.
--
-- A "company" is one auth user (the owner), exactly like every other table here (user_id).
--
-- Plans (keep in step with lib/plans.ts):
--   free      1 open site,  10 active workers, attendance only
--   pro       5 open sites, 100 active workers, + wages/payments, expenses & materials, reports
--   business  unlimited, + exports, multiple supervisors
--
-- How limits work
--   * Counted: sites whose status is not 'completed', employees whose status is 'active'.
--   * Adding (or re-opening / re-activating) above the limit is refused.
--   * When a company is above its limit (downgrade, failed payment, pilot ended), the oldest
--     N sites / workers stay writable and the rest become read-only. Nothing is deleted.
--     Closing a site or deactivating a worker is always allowed, so they can get back under.
--   * Features the plan doesn't include (payments, expenses, materials) are read-only:
--     existing rows stay visible, inserts and edits are refused.
--   * DELETE is never blocked: removing your own records is always your choice.
--   * Refusals raise SQLSTATE P0001 with hint 'plan_limit:<kind>:<plan>'; the app turns that
--     into the "limit reached / Upgrade" dialog.
--
-- Effective plan = the best of: an active/trialing Paddle subscription, an unexpired pilot
-- (Pro), and an unexpired complimentary plan set by us. past_due, paused and canceled
-- subscriptions count as Free.

-- 1. Billing state ---------------------------------------------------------------------------

create table if not exists public.company_billing (
  user_id uuid primary key references auth.users on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  status text not null default 'none'
    check (status in ('none', 'active', 'trialing', 'past_due', 'paused', 'canceled')),
  billing_interval text check (billing_interval in ('month', 'year')),
  paddle_customer_id text,
  paddle_subscription_id text unique,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  pilot_started_at timestamptz,
  pilot_ends_at timestamptz,
  comp_plan text check (comp_plan in ('pro', 'business')),
  comp_ends_at timestamptz,  -- null = no end date
  comp_note text,
  paddle_event_at timestamptz, -- occurred_at of the last applied webhook, to ignore stale events
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.company_billing enable row level security;

-- Users may read their own billing row. There are deliberately no insert/update/delete
-- policies: only the service role (Paddle webhook, billing API routes) writes here.
drop policy if exists "Users can view their own billing" on public.company_billing;
create policy "Users can view their own billing" on public.company_billing
  for select using (auth.uid() = user_id);

create or replace function public.handle_new_user_billing()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.company_billing (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created_billing on auth.users;
create trigger on_auth_user_created_billing
  after insert on auth.users
  for each row execute procedure public.handle_new_user_billing();

-- Existing accounts that already have sites or workers were promised "free during early
-- access, all features". Keep them on everything (complimentary Business, no end date) so
-- nothing breaks the day this ships. Change or end this per account later, e.g.:
--   update company_billing set comp_ends_at = '2027-03-31' where user_id = '...';
insert into public.company_billing (user_id, comp_plan, comp_note)
select u.id, 'business', 'Early-access account: all features kept when plans launched'
from auth.users u
where exists (select 1 from public.sites s where s.user_id = u.id)
   or exists (select 1 from public.employees e where e.user_id = u.id)
on conflict (user_id) do nothing;

insert into public.company_billing (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- Limit counting relies on status always being set.
update public.sites set status = 'active' where status is null;
update public.employees set status = 'active' where status is null;
alter table public.sites alter column status set not null;
alter table public.employees alter column status set not null;

-- 2. Plan rules ------------------------------------------------------------------------------

create or replace function public.plan_rank(p_plan text)
returns integer language sql immutable as $$
  select case p_plan when 'business' then 2 when 'pro' then 1 else 0 end;
$$;

create or replace function public.plan_from_rank(p_rank integer)
returns text language sql immutable as $$
  select case p_rank when 2 then 'business' when 1 then 'pro' else 'free' end;
$$;

-- null = unlimited
create or replace function public.plan_limit(p_plan text, p_kind text)
returns integer language sql immutable as $$
  select case p_kind
    when 'sites'   then case p_plan when 'free' then 1  when 'pro' then 5   else null end
    when 'workers' then case p_plan when 'free' then 10 when 'pro' then 100 else null end
  end;
$$;

create or replace function public.plan_has_feature(p_plan text, p_feature text)
returns boolean language sql immutable as $$
  select case p_feature
    when 'attendance'  then true
    when 'wages'       then p_plan in ('pro', 'business')
    when 'expenses'    then p_plan in ('pro', 'business')
    when 'reports'     then p_plan in ('pro', 'business')
    when 'exports'     then p_plan = 'business'
    when 'supervisors' then p_plan = 'business'
    else false
  end;
$$;

create or replace function public.effective_plan(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select plan_from_rank(greatest(
      case when b.comp_plan is not null and (b.comp_ends_at is null or b.comp_ends_at > now())
           then plan_rank(b.comp_plan) else 0 end,
      case when b.pilot_ends_at is not null and b.pilot_ends_at > now()
           then plan_rank('pro') else 0 end,
      case when b.status in ('active', 'trialing')
           then plan_rank(b.plan) else 0 end
    ))
    from company_billing b
    where b.user_id = p_user
  ), 'free');
$$;

create or replace function public.raise_plan_limit(p_kind text, p_plan text, p_message text)
returns void language plpgsql as $$
begin
  raise exception using
    errcode = 'P0001',
    message = p_message,
    hint = 'plan_limit:' || p_kind || ':' || p_plan;
end $$;

-- Can rows tied to this site be added or edited under the company's current plan?
create or replace function public.site_is_writable(p_site uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid; v_status text; v_created timestamptz; v_limit integer; v_count integer;
begin
  if p_site is null then return true; end if;
  select user_id, status, created_at into v_user, v_status, v_created from sites where id = p_site;
  if not found then return true; end if; -- the foreign key reports a missing site
  v_limit := plan_limit(effective_plan(v_user), 'sites');
  if v_limit is null then return true; end if;

  if v_status = 'completed' then
    -- Closed sites are history: editable while the company is within its site limit.
    select count(*) into v_count from sites where user_id = v_user and status <> 'completed';
    return v_count <= v_limit;
  end if;

  -- Open sites: the oldest N stay writable.
  select count(*) into v_count from sites
  where user_id = v_user and status <> 'completed' and (created_at, id) <= (v_created, p_site);
  return v_count <= v_limit;
end $$;

-- Can rows tied to this worker be added or edited under the company's current plan?
create or replace function public.employee_is_writable(p_employee uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid; v_status text; v_created timestamptz; v_limit integer; v_count integer;
begin
  if p_employee is null then return true; end if;
  select user_id, status, created_at into v_user, v_status, v_created from employees where id = p_employee;
  if not found then return true; end if;
  v_limit := plan_limit(effective_plan(v_user), 'workers');
  if v_limit is null then return true; end if;

  if v_status <> 'active' then
    select count(*) into v_count from employees where user_id = v_user and status = 'active';
    return v_count <= v_limit;
  end if;

  select count(*) into v_count from employees
  where user_id = v_user and status = 'active' and (created_at, id) <= (v_created, p_employee);
  return v_count <= v_limit;
end $$;

-- 3. Enforcement triggers --------------------------------------------------------------------

create or replace function public.enforce_site_limits()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan text; v_limit integer; v_open integer;
begin
  v_plan := effective_plan(new.user_id);
  v_limit := plan_limit(v_plan, 'sites');
  if v_limit is null then return new; end if;

  -- Serialise limit checks per company so two tabs can't both add the last allowed site.
  perform pg_advisory_xact_lock(hashtext('plan_sites:' || new.user_id::text));

  if tg_op = 'INSERT' or (old.status = 'completed' and new.status <> 'completed') then
    if new.status <> 'completed' then
      select count(*) into v_open from sites
      where user_id = new.user_id and status <> 'completed' and id <> new.id;
      if v_open >= v_limit then
        perform raise_plan_limit('sites', v_plan, format(
          'Your %s plan includes %s open site%s. Upgrade to add more, or mark a site as completed.',
          initcap(v_plan), v_limit, case when v_limit = 1 then '' else 's' end));
      end if;
    end if;
    return new;
  end if;

  -- Closing a site is always allowed (it is how a company gets back under its limit).
  if new.status = 'completed' then return new; end if;

  if not site_is_writable(old.id) then
    perform raise_plan_limit('sites', v_plan, format(
      'This site is above the %s open-site limit of your %s plan, so it is read-only. Upgrade to edit it.',
      v_limit, initcap(v_plan)));
  end if;
  return new;
end $$;

drop trigger if exists enforce_site_limits on public.sites;
create trigger enforce_site_limits
  before insert or update on public.sites
  for each row execute procedure public.enforce_site_limits();

create or replace function public.enforce_employee_limits()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan text; v_limit integer; v_active integer;
begin
  v_plan := effective_plan(new.user_id);
  v_limit := plan_limit(v_plan, 'workers');
  if v_limit is null then return new; end if;

  perform pg_advisory_xact_lock(hashtext('plan_workers:' || new.user_id::text));

  if tg_op = 'INSERT' or (old.status <> 'active' and new.status = 'active') then
    if new.status = 'active' then
      select count(*) into v_active from employees
      where user_id = new.user_id and status = 'active' and id <> new.id;
      if v_active >= v_limit then
        perform raise_plan_limit('workers', v_plan, format(
          'Your %s plan includes %s active workers. Upgrade to add more, or mark a worker as inactive.',
          initcap(v_plan), v_limit));
      end if;
    end if;
    return new;
  end if;

  -- Deactivating a worker is always allowed.
  if new.status <> 'active' then return new; end if;

  if not employee_is_writable(old.id) then
    perform raise_plan_limit('workers', v_plan, format(
      'This worker is above the %s active-worker limit of your %s plan, so their record is read-only. Upgrade to edit it.',
      v_limit, initcap(v_plan)));
  end if;
  return new;
end $$;

drop trigger if exists enforce_employee_limits on public.employees;
create trigger enforce_employee_limits
  before insert or update on public.employees
  for each row execute procedure public.enforce_employee_limits();

create or replace function public.enforce_attendance_limits()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan text;
begin
  v_plan := effective_plan(new.user_id);

  if not employee_is_writable(new.employee_id)
     or (tg_op = 'UPDATE' and old.employee_id <> new.employee_id and not employee_is_writable(old.employee_id)) then
    perform raise_plan_limit('workers', v_plan, format(
      'This worker is above the active-worker limit of your %s plan, so their attendance is read-only. Upgrade to record it.',
      initcap(v_plan)));
  end if;

  if not site_is_writable(new.site_id)
     or (tg_op = 'UPDATE' and old.site_id is distinct from new.site_id and not site_is_writable(old.site_id)) then
    perform raise_plan_limit('sites', v_plan, format(
      'This site is above the open-site limit of your %s plan, so its attendance is read-only. Upgrade to record it.',
      initcap(v_plan)));
  end if;

  return new;
end $$;

drop trigger if exists enforce_attendance_limits on public.attendance;
create trigger enforce_attendance_limits
  before insert or update on public.attendance
  for each row execute procedure public.enforce_attendance_limits();

create or replace function public.enforce_payment_limits()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan text;
begin
  v_plan := effective_plan(new.user_id);

  if not plan_has_feature(v_plan, 'wages') then
    perform raise_plan_limit('wages', v_plan, format(
      'Wages and payments are not included in your %s plan. Your existing payments stay visible. Upgrade to Pro to add or edit them.',
      initcap(v_plan)));
  end if;

  if not employee_is_writable(new.employee_id) then
    perform raise_plan_limit('workers', v_plan, format(
      'This worker is above the active-worker limit of your %s plan, so their payments are read-only. Upgrade to record them.',
      initcap(v_plan)));
  end if;

  return new;
end $$;

drop trigger if exists enforce_payment_limits on public.payments;
create trigger enforce_payment_limits
  before insert or update on public.payments
  for each row execute procedure public.enforce_payment_limits();

-- Shared by expenses, materials and material_transactions.
create or replace function public.enforce_site_expense_limits()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plan text; v_site uuid;
begin
  v_plan := effective_plan(new.user_id);

  if not plan_has_feature(v_plan, 'expenses') then
    perform raise_plan_limit('expenses', v_plan, format(
      'Site expenses and materials are not included in your %s plan. Your existing records stay visible. Upgrade to Pro to add or edit them.',
      initcap(v_plan)));
  end if;

  if tg_table_name = 'material_transactions' then
    select site_id into v_site from materials where id = new.material_id;
  else
    v_site := new.site_id;
  end if;

  if not site_is_writable(v_site) then
    perform raise_plan_limit('sites', v_plan, format(
      'This site is above the open-site limit of your %s plan, so its records are read-only. Upgrade to edit them.',
      initcap(v_plan)));
  end if;

  return new;
end $$;

drop trigger if exists enforce_expense_limits on public.expenses;
create trigger enforce_expense_limits
  before insert or update on public.expenses
  for each row execute procedure public.enforce_site_expense_limits();

drop trigger if exists enforce_material_limits on public.materials;
create trigger enforce_material_limits
  before insert or update on public.materials
  for each row execute procedure public.enforce_site_expense_limits();

drop trigger if exists enforce_material_transaction_limits on public.material_transactions;
create trigger enforce_material_transaction_limits
  before insert or update on public.material_transactions
  for each row execute procedure public.enforce_site_expense_limits();

-- 4. What the app reads ----------------------------------------------------------------------

create or replace function public.my_entitlements()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  b company_billing;
  v_plan text;
  v_source text;
begin
  if v_user is null then return null; end if;
  select * into b from company_billing where user_id = v_user;
  v_plan := effective_plan(v_user);

  v_source := case
    when v_plan = 'free' then 'free'
    when b.status in ('active', 'trialing') and plan_rank(b.plan) = plan_rank(v_plan) then 'paid'
    when b.comp_plan is not null and (b.comp_ends_at is null or b.comp_ends_at > now())
         and plan_rank(b.comp_plan) = plan_rank(v_plan) then 'complimentary'
    else 'pilot'
  end;

  return json_build_object(
    'plan', v_plan,
    'source', v_source,
    'paidPlan', coalesce(b.plan, 'free'),
    'status', coalesce(b.status, 'none'),
    'interval', b.billing_interval,
    'currentPeriodEnd', b.current_period_end,
    'cancelAtPeriodEnd', coalesce(b.cancel_at_period_end, false),
    'pilotEndsAt', b.pilot_ends_at,
    'isPilot', b.pilot_started_at is not null,
    'hasPaddleCustomer', b.paddle_customer_id is not null,
    'hasSubscription', b.paddle_subscription_id is not null and b.status in ('active', 'trialing', 'past_due', 'paused'),
    'openSites', (select count(*) from sites where user_id = v_user and status <> 'completed'),
    'activeWorkers', (select count(*) from employees where user_id = v_user and status = 'active')
  );
end $$;

-- 5. Pilot enrolment (run from the SQL editor / service role only) ---------------------------
--   select admin_start_pilot((select id from auth.users where email = 'owner@example.com'));

create or replace function public.admin_start_pilot(p_user uuid, p_weeks integer default 4, p_max integer default 5)
returns public.company_billing language plpgsql security definer set search_path = public as $$
declare v_count integer; v_row company_billing;
begin
  select count(*) into v_count from company_billing
  where pilot_started_at is not null and user_id <> p_user;
  if v_count >= p_max then
    raise exception 'The pilot already has % companies (max %).', v_count, p_max;
  end if;

  insert into company_billing (user_id, pilot_started_at, pilot_ends_at)
  values (p_user, now(), now() + make_interval(weeks => p_weeks))
  on conflict (user_id) do update
    set pilot_started_at = coalesce(company_billing.pilot_started_at, now()),
        pilot_ends_at = now() + make_interval(weeks => p_weeks),
        updated_at = now()
  returning * into v_row;
  return v_row;
end $$;

-- 6. Who may call what -----------------------------------------------------------------------

revoke execute on function public.effective_plan(uuid) from public, anon, authenticated;
revoke execute on function public.site_is_writable(uuid) from public, anon, authenticated;
revoke execute on function public.employee_is_writable(uuid) from public, anon, authenticated;
revoke execute on function public.admin_start_pilot(uuid, integer, integer) from public, anon, authenticated;
revoke execute on function public.handle_new_user_billing() from public, anon, authenticated;
revoke execute on function public.my_entitlements() from public, anon;
grant execute on function public.my_entitlements() to authenticated;
