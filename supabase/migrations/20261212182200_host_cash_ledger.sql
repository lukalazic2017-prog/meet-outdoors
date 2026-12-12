-- Separate operational cash ledger. Never overwrite booking totals, commissions or invoices.
create table public.host_cash_entries (
 id uuid primary key default gen_random_uuid(),
 host_id uuid not null references public.profiles(id) on delete cascade,
 booking_id uuid references public.bookings(id) on delete set null,
 kind text not null check(kind in ('receipt','expense','refund')),
 amount numeric(14,2) not null check(amount>0 and amount<1000000000000 and amount::text not in ('NaN','Infinity','-Infinity')),
 currency text not null check(currency in ('RSD','EUR')),
 entry_date date not null check(isfinite(entry_date)),
 description text not null check(char_length(btrim(description)) between 1 and 200),
 created_at timestamptz not null default now(),
 voided_at timestamptz
);
alter table public.host_cash_entries enable row level security;
revoke all on public.host_cash_entries from public,anon,authenticated;
grant select on public.host_cash_entries to authenticated;
grant insert(host_id,booking_id,kind,amount,currency,entry_date,description) on public.host_cash_entries to authenticated;
grant update(voided_at) on public.host_cash_entries to authenticated;
create policy host_cash_read on public.host_cash_entries for select to authenticated using (host_id=(select auth.uid()));
create policy host_cash_insert on public.host_cash_entries for insert to authenticated with check (
 host_id=(select auth.uid()) and (select private.current_user_is_host()) and
 (booking_id is null or exists(select 1 from public.bookings b where b.id=booking_id and b.host_id=(select auth.uid()) and b.currency=host_cash_entries.currency))
);
create policy host_cash_void on public.host_cash_entries for update to authenticated using (host_id=(select auth.uid()) and voided_at is null and (select private.current_user_is_host()))
 with check(host_id=(select auth.uid()) and voided_at is not null and (select private.current_user_is_host()));
create function private.stamp_cash_void() returns trigger language plpgsql set search_path='' as $$
begin
 if old.voided_at is not null or new.voided_at is null then raise exception 'Stavka je već stornirana.'; end if;
 new.voided_at=clock_timestamp(); return new;
end; $$;
create trigger stamp_cash_void before update of voided_at on public.host_cash_entries for each row execute function private.stamp_cash_void();
create index host_cash_entries_period_idx on public.host_cash_entries(host_id,entry_date desc,id);
