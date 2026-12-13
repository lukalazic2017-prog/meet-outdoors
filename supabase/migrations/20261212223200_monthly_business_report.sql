-- Monthly operating report: separate contracted value, cash ledger and refundable deposits.
create function public.get_my_monthly_business_report(p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();s timestamptz;e timestamptz;
begin
 if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_to<p_from or p_to-p_from>365 then raise exception 'Izaberite period do 366 dana.'; end if;
 s:=p_from::timestamp at time zone 'Europe/Belgrade';e:=(p_to+1)::timestamp at time zone 'Europe/Belgrade';
 return (with cash as (
 select date_trunc('month',entry_date::timestamp)::date as month,currency,
 sum(amount) filter(where kind='receipt') as receipts,sum(amount) filter(where kind='expense') as expenses,sum(amount) filter(where kind='refund') as refunds
 from public.host_cash_entries where host_id=h and voided_at is null and entry_date between p_from and p_to group by 1,2
 ), all_bookings as (
 select scheduled_start_at,total_amount,currency,status,'platform'::text as source from public.bookings where host_id=h and scheduled_start_at>=s and scheduled_start_at<e
 union all select scheduled_start_at,total_amount,currency,status,'manual' from private.host_manual_bookings where host_id=h and scheduled_start_at>=s and scheduled_start_at<e
 ), booked as (
 select date_trunc('month',scheduled_start_at at time zone 'Europe/Belgrade')::date as month,currency,
 count(*) filter(where source='platform') as online_count,count(*) filter(where source='manual') as manual_count,
 sum(total_amount) filter(where status in ('approved','confirmed')) as confirmed_value,sum(total_amount) filter(where status='completed') as completed_value,
 sum(total_amount) filter(where status='pending') as pending_value,sum(total_amount) filter(where status='cancelled') as cancelled_value
 from all_bookings where currency in ('EUR','RSD') group by 1,2
 ), movements as (
 select date_trunc('month',picked_at at time zone 'Europe/Belgrade')::date as month,currency,deposit_received as received,0::numeric as returned,0::numeric as retained
 from private.rental_handovers where host_id=h and picked_at>=s and picked_at<e
 union all select date_trunc('month',deposit_settled_at at time zone 'Europe/Belgrade')::date,currency,0,coalesce(deposit_returned,0),coalesce(deposit_retained,0)
 from private.rental_handovers where host_id=h and deposit_settled_at>=s and deposit_settled_at<e
 ), deposits as (select month,currency,sum(received) as received,sum(returned) as returned,sum(retained) as retained from movements group by 1,2),
 keys as (select month,currency from cash union select month,currency from booked union select month,currency from deposits),
 result as (
 select k.month,k.currency,coalesce(b.online_count,0) online_count,coalesce(b.manual_count,0) manual_count,
 coalesce(b.confirmed_value,0) confirmed_value,coalesce(b.completed_value,0) completed_value,coalesce(b.pending_value,0) pending_value,coalesce(b.cancelled_value,0) cancelled_value,
 coalesce(c.receipts,0) receipts,coalesce(c.expenses,0) expenses,coalesce(c.refunds,0) refunds,
 coalesce(c.receipts,0)-coalesce(c.expenses,0)-coalesce(c.refunds,0) net_cash,
 coalesce(d.received,0) deposit_received,coalesce(d.returned,0) deposit_returned,coalesce(d.retained,0) deposit_retained
 from keys k left join cash c using(month,currency) left join booked b using(month,currency) left join deposits d using(month,currency)
 )
 select coalesce(jsonb_agg(to_jsonb(r) order by r.month,r.currency),'[]'::jsonb) from result r);
end; $$;
revoke all on function public.get_my_monthly_business_report(date,date) from public,anon,authenticated;
grant execute on function public.get_my_monthly_business_report(date,date) to authenticated;
