# MeetOutdoors: database hardening & optimization (2026-12-08)

Installed in production Supabase (do not blindly rerun CREATE POLICY statements):
- security_rpc_least_privilege: removed anonymous EXECUTE from 22 SECURITY DEFINER RPCs, retaining nine required guest read endpoints; eight internal procedures also restricted to trusted server invocation. One non-definer host marketplace RPC restricted to authenticated. Existing authenticated user/admin and service permissions retained where intended.
- optimize_rls_auth_initplans: 45 existing public policies changed only to cache auth.uid() via SELECT. The Auth RLS Initialization Plan advisor is now clear.
- protect_verified_checkins_and_host_tags: trusted GPS verification writes, approved-only public check-ins, active admin GPS evidence access, pending-only eligible tag insertion, participant-only pending reads, public accepted tags on approved places, and RPC-only tag status changes.

Verified: role-specific RPC smoke test; new map/host-tag rollback test; seven existing rollback suites (auth, map, notifications, host invitation, booking readiness, booking/finance, invoice email). All fixture writes were rolled back. The older broad security test and duplicate-index removal required an explicit destructive-operation confirmation that expired, and were not executed. No live bookings or invoices created; no booking/finance cron jobs activated. No provider or billing plan changes.

Pending: pending_remove_duplicate_indexes.sql checks exact index equivalence and absence of constraints/dependents before dropping 19 redundant indexes. It is not applied. Preserve its recovery CREATE INDEX statements. Remaining advisor: intentional public/authenticated security-definer endpoints require endpoint-specific review; multiple permissive policies include intentional owner/admin and public access variants; leaked-password protection requires a Supabase Pro or higher plan. No paid upgrade initiated.

The HostProfile query was corrected to read `accepted` host tags rather than the nonexistent tag status `approved`.
