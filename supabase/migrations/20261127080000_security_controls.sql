alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('patient', 'doctor', 'staff', 'admin'));

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid() and role in ('doctor', 'staff')
  );
$$;

revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null default '',
  action text not null,
  resource_type text not null,
  resource_id text,
  result text not null default 'success',
  details jsonb not null default '{}'::jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);

create table public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  severity text not null default 'medium'
    check (severity in ('low', 'medium', 'high', 'critical')),
  details jsonb not null default '{}'::jsonb,
  acknowledged_by uuid references public.profiles(id) on delete set null,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.backup_records (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id),
  file_name text not null,
  encrypted boolean not null default true,
  record_count integer not null default 0,
  sha256 text,
  created_at timestamptz not null default now()
);

alter table public.audit_logs enable row level security;
alter table public.security_events enable row level security;
alter table public.backup_records enable row level security;

create policy "Administrators can read audit logs"
on public.audit_logs for select to authenticated
using (public.is_admin());

create policy "Users can create their own audit logs"
on public.audit_logs for insert to authenticated
with check (actor_id = auth.uid());

create policy "Administrators can manage security events"
on public.security_events for all to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Security events can be reported by authenticated users"
on public.security_events for insert to authenticated
with check (user_id = auth.uid());

create policy "Administrators can manage backup records"
on public.backup_records for all to authenticated
using (public.is_admin())
with check (public.is_admin());

create or replace function public.record_audit_event(
  p_action text,
  p_resource_type text,
  p_resource_id text default null,
  p_result text default 'success',
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_role text;
begin
  select role into v_role from public.profiles where id = auth.uid();
  insert into public.audit_logs (
    actor_id, actor_role, action, resource_type, resource_id, result, details
  ) values (
    auth.uid(), coalesce(v_role, ''), p_action, p_resource_type,
    p_resource_id, p_result, p_details
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.record_audit_event(text, text, text, text, jsonb) from public, anon;
grant execute on function public.record_audit_event(text, text, text, text, jsonb) to authenticated;

create or replace function public.report_security_event(
  p_event_type text,
  p_severity text,
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_severity not in ('low', 'medium', 'high', 'critical') then
    raise exception 'Invalid security event severity.';
  end if;
  insert into public.security_events (user_id, event_type, severity, details)
  values (auth.uid(), p_event_type, p_severity, p_details)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.report_security_event(text, text, jsonb) from public, anon;
grant execute on function public.report_security_event(text, text, jsonb) to authenticated;

create or replace function public.is_doctor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid() and role in ('doctor', 'staff')
  );
$$;

revoke execute on function public.is_doctor() from public, anon;
grant execute on function public.is_doctor() to authenticated;

create or replace function public.admin_update_doctor_profile(
  target_id uuid,
  target_role text,
  target_specialty text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only administrators can manage staff profiles.';
  end if;
  if target_role not in ('patient', 'doctor', 'staff') then
    raise exception 'The requested account role is not permitted.';
  end if;
  update public.profiles
  set role = target_role,
      specialty = case when target_role in ('doctor', 'staff') then target_specialty else null end
  where id = target_id and role in ('patient', 'doctor', 'staff');
  if not found then
    raise exception 'The account was not found or cannot be managed.';
  end if;
end;
$$;

revoke execute on function public.admin_update_doctor_profile(uuid, text, text) from public, anon;
grant execute on function public.admin_update_doctor_profile(uuid, text, text) to authenticated;
