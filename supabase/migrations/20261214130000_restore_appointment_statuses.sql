create or replace function public.validate_appointment_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('app.restore_appointments', true) = 'on'
    and public.is_admin() then
    if new.status = 'cancelled' then
      if new.cancelled_by is null or new.cancelled_at is null then
        raise exception 'Restored cancelled appointments need cancellation details.';
      end if;
    elsif new.cancelled_by is not null or new.cancelled_at is not null then
      raise exception 'Only cancelled appointments may have cancellation details.';
    end if;
  elsif new.cancelled_by is not null or new.cancelled_at is not null then
    raise exception 'New appointments cannot have cancellation details.';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = new.doctor_id and role = 'doctor'
  ) then
    raise exception 'Choose an active doctor for this appointment.';
  end if;
  return new;
end;
$$;

create or replace function public.validate_appointment_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.restore_appointments', true) = 'on'
    and public.is_admin() then
    if new.status = 'cancelled' then
      if new.cancelled_by is null or new.cancelled_at is null then
        raise exception 'Restored cancelled appointments need cancellation details.';
      end if;
    elsif new.cancelled_by is not null or new.cancelled_at is not null then
      raise exception 'Only cancelled appointments may have cancellation details.';
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if public.is_admin() then
      if not (
        (old.status = 'pending' and new.status in ('confirmed', 'cancelled'))
        or (old.status = 'confirmed' and new.status in ('completed', 'cancelled'))
      ) then
        raise exception 'Invalid appointment status transition.';
      end if;
      if new.status = 'cancelled' and new.cancelled_by <> 'admin' then
        raise exception 'Administrator cancellations must identify the administrator.';
      end if;
    elsif auth.uid() = old.patient_id then
      if new.status <> 'cancelled'
        or old.status not in ('pending', 'confirmed')
        or new.cancelled_by <> 'patient' then
        raise exception 'Patients may only cancel pending or confirmed appointments.';
      end if;
    elsif auth.uid() = old.doctor_id and public.is_doctor() then
      if not (
        (old.status = 'pending' and new.status in ('confirmed', 'cancelled'))
        or (old.status = 'confirmed' and new.status in ('completed', 'cancelled'))
      ) then
        raise exception 'Invalid appointment status transition.';
      end if;
      if new.status = 'cancelled' and new.cancelled_by <> 'doctor' then
        raise exception 'Doctor cancellations must identify the doctor.';
      end if;
    else
      raise exception 'You are not allowed to update this appointment.';
    end if;
  elsif new.cancelled_by is distinct from old.cancelled_by
    or new.cancelled_at is distinct from old.cancelled_at then
    raise exception 'Cancellation details cannot be changed independently.';
  end if;

  if new.status = 'cancelled' then
    if new.cancelled_by is null then
      raise exception 'Cancelled appointments must identify who cancelled them.';
    end if;
    if old.status is distinct from 'cancelled' then
      new.cancelled_at = now();
    end if;
  elsif new.cancelled_by is not null or new.cancelled_at is not null then
    raise exception 'Only cancelled appointments may have cancellation details.';
  end if;
  return new;
end;
$$;

create or replace function public.admin_restore_appointments(p_appointments jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restored_count integer;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can restore appointments.';
  end if;
  if p_appointments is null or jsonb_typeof(p_appointments) <> 'array' then
    raise exception 'The appointment backup must be a JSON array.';
  end if;
  if jsonb_array_length(p_appointments) = 0 then
    raise exception 'The appointment backup is empty.';
  end if;

  perform set_config('app.restore_appointments', 'on', true);

  insert into public.appointments (
    id,
    patient_id,
    patient_name,
    patient_profile_photo,
    patient_email,
    patient_phone,
    doctor_id,
    doctor_name,
    service_id,
    service,
    date_label,
    date_iso,
    time_slot,
    notes,
    status,
    cancelled_by,
    cancelled_at,
    created_at
  )
  select
    restored.id,
    restored.patient_id,
    restored.patient_name,
    restored.patient_profile_photo,
    restored.patient_email,
    restored.patient_phone,
    restored.doctor_id,
    restored.doctor_name,
    restored.service_id,
    restored.service,
    restored.date_label,
    restored.date_iso,
    restored.time_slot,
    restored.notes,
    restored.status,
    restored.cancelled_by,
    restored.cancelled_at,
    coalesce(restored.created_at, now())
  from jsonb_to_recordset(p_appointments) as restored(
    id uuid,
    patient_id uuid,
    patient_name text,
    patient_profile_photo text,
    patient_email text,
    patient_phone text,
    doctor_id uuid,
    doctor_name text,
    service_id text,
    service text,
    date_label text,
    date_iso date,
    time_slot text,
    notes text,
    status text,
    cancelled_by text,
    cancelled_at timestamptz,
    created_at timestamptz
  )
  on conflict (id) do update set
    patient_id = excluded.patient_id,
    patient_name = excluded.patient_name,
    patient_profile_photo = excluded.patient_profile_photo,
    patient_email = excluded.patient_email,
    patient_phone = excluded.patient_phone,
    doctor_id = excluded.doctor_id,
    doctor_name = excluded.doctor_name,
    service_id = excluded.service_id,
    service = excluded.service,
    date_label = excluded.date_label,
    date_iso = excluded.date_iso,
    time_slot = excluded.time_slot,
    notes = excluded.notes,
    status = excluded.status,
    cancelled_by = excluded.cancelled_by,
    cancelled_at = excluded.cancelled_at,
    created_at = excluded.created_at;

  get diagnostics v_restored_count = row_count;
  perform public.record_audit_event(
    'restore_appointments',
    'appointment',
    null::text,
    'success',
    jsonb_build_object('restored_count', v_restored_count)
  );
  return v_restored_count;
end;
$$;

revoke execute on function public.admin_restore_appointments(jsonb) from public, anon;
grant execute on function public.admin_restore_appointments(jsonb) to authenticated;
