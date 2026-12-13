-- Staff membership never grants host/admin role. Acceptance binds a verified email to a real auth account.
create table private.host_staff_access (
 member_id uuid primary key references public.host_team_members(id) on delete cascade,
 host_id uuid not null references public.profiles(id) on delete cascade,
 invited_email text not null check(length(invited_email)<=254),
 user_id uuid references auth.users(id) on delete cascade,
 state text not null default 'invited' check(state in ('invited','accepted','revoked')),
 expires_at timestamptz not null default now()+interval '7 days',
 accepted_at timestamptz,created_at timestamptz not null default now(),
 check(state<>'accepted' or user_id is not null)
);
alter table private.host_staff_access enable row level security;
revoke all on private.host_staff_access from public,anon,authenticated;
create index staff_access_account_idx on private.host_staff_access(user_id,state);
create index staff_access_invite_idx on private.host_staff_access(invited_email,state);
create function private.staff_verified_email() returns text language sql stable security definer set search_path='' as $$
 select lower(btrim(u.email)) from auth.users u join public.profiles p on p.id=u.id
 where u.id=auth.uid() and u.email_confirmed_at is not null and p.account_status='active'
 and p.onboarding_required is not true and p.terms_accepted and p.privacy_accepted and p.legal_consent_at is not null
$$;
create function public.invite_my_team_member(p_member uuid,p_email text) returns boolean
language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host(); e text:=lower(btrim(p_email));
begin
 if e is null or length(e)>254 or e !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+\.[^[:space:]<>@]+$' then raise exception 'Unesite ispravan email.'; end if;
 perform 1 from public.host_team_members where id=p_member and host_id=h and is_active for update;
 if not found then raise exception 'Član tima nije dostupan.'; end if;
 insert into private.host_staff_access(member_id,host_id,invited_email,state)
 values(p_member,h,e,'invited')
 on conflict(member_id) do update set invited_email=excluded.invited_email,user_id=null,state='invited',expires_at=now()+interval '7 days',accepted_at=null
 where private.host_staff_access.host_id=h and private.host_staff_access.state<>'accepted';
 if not found then raise exception 'Prvo opozovite postojeći pristup.'; end if;
 return true;
end; $$;
create function public.revoke_my_team_member_access(p_member uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin
 update private.host_staff_access set state='revoked',user_id=null where member_id=p_member and host_id=h and state<>'revoked';
 return found;
end; $$;
create function public.get_my_team_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin
 return coalesce((select jsonb_agg(jsonb_build_object('member_id',m.id,'name',m.full_name,'active',m.is_active,'email',a.invited_email,'state',case when a.state='invited' and a.expires_at<=now() then 'expired' else coalesce(a.state,'none') end,'expires_at',a.expires_at) order by m.full_name)
 from public.host_team_members m left join private.host_staff_access a on a.member_id=m.id and a.host_id=h where m.host_id=h),'[]'::jsonb);
end; $$;
create function public.accept_my_staff_invite(p_member uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); e text:=private.staff_verified_email();
begin
 if u is null or e is null then raise exception 'Prijavite se potvrđenom email adresom i kompletirajte nalog.'; end if;
 update private.host_staff_access a set state='accepted',user_id=u,accepted_at=now()
 where a.member_id=p_member and a.invited_email=e and a.state='invited' and a.expires_at>now()
 and exists(select 1 from public.host_team_members m join public.profiles h on h.id=m.host_id where m.id=a.member_id and m.host_id=a.host_id and m.is_active and h.role='host' and h.account_status='active' and h.onboarding_required is not true);
 if not found then raise exception 'Poziv nije dostupan ili je istekao.'; end if;
 return true;
end; $$;
create function public.get_my_staff_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); e text:=private.staff_verified_email();
begin
 if u is null or e is null then return jsonb_build_object('invites','[]'::jsonb,'memberships','[]'::jsonb,'schedule','[]'::jsonb); end if;
 return jsonb_build_object(
 'invites',coalesce((select jsonb_agg(jsonb_build_object('member_id',a.member_id,'host',h.full_name,'name',m.full_name,'expires_at',a.expires_at))
 from private.host_staff_access a join public.host_team_members m on m.id=a.member_id and m.host_id=a.host_id join public.profiles h on h.id=a.host_id
 where a.invited_email=e and a.state='invited' and a.expires_at>now() and m.is_active and h.account_status='active' and h.role='host' and h.onboarding_required is not true),'[]'::jsonb),
 'memberships',coalesce((select jsonb_agg(jsonb_build_object('member_id',a.member_id,'host',h.full_name,'name',m.full_name,'role',m.role_name))
 from private.host_staff_access a join public.host_team_members m on m.id=a.member_id and m.host_id=a.host_id join public.profiles h on h.id=a.host_id
 where a.user_id=u and a.invited_email=e and a.state='accepted' and m.is_active and h.account_status='active' and h.role='host' and h.onboarding_required is not true),'[]'::jsonb),
 'schedule',coalesce((select jsonb_agg(jsonb_build_object('id',al.id,'host',h.full_name,'title',p.title,'code',coalesce(b.confirmation_code,mb.confirmation_code),'start',al.starts_at,'end',al.ends_at,'guests',coalesce(b.guests,mb.guests),'status',coalesce(b.status,mb.status)) order by al.starts_at)
 from private.host_staff_access a join public.host_team_members m on m.id=a.member_id and m.host_id=a.host_id join public.profiles h on h.id=a.host_id
 join private.host_resource_units ru on ru.member_id=m.id and ru.host_id=a.host_id
 join private.host_resource_allocations al on al.unit_id=ru.id and al.host_id=a.host_id and al.active
 join public.packages p on p.id=al.package_id and p.host_id=a.host_id
 left join public.bookings b on al.booking_source='platform' and b.id=al.booking_id and b.host_id=a.host_id
 left join private.host_manual_bookings mb on al.booking_source='manual' and mb.id=al.booking_id and mb.host_id=a.host_id
 where a.user_id=u and a.invited_email=e and a.state='accepted' and m.is_active and ru.active and h.account_status='active' and h.role='host' and h.onboarding_required is not true and al.ends_at>=now()-interval '7 days' and coalesce(b.status,mb.status) in ('approved','confirmed')),'[]'::jsonb)
 );
