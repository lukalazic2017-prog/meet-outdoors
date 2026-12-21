CREATE OR REPLACE FUNCTION public.get_package_remaining_capacity(target_package_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  package_capacity integer;
  reserved_guests integer;
begin
  select greatest(coalesce(p.capacity, 1), 1)
  into package_capacity
  from public.packages p
  join public.profiles h on h.id = p.host_id
  where p.id = target_package_id
    and coalesce(p.is_active, true) = true
    and h.role = 'host'
    and h.account_status = 'active'
    and h.onboarding_required is not true;

  if package_capacity is null then
    return 0;
  end if;

  select coalesce(sum(greatest(coalesce(b.guests, 1), 1)), 0)::integer
  into reserved_guests
  FROM private.capacity_booking_rows b
  where b.package_id = target_package_id
    and b.status in ('pending', 'approved', 'confirmed');

  return greatest(package_capacity - reserved_guests, 0);
end;
$function$
;
