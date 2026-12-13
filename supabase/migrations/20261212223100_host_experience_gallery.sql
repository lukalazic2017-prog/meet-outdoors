-- Public media only: hosts explicitly publish content they have permission to share.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('host-experiences','host-experiences',true,10485760,array['image/jpeg','video/mp4','video/webm']);
create policy experience_media_insert on storage.objects for insert to authenticated with check (
 bucket_id='host-experiences' and (storage.foldername(name))[1]=auth.uid()::text and owner_id=auth.uid()::text
 and (select private.current_user_is_host()) and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|mp4|webm)$'
);
create policy experience_media_read_owner on storage.objects for select to authenticated using(bucket_id='host-experiences' and owner_id=auth.uid()::text);
create policy experience_media_delete_owner on storage.objects for delete to authenticated using(bucket_id='host-experiences' and owner_id=auth.uid()::text and (storage.foldername(name))[1]=auth.uid()::text);
create table private.host_experience_media (
 id uuid primary key default gen_random_uuid(),host_id uuid not null references public.profiles(id) on delete cascade,
 path text not null unique,kind text not null check(kind in ('photo','video')),
 caption text not null default '' check(length(caption)<=300),
 category text check(category in ('adventure','accommodation','service','rental')),listing_id bigint,
 position integer not null default 0 check(position between 0 and 1000),
 created_at timestamptz not null default now(),check((category is null)=(listing_id is null))
);
alter table private.host_experience_media enable row level security;
revoke all on private.host_experience_media from public,anon,authenticated;
create function private.host_experience_listings(p_host uuid)
returns table(category text,id bigint,title text) language sql stable security definer set search_path='' as $$
 select 'adventure'::text,e.id,e.title from public.events e where e.host_id=p_host and e.is_active and e.status='active'
 union all select 'accommodation',a.id,a.title from public.host_accommodations a where a.host_id=p_host and a.is_active
 union all select o.offer_type,o.id,o.title from public.host_offers o where o.host_id=p_host and o.is_active and o.offer_type in ('service','rental')
$$;
revoke all on function private.host_experience_listings(uuid) from public,anon,authenticated;
create function public.save_my_experience_media(p_id uuid,p_path text,p_kind text,p_caption text,p_category text,p_listing bigint,p_position integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();result uuid; media_limit integer; byte_limit bigint; media_ext text; actual_size text;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('host-experiences:'||h::text,0));
 if p_caption is null or length(p_caption)>300 or p_position is null or p_position not between 0 and 1000 or (p_category is null)<>(p_listing is null) then raise exception 'Neispravni podaci.'; end if;
 if p_category is not null and not exists(select 1 from private.host_experience_listings(h) l where l.category=p_category and l.id=p_listing) then raise exception 'Ponuda nije dostupna.'; end if;
 if p_id is null then
 if p_kind is null or p_kind not in ('photo','video') then raise exception 'Neispravna vrsta.'; end if;
 if p_kind='photo' then media_limit:=20;byte_limit:=256000;media_ext:='jpg';else media_limit:=3;byte_limit:=10485760;media_ext:='(mp4|webm)';end if;
 if p_path is null or p_path !~ ('^'||h::text||'/[a-f0-9-]{36}[.]'||media_ext||'
 if (select count(*) from private.host_experience_media where host_id=h and kind=p_kind)>=media_limit then raise exception 'Dostignut je limit galerije.'; end if;
 select metadata->>'size' into actual_size from storage.objects where bucket_id='host-experiences' and name=p_path and owner_id=h::text;
 if actual_size is null or actual_size !~ '^[0-9]{1,12}$' then raise exception 'Datoteka nije dostupna.'; end if;
 if actual_size::bigint>byte_limit then raise exception 'Datoteka je prevelika.'; end if;
 insert into private.host_experience_media(host_id,path,kind,caption,category,listing_id,position) values(h,p_path,p_kind,btrim(p_caption),p_category,p_listing,p_position) returning id into result;
 else
 update private.host_experience_media set caption=btrim(p_caption),category=p_category,listing_id=p_listing,position=p_position where id=p_id and host_id=h returning id into result;
 if not found then raise exception 'Objava nije dostupna.'; end if;
 end if;
 return result;
end; $$;
create function public.delete_my_experience_media(p_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();v text;
begin delete from private.host_experience_media where id=p_id and host_id=h returning path into v;return v;end; $$;
create function public.get_my_experience_media() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin return jsonb_build_object('media',coalesce((select jsonb_agg(to_jsonb(m) order by m.position,m.created_at desc) from private.host_experience_media m where m.host_id=h),'[]'::jsonb),'listings',coalesce((select jsonb_agg(to_jsonb(l) order by l.title) from private.host_experience_listings(h) l),'[]'::jsonb));end; $$;
create function public.get_public_host_experiences(p_host uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'kind',m.kind,'path',m.path,'caption',m.caption,'category',l.category,'listing_id',l.id,'listing_title',l.title) order by m.position,m.created_at desc),'[]'::jsonb)
 from private.host_experience_media m join public.profiles p on p.id=m.host_id left join private.host_experience_listings(p_host) l on l.id=m.listing_id and l.category=m.category
 where m.host_id=p_host and p.role='host' and p.account_status='active' and p.onboarding_required is not true
