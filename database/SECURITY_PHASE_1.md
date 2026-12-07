# MeetOutdoors — security phase 1 (2026-12-07)

Production changes in this phase:
1. `security_phase_1.sql` — contacts retained exclusively in the protected table;
   compatibility fields on public profiles remain NULL, self-profile RPC merges
   contacts back for the owner. Prevent client privilege escalation, protect
   storage ownership, location/photo/comment moderation, narrowly scoped admin
   RPC, expired suspension recovery, immutable notification fields, atomic AI
   quota counters.
2. `security_phase_1_notifications.sql` — domain-event-backed community
   notifications; no browser permission to create or impersonate system messages.
3. `security_phase_1_maps.sql` — preserve legitimate pending-place cover edits
   while protecting generated geography and prevent check-ins on hidden locations.

Execute these migrations in order; each was applied on the production project
with the corresponding rollback-only assertions. Do not rerun the DDL as-is on
a database that has already applied it. To recheck, run the four
`security_phase_1*_rollback_test.sql` files as an administrative SQL connection. Test fixtures
and data edits roll back. Finance and invoice regression tests remain separate
and require an empty ledger, as documented in those tests.

The Edge Function `meetoutdoors-agent` uses `index.ts` and `security.mjs` with JWT
verification enabled. It validates signed-in sessions server-side, rejects
requests >48 KiB and protects against oversized inputs. The quota RPC is
callable only by the service role. Default policy: 30 requests/user/day, 5/user/minute,
2 guest requests per hashed network hint/day, 30 total guest requests/day,
300 total requests/day, 20 total requests/minute UTC. Each request can make up
to two bounded model calls (weather); this is a request cap, not an exact money
limit. Guests remain able to try the agent; their IP hint is best-effort, so
global caps are independent of any caller-supplied identity. No scheduled jobs
were activated.

```sh
node --test supabase/functions/meetoutdoors-agent/security.test.mjs supabase/functions/invoice-email/invoice-email.test.mjs
CI=true npm test -- --watchAll=false --runInBand
npm run build
```

Financial automation and host booking readiness/consent requirements are
unchanged. Public image URLs continue to work; the new ownership rules prevent
unauthorized modifications, not access to already-public links. Old
ownerless files remain readable but cannot be changed by browser users.
