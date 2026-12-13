-- First-party, consent-gated listing analytics. No IP, search text, or raw account IDs stored.
create table private.host_listing_view_days (
 host_id uuid not null references public.profiles(id) on delete cascade,
 category text not null check(category in ('adventure','accommodation','service','rental')),
 listing_id bigint not null,day date not null,views bigint not null default 0,
 primary key(host_id,category,listing_id,day)
);
create table private.listing_view_dedupe (
 day date not null,token text not null,primary key(day,token)
);
create table private.listing_analytics_secret (secret uuid not null default gen_random_uuid());
insert into private.listing_analytics_secret default values;
alter table private.host_listing_view_days enable row level security;
revoke all on private.host_listing_view_days from public,anon,authenticated;
alter table private.listing_view_dedupe enable row level security;
revoke all on private.listing_view_dedupe from public,anon,authenticated;
alter table private.listing_analytics_secret enable row level security;
revoke all on private.listing_analytics_secret from public,anon,authenticated;
create function public.record_listing_view(p_category text,p_listing bigint,p_consent boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); h uuid; d date:=(now() at time zone 'Europe/Belgrade')::date; k text;
begin
 if u is null or p_consent is distinct from true or not exists(select 1 from public.profiles where id=u and account_status='active' and onboarding_required is not true) then return false; end if;
 if p_category='adventure' then select host_id into h from public.events where id=p_listing and is_active and status='active';
 elsif p_category='accommodation' then select host_id into h from public.host_accommodations where id=p_listing and is_active;
 elsif p_category in ('service','rental') then select host_id into h from public.host_offers where id=p_listing and is_active and offer_type=p_category;
 else return false; end if;
 if h is null or h=u or not exists(select 1 from public.profiles where id=h and role='host' and account_status='active' and onboarding_required is not true) then return false; end if;
 select md5(secret::text||':'||u::text||':'||p_category||':'||p_listing::text||':'||d::text) into k from private.listing_analytics_secret limit 1;
 -- At most one counted view per signed-in account/listing/calendar day.
 insert into private.listing_view_dedupe(day,token) values(d,k) on conflict do nothing;
 if not found then return false; end if;
 insert into private.host_listing_view_days(host_id,category,listing_id,day,views) values(h,p_category,p_listing,d,1)
 on conflict(host_id,category,listing_id,day) do update set views=private.host_listing_view_days.views+1;
 return true;
end; $$;
create function public.purge_listing_analytics() returns void language sql security definer set search_path='' as $$
 delete from private.listing_view_dedupe where day<(now() at time zone 'Europe/Belgrade')::date-7;
 delete from private.host_listing_view_days where day<(now() at time zone 'Europe/Belgrade')::date-366;
$$;
revoke all on function public.purge_listing_analytics() from public,anon,authenticated;
grant execute on function public.purge_listing_analytics() to service_role;
create function public.get_my_listing_analytics(p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();s timestamptz;e timestamptz;
begin
 if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_to<p_from or p_to-p_from>365 then raise exception 'Izaberite period do 366 dana.'; end if;
 s:=p_from::timestamp at time zone 'Europe/Belgrade';e:=(p_to+1)::timestamp at time zone 'Europe/Belgrade';
 return (with listings as (
 select 'adventure'::text category,id,title from public.events where host_id=h
 union all select 'accommodation',id,title from public.host_accommodations where host_id=h
 union all select offer_type,id,title from public.host_offers where host_id=h and offer_type in ('service','rental')
 ), views as (
 select category,listing_id,sum(views) as views from private.host_listing_view_days where host_id=h and day between p_from and p_to group by 1,2
 ), bookings as (
 select p.booking_category category,coalesce(p.event_id,p.accommodation_id,p.offer_id) listing_id,
 count(*) as requests,count(*) filter(where b.status in ('approved','confirmed','completed')) as accepted,count(*) filter(where b.status='cancelled') as cancelled
 from public.bookings b join public.packages p on p.id=b.package_id where b.host_id=h and b.created_at>=s and b.created_at<e group by 1,2
 ), manual as (
 select p.booking_category category,coalesce(p.event_id,p.accommodation_id,p.offer_id) listing_id,count(*) as manual
 from private.host_manual_bookings b join public.packages p on p.id=b.package_id where b.host_id=h and b.created_at>=s and b.created_at<e group by 1,2
 ), result as (
 select l.category,l.id,l.title,coalesce(v.views,0) views,coalesce(b.requests,0) requests,coalesce(b.accepted,0) accepted,coalesce(b.cancelled,0) cancelled,coalesce(m.manual,0) manual
 from listings l left join views v on v.category=l.category and v.listing_id=l.id left join bookings b on b.category=l.category and b.listing_id=l.id left join manual m on m.category=l.category and m.listing_id=l.id
 )
 select jsonb_build_object('offers',coalesce(jsonb_agg(to_jsonb(r) order by r.views desc,r.requests desc,r.title),'[]'::jsonb),'views',coalesce(sum(r.views),0),'requests',coalesce(sum(r.requests),0),'accepted',coalesce(sum(r.accepted),0),'manual',coalesce(sum(r.manual),0)) from result r);
end; $$;
revoke all on function public.record_listing_view(text,bigint,boolean),public.get_my_listing_analytics(date,date) from public,anon,authenticated;
grant execute on function public.record_listing_view(text,bigint,boolean),public.get_my_listing_analytics(date,date) to authenticated;
