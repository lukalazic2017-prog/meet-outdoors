-- Atomic replacements reuse the established owner, capacity and pricing checks.
create function public.replace_my_booking_rate(p_rule_id uuid,p_package_id uuid,p_label text,p_valid_from date,p_valid_to date,p_weekdays integer[],p_unit_price numeric,p_priority integer)
returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if not public.remove_my_booking_rate(p_rule_id) then raise exception 'Tarifa više nije dostupna.'; end if;
 return public.add_my_booking_rate(p_package_id,p_label,p_valid_from,p_valid_to,p_weekdays,p_unit_price,p_priority);
end; $$;
revoke all on function public.replace_my_booking_rate(uuid,uuid,text,date,date,integer[],numeric,integer) from public,anon;
grant execute on function public.replace_my_booking_rate(uuid,uuid,text,date,date,integer[],numeric,integer) to authenticated;

create function public.replace_my_availability_block(p_block_id uuid,p_start_local timestamp without time zone,p_end_local timestamp without time zone,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_calendar_host(); pkg uuid;
begin
 select package_id into pkg from private.host_availability_blocks where id=p_block_id and host_id=u;
 if not found then raise exception 'Blokada više nije dostupna.'; end if;
 -- Same package -> shared resource locking order as normal create.
 perform 1 from public.packages where id=pkg and host_id=u and is_active for update;
 if not found then raise exception 'Ponuda nije dostupna.'; end if;
 if not public.remove_my_availability_block(p_block_id) then raise exception 'Blokada više nije dostupna.'; end if;
 return public.add_my_availability_block(pkg,p_start_local,p_end_local,p_reason);
end; $$;
revoke all on function public.replace_my_availability_block(uuid,timestamp without time zone,timestamp without time zone,text) from public,anon;
grant execute on function public.replace_my_availability_block(uuid,timestamp without time zone,timestamp without time zone,text) to authenticated;
