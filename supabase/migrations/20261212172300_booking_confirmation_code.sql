-- Permanent user-facing booking references; not authentication credentials.
create sequence private.booking_confirmation_seq as bigint start with 1 no cycle;
create function private.next_booking_confirmation_code() returns text
language sql volatile security definer set search_path = ''
as $$
  select 'MO-' || lpad(n::text, greatest(8, length(n::text)), '0')
  from (select nextval('private.booking_confirmation_seq'::regclass) as n) s
$$;
revoke all on function private.next_booking_confirmation_code() from public, anon, authenticated;
alter table public.bookings add column confirmation_code text not null default private.next_booking_confirmation_code();
alter table public.bookings add constraint bookings_confirmation_code_unique unique (confirmation_code);
alter table public.bookings add constraint bookings_confirmation_code_format check (confirmation_code ~ '^MO-[0-9]{8,}$');
create function private.guard_booking_confirmation_code() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.confirmation_code is distinct from old.confirmation_code then
    raise exception 'Broj rezervacije se ne može menjati.' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_booking_confirmation_code() from public, anon, authenticated;
create trigger guard_booking_confirmation_code before update of confirmation_code on public.bookings
for each row execute function private.guard_booking_confirmation_code();
grant select (confirmation_code) on public.bookings to authenticated;
-- Preserve the existing booking RPC, including all price/capacity/terms checks.
create or replace function public.create_booking_with_policies(p_package_id uuid, p_first_name text, p_last_name text, p_email text, p_guests integer, p_quantity integer, p_start_at timestamp with time zone, p_end_at timestamp with time zone, p_expected_total numeric, p_expected_currency text, p_expected_mode text, p_expected_response_hours integer, p_expected_cancellation_hours integer, p_note text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare s jsonb; result jsonb; ref text;
begin
 if auth.uid() is null then raise exception 'Morate biti prijavljeni.'; end if;
 perform 1 from public.packages where id=p_package_id for update;
 s:=public.get_booking_confirmation_setting(p_package_id);
 if s is null or (s->>'cancellation_hours')::integer is distinct from p_expected_cancellation_hours then raise exception using errcode='PT409',message='Uslovi otkazivanja su promenjeni. Proverite i potvrdite nove uslove.'; end if;
 result:=public.create_booking_with_confirmation(p_package_id,p_first_name,p_last_name,p_email,p_guests,p_quantity,p_start_at,p_end_at,p_expected_total,p_expected_currency,p_expected_mode,p_expected_response_hours,p_note);
 select b.confirmation_code into strict ref from public.bookings b where b.id=(result->>'id')::uuid and b.user_id=auth.uid();
 return result||jsonb_build_object('confirmation_code',ref);
end;
$$;