$$;
revoke all on function public.save_my_experience_media(uuid,text,text,text,text,bigint,integer) from public,anon,authenticated;
grant execute on function public.save_my_experience_media(uuid,text,text,text,text,bigint,integer) to authenticated;
revoke all on function public.delete_my_experience_media(uuid) from public,anon,authenticated;
grant execute on function public.delete_my_experience_media(uuid) to authenticated;
revoke all on function public.get_my_experience_media() from public,anon,authenticated;
grant execute on function public.get_my_experience_media() to authenticated;
revoke all on function public.get_public_host_experiences(uuid) from public,anon,authenticated;
grant execute on function public.get_public_host_experiences(uuid) to anon,authenticated;

-- Restrictive guards apply even if an unrelated permissive storage policy exists.
create policy experience_media_insert_guard on storage.objects as restrictive for insert to public with check (
 bucket_id<>'host-experiences' or (auth.uid() is not null and (storage.foldername(name))[1]=auth.uid()::text
 and owner_id=auth.uid()::text and (select private.current_user_is_host()) and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|mp4|webm)$')
);
create policy experience_media_no_overwrite on storage.objects as restrictive for update to public using(bucket_id<>'host-experiences') with check(bucket_id<>'host-experiences');
create policy experience_media_delete_guard on storage.objects as restrictive for delete to public using (
 bucket_id<>'host-experiences' or (owner_id=auth.uid()::text and (storage.foldername(name))[1]=auth.uid()::text)
);
 then (metadata->>'size')::bigint<=(case when p_kind='photo' then 256000 else 10485760 end) else false end)) then raise exception 'Datoteka nije dostupna ili je prevelika.'; end if;
 insert into private.host_experience_media(host_id,path,kind,caption,category,listing_id,position) values(h,p_path,p_kind,btrim(p_caption),p_category,p_listing,p_position) returning id into result;
 else
 update private.host_experience_media set caption=btrim(p_caption),category=p_category,listing_id=p_listing,position=p_position where id=p_id and host_id=h returning id into result;
 if not found then raise exception 'Objava nije dostupna.'; end if;
 end if;
 return result;
end; $$;
create function public.delete_my_experience_media(p_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();v text;
begin delete from private.host_experience_media where id=p_id and host_id=h returning path into v;return v;end; $$;
create function public.get_my_experience_media() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin return jsonb_build_object('media',coalesce((select jsonb_agg(to_jsonb(m) order by m.position,m.created_at desc) from private.host_experience_media m where m.host_id=h),'[]'::jsonb),'listings',coalesce((select jsonb_agg(to_jsonb(l) order by l.title) from private.host_experience_listings(h) l),'[]'::jsonb));end; $$;
create function public.get_public_host_experiences(p_host uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'kind',m.kind,'path',m.path,'caption',m.caption,'category',l.category,'listing_id',l.id,'listing_title',l.title) order by m.position,m.created_at desc),'[]'::jsonb)
 from private.host_experience_media m join public.profiles p on p.id=m.host_id left join private.host_experience_listings(p_host) l on l.id=m.listing_id and l.category=m.category
 where m.host_id=p_host and p.role='host' and p.account_status='active' and p.onboarding_required is not true
