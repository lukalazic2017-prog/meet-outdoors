-- Public team directory, not yet assignment or staff login.
alter table public.host_team_members
 add column photo_path text,
 add column public_bio text not null default '',
 add column public_visible boolean not null default false;
alter table public.host_team_members
 add constraint host_team_photo_path_check check (
 photo_path is null or photo_path ~ ('^' || host_id::text || '/team-[a-f0-9-]{36}\\.jpg$')
 ),
 add constraint host_team_public_bio_length check (char_length(public_bio)<=500);
revoke all on public.host_team_members from anon;
create function public.get_public_host_team(p_host_id uuid)
returns table(id uuid, full_name text, role_name text, photo_path text, public_bio text)
language sql stable security definer set search_path = ''
as $$
 select m.id,m.full_name,m.role_name,m.photo_path,m.public_bio
 from public.host_team_members m join public.profiles p on p.id=m.host_id
 where m.host_id=p_host_id and m.public_visible and m.is_active
 and p.role='host' and p.account_status='active' and p.onboarding_required is not true
 order by m.full_name,m.id limit 100
$$;
revoke all on function public.get_public_host_team(uuid) from public,anon,authenticated;
grant execute on function public.get_public_host_team(uuid) to anon,authenticated;
