# MeetOutdoors Business — release contract

All four categories are first-class: adventures, accommodation, services and rentals. No category may be omitted in the release tests. This is a development checklist, not a claim that each item has shipped.

## Onboarding
- [x] Staged: common host business entity/specialty classification (ordinary and Google signup converge on EditProfile; invitation path must be tested).
- [x] Staged: type and specialty displayed on public host profile; no type grants administrative rights.
- [ ] Dedicated category-specific onboarding fields and per-category validation: guide/instructor disciplines and qualifications, ski school and association details, accommodation units, adventure requirements, rental stock and pickup/return rules. Separate public info from private billing/legal data.
- [ ] Test role selection, consent, email verification, returning Google users, invitation activation, existing profiles and profile editing in SR/EN/DE.
- [ ] Completion badge automatically reflects server checklist; actual identity/business/licence verification is a separate verified status, never automatically inferred. Review existing active-offer criterion.

## Reservations and communication
- [x] Staged: immutable unique confirmation code for all categories and both direct and Marketplace booking paths.
- [ ] Test pending, instant, manual acceptance, rejection, cancellation, expiry, reschedule; one code throughout, non-authorizing.
- [x] Staged code (not deployed or tested): transactional email outbox and worker.
- [ ] Reliable transactional email outbox with idempotent delivery and retry; guest confirmation and host notification, clear pending vs confirmed, contact and meeting point, timezone, price/payment status, rules, manage-booking link; never leak unrelated data. Test with explicit test recipient.
- [x] Staged: shared immediate receipt with authorized contacts, optional collapsed QR display.
- [ ] Contact unlock on confirmed/approved (existing), improve immediate success screen. Manual check-in and optional QR. Completion and commission integrity independent of QR.
- [ ] Guest UX: accurate search, available date/time/quantity, quote, one confirmation step with prefilled profile, accessible responsive layout.
- [ ] Marketplace: short request, compare offers, accept/book without re-entering data; shared reservation engine.

## Host Business
- [x] Staged: team directory CRUD (add/edit/archive/reactivate), optimized portrait, opt-in public cards; no employee login or assignment yet.
- [x] Staged: resource pools, individually linked team members, weekly single-shift hours (Europe/Belgrade), leave/maintenance blocks, per-unit schedule, automatic allocation and host reassignment within a pool; confirmed guest can see assigned staff identity.
- [ ] Staff invitations/login, role-specific access, skills/languages/qualification validation, multi-shift and multi-timezone scheduling, guest selection of staff, meeting-point and assigned-staff contact/update notices.
- [x] Staged: individually tracked equipment, vehicles and spaces in interchangeable pools; multiple required pools per package; fixed or per-unit needs; shared availability cap and atomic allocation for both booking sources, release on cancellation, owner reassign.
- [ ] Verify cross-offer concurrency, rollback on missing resource, cancellation, manual edit, archive and schedule locks. Bulk stock entry, pickup/return, deposits, buffers, and integrated rental lifecycle still pending.
- [x] Staged: owner-only manual client cards, archive/reactivate, search and booking history; manual reservations with permanent confirmation code, source, agreed price, quantities, future edit/cancel/completion, shared capacity checks and calendar. External rows stay outside platform commission and account-based bookings.
- [ ] Verify manual reservation concurrency, all category rules, existing source/variant capacity changes, client data retention, payment linkage and unified reporting. Online guest CRM and automated external confirmations are not yet integrated.
- [x] Staged: atomic replacement of tariff and calendar-block, with existing ownership/overlap checks.
- [ ] Verify tariff and calendar-block direct editing; category CRUD, archive/restore, no destructive loss of historical reservations.
- [x] Staged: business dashboard section navigation; cash receipts/expenses/refunds ledger, void and CSV, independent of commission and payment status.
- [ ] Central dashboard and permissions; daily operations, calendar, offers, teams, resources, customers, invoices, exports for accountant.
- [ ] Analytics: views and conversion (privacy-safe), search/interest aggregated, offer performance, revenue vs received payments, cancellations, expenses and profitability only from actual recorded transactions. CSV exports and monthly summaries; do not label booking value as profit.
- [ ] Media: host experiences gallery, compressed thumbnails, short opt-in video, no autoplay, deferred fetch, CRUD, consent and moderation.

## Release gate
- [ ] Review and test migrations against isolated staging before applying production. Existing hosts re-onboard where needed; no invented classifications or booking durations.
- [ ] Full matrix: four categories × individual/organization/association where applicable × email/Google × instant/request × create/edit/archive/restore.
- [ ] Test concurrent reservations with shared capacity/team/equipment, timezone/DST, failure and retry, permission boundaries, guest privacy and storage cleanup.
- [ ] Verify invoices/commission, cancellation, QR optional path, email idempotency, and accounting exports.
- [ ] Test mobile and desktop, accessibility, localization, real measured performance, production smoke tests and rollback plan. No main merge until prerequisites pass.

## Current release blockers
No isolated Supabase branch exists; migrations and the email worker are not applied or deployed. Preview frontend cannot be used against the unmodified production database for new flows. Do not merge until migration and role tests pass. The worker must be scheduled securely and verified with a test recipient before automatic delivery. Manual booking/CRM core is staged, but requires database migration and concurrency tests. Shared staff/resource capacity is staged but untested; staff access, online guest CRM, external payment linkage, full analytics, media and Marketplace simplification remain incomplete. No claim of end-to-end readiness.

## Resource acceptance scenarios
- Ski school: 10 members in one pool; private and group lessons share that pool; eleventh overlapping request is rejected when all ten are allocated. Pending bookings hold capacity. Reassignment must reject an occupied member.
- Quad tour: require one guide per booking and one quad per adventure participant; rental and tour offers reference same quad pool. Booking with missing guide or quad rolls back entirely. Adjacent half-open intervals may reuse an asset.
- Rental: one unit per requested quantity; service/maintenance blocks suppress availability; cancellation releases the same unit. Cross-host reads and updates denied.
- Accommodation: shared spaces may be assigned 24/7; room counts and whole-property overlap rules remain in the existing capacity system. Do not claim pickup/return or deposit tracking until implemented.
- Weekly shifts are currently a single same-day window in Europe/Belgrade. Multi-day use requires unrestricted resource hours. Existing future bookings must be resolved before changing requirement rules. Test these limits explicitly.
