create or replace function public.admin_delete_appointment(p_appointment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can delete appointments.';
  end if;

  delete from public.appointments
  where id = p_appointment_id
  returning status into v_status;
  if not found then
    raise exception 'Appointment not found.';
  end if;

  perform public.record_audit_event(
    'delete_appointment',
    'appointment',
    p_appointment_id::text,
    'success',
    jsonb_build_object('previous_status', v_status)
  );
end;
$$;

revoke execute on function public.admin_delete_appointment(uuid) from public, anon;
grant execute on function public.admin_delete_appointment(uuid) to authenticated;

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