end; $$;
revoke all on function private.staff_verified_email() from public,anon,authenticated;
revoke all on function public.invite_my_team_member(uuid,text) from public,anon,authenticated;
grant execute on function public.invite_my_team_member(uuid,text) to authenticated;
revoke all on function public.revoke_my_team_member_access(uuid) from public,anon,authenticated;
grant execute on function public.revoke_my_team_member_access(uuid) to authenticated;
revoke all on function public.get_my_team_access() from public,anon,authenticated;
grant execute on function public.get_my_team_access() to authenticated;
revoke all on function public.accept_my_staff_invite(uuid) from public,anon,authenticated;
grant execute on function public.accept_my_staff_invite(uuid) to authenticated;
revoke all on function public.get_my_staff_workspace() from public,anon,authenticated;
grant execute on function public.get_my_staff_workspace() to authenticated;
-- Staff qualification claims are descriptive, not a verification.
alter table public.host_team_members add column specialties text not null default '' check(char_length(specialties)<=250),
 add column languages text not null default '' check(char_length(languages)<=150),
 add column qualifications text not null default '' check(char_length(qualifications)<=500);

-- Explicit opt-in public fields; never expose staff email, phone, account id or private notes.
create function public.get_public_host_team_details(p_host_id uuid)
returns table(id uuid,full_name text,role_name text,photo_path text,public_bio text,specialties text,languages text,qualifications text)
language sql stable security definer set search_path='' as $$
 select m.id,m.full_name,m.role_name,m.photo_path,m.public_bio,m.specialties,m.languages,m.qualifications
 from public.host_team_members m join public.profiles p on p.id=m.host_id
 where m.host_id=p_host_id and m.public_visible and m.is_active and p.role='host' and p.account_status='active' and p.onboarding_required is not true
 order by m.full_name,m.id limit 100
$$;
revoke all on function public.get_public_host_team_details(uuid) from public,anon,authenticated;
grant execute on function public.get_public_host_team_details(uuid) to anon,authenticated;
create function private.revoke_staff_on_archive() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.is_active and not new.is_active then
 update private.host_staff_access set state='revoked',user_id=null where member_id=old.id and host_id=old.host_id and state<>'revoked';
 end if;
 return new;
end; $$;
revoke all on function private.revoke_staff_on_archive() from public,anon,authenticated;
create trigger revoke_staff_on_archive after update of is_active on public.host_team_members for each row execute function private.revoke_staff_on_archive();