$$;
revoke all on function public.save_my_experience_media(uuid,text,text,text,text,bigint,integer) from public,anon,authenticated;
grant execute on function public.save_my_experience_media(uuid,text,text,text,text,bigint,integer) to authenticated;
revoke all on function public.delete_my_experience_media(uuid) from public,anon,authenticated;
grant execute on function public.delete_my_experience_media(uuid) to authenticated;
revoke all on function public.get_my_experience_media() from public,anon,authenticated;
grant execute on function public.get_my_experience_media() to authenticated;
revoke all on function public.get_public_host_experiences(uuid) from public,anon,authenticated;
grant execute on function public.get_public_host_experiences(uuid) to anon,authenticated;

-- Restrictive guards apply even if an unrelated permissive storage policy exists.
create policy experience_media_insert_guard on storage.objects as restrictive for insert to public with check (
 bucket_id<>'host-experiences' or (auth.uid() is not null and (storage.foldername(name))[1]=auth.uid()::text
 and owner_id=auth.uid()::text and (select private.current_user_is_host()) and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|mp4|webm)$')
);
create policy experience_media_no_overwrite on storage.objects as restrictive for update to public using(bucket_id<>'host-experiences') with check(bucket_id<>'host-experiences');
create policy experience_media_delete_guard on storage.objects as restrictive for delete to public using (
 bucket_id<>'host-experiences' or (owner_id=auth.uid()::text and (storage.foldername(name))[1]=auth.uid()::text)
);
) then raise exception 'Neispravna datoteka.'; end if;
 if (select count(*) from private.host_experience_media where host_id=h and kind=p_kind)>=(case when p_kind='photo' then 20 else 3 end) then raise exception 'Dostignut je limit galerije.'; end if;
 select metadata->>'size' into actual_size from storage.objects where bucket_id='host-experiences' and name=p_path and owner_id=h::text;
 if actual_size is null or actual_size !~ '^[0-9]{1,12}$' then raise exception 'Datoteka nije dostupna.'; end if;
 if actual_size::bigint>byte_limit then raise exception 'Datoteka je prevelika.'; end if;
 insert into private.host_experience_media(host_id,path,kind,caption,category,listing_id,position) values(h,p_path,p_kind,btrim(p_caption),p_category,p_listing,p_position) returning id into result;
 else
 update private.host_experience_media set caption=btrim(p_caption),category=p_category,listing_id=p_listing,position=p_position where id=p_id and host_id=h returning id into result;
 if not found then raise exception 'Objava nije dostupna.'; end if;
 end if;
 return result;
end; $$;
create function public.delete_my_experience_media(p_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();v text;
begin delete from private.host_experience_media where id=p_id and host_id=h returning path into v;return v;end; $$;
create function public.get_my_experience_media() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin return jsonb_build_object('media',coalesce((select jsonb_agg(to_jsonb(m) order by m.position,m.created_at desc) from private.host_experience_media m where m.host_id=h),'[]'::jsonb),'listings',coalesce((select jsonb_agg(to_jsonb(l) order by l.title) from private.host_experience_listings(h) l),'[]'::jsonb));end; $$;
create function public.get_public_host_experiences(p_host uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'kind',m.kind,'path',m.path,'caption',m.caption,'category',l.category,'listing_id',l.id,'listing_title',l.title) order by m.position,m.created_at desc),'[]'::jsonb)
 from private.host_experience_media m join public.profiles p on p.id=m.host_id left join private.host_experience_listings(p_host) l on l.id=m.listing_id and l.category=m.category
 where m.host_id=p_host and p.role='host' and p.account_status='active' and p.onboarding_required is not true
$$;
revoke all on function public.save_my_experience_media(uuid,text,text,text,text,bigint,integer) from public,anon,authenticated;
grant execute on function public.save_my_experience_media(uuid,text,text,text,text,bigint,integer) to authenticated;
revoke all on function public.delete_my_experience_media(uuid) from public,anon,authenticated;
grant execute on function public.delete_my_experience_media(uuid) to authenticated;
revoke all on function public.get_my_experience_media() from public,anon,authenticated;
grant execute on function public.get_my_experience_media() to authenticated;
revoke all on function public.get_public_host_experiences(uuid) from public,anon,authenticated;
grant execute on function public.get_public_host_experiences(uuid) to anon,authenticated;

