create table public.login_lockout_rate_limits (
  source_hash text primary key check (source_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  event_count integer not null default 0
);

alter table public.login_lockout_rate_limits enable row level security;
revoke all on public.login_lockout_rate_limits from public, anon, authenticated;

create or replace function public.ingest_login_lockout(p_source_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_count integer;
begin
  if p_source_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid source identifier.';
  end if;

  delete from public.login_lockout_rate_limits
  where window_started_at < now() - interval '24 hours';

  insert into public.login_lockout_rate_limits (
    source_hash, window_started_at, event_count
  ) values (
    p_source_hash, now(), 1
  )
  on conflict (source_hash) do update
  set window_started_at = case
        when public.login_lockout_rate_limits.window_started_at < now() - interval '1 hour'
          then now()
        else public.login_lockout_rate_limits.window_started_at
      end,
      event_count = case
        when public.login_lockout_rate_limits.window_started_at < now() - interval '1 hour'
          then 1
        else public.login_lockout_rate_limits.event_count + 1
      end
  returning event_count into v_event_count;

  if v_event_count > 20 then
    return false;
  end if;

  insert into public.security_events (event_type, severity, details)
  values (
    'login_lockout',
    'high',
    jsonb_build_object(
      'source', 'login',
      'failed_attempt_threshold', 5,
      'reporting_window', 'one hour'
    )
  );
  return true;
end;
$$;

revoke execute on function public.ingest_login_lockout(text) from public, anon, authenticated;
grant execute on function public.ingest_login_lockout(text) to service_role;