-- Restrictive guards apply even if an unrelated permissive storage policy exists.
create policy experience_media_insert_guard on storage.objects as restrictive for insert to public with check (
 bucket_id<>'host-experiences' or (auth.uid() is not null and (storage.foldername(name))[1]=auth.uid()::text
 and owner_id=auth.uid()::text and (select private.current_user_is_host()) and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|mp4|webm)$')
);
create policy experience_media_no_overwrite on storage.objects as restrictive for update to public using(bucket_id<>'host-experiences') with check(bucket_id<>'host-experiences');
create policy experience_media_delete_guard on storage.objects as restrictive for delete to public using (
 bucket_id<>'host-experiences' or (owner_id=auth.uid()::text and (storage.foldername(name))[1]=auth.uid()::text)
);
 then (metadata->>'size')::bigint<=(case when p_kind='photo' then 256000 else 10485760 end) else false end)) then raise exception 'Datoteka nije dostupna ili je prevelika.'; end if;
 insert into private.host_experience_media(host_id,path,kind,caption,category,listing_id,position) values(h,p_path,p_kind,btrim(p_caption),p_category,p_listing,p_position) returning id into result;
 else
 update private.host_experience_media set caption=btrim(p_caption),category=p_category,listing_id=p_listing,position=p_position where id=p_id and host_id=h returning id into result;
 if not found then raise exception 'Objava nije dostupna.'; end if;
 end if;
 return result;
end; $$;
create function public.delete_my_experience_media(p_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();v text;
begin delete from private.host_experience_media where id=p_id and host_id=h returning path into v;return v;end; $$;
create function public.get_my_experience_media() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin return jsonb_build_object('media',coalesce((select jsonb_agg(to_jsonb(m) order by m.position,m.created_at desc) from private.host_experience_media m where m.host_id=h),'[]'::jsonb),'listings',coalesce((select jsonb_agg(to_jsonb(l) order by l.title) from private.host_experience_listings(h) l),'[]'::jsonb));end; $$;
create function public.get_public_host_experiences(p_host uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'kind',m.kind,'path',m.path,'caption',m.caption,'category',l.category,'listing_id',l.id,'listing_title',l.title) order by m.position,m.created_at desc),'[]'::jsonb)
 from private.host_experience_media m join public.profiles p on p.id=m.host_id left join private.host_experience_listings(p_host) l on l.id=m.listing_id and l.category=m.category
 where m.host_id=p_host and p.role='host' and p.account_status='active' and p.onboarding_required is not true
$$;
revoke all on function public.save_my_experience_media(uuid,text,text,text,text,bigint,integer) from public,anon,authenticated;
grant execute on function public.save_my_experience_media(uuid,text,text,text,text,bigint,integer) to authenticated;
revoke all on function public.delete_my_experience_media(uuid) from public,anon,authenticated;
grant execute on function public.delete_my_experience_media(uuid) to authenticated;
revoke all on function public.get_my_experience_media() from public,anon,authenticated;
grant execute on function public.get_my_experience_media() to authenticated;
revoke all on function public.get_public_host_experiences(uuid) from public,anon,authenticated;
grant execute on function public.get_public_host_experiences(uuid) to anon,authenticated;

-- Restrictive guards apply even if an unrelated permissive storage policy exists.
create policy experience_media_insert_guard on storage.objects as restrictive for insert to public with check (
 bucket_id<>'host-experiences' or (auth.uid() is not null and (storage.foldername(name))[1]=auth.uid()::text
 and owner_id=auth.uid()::text and (select private.current_user_is_host()) and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|mp4|webm)$')
);
create policy experience_media_no_overwrite on storage.objects as restrictive for update to public using(bucket_id<>'host-experiences') with check(bucket_id<>'host-experiences');
create policy experience_media_delete_guard on storage.objects as restrictive for delete to public using (
 bucket_id<>'host-experiences' or (owner_id=auth.uid()::text and (storage.foldername(name))[1]=auth.uid()::text)
);
