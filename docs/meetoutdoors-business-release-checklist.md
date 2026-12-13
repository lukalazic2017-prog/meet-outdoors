# MeetOutdoors Business — release contract

All four categories are first-class: adventures, accommodation, services and rentals. No category may be omitted in the release tests. This is a development checklist, not a claim that each item has shipped.

## Onboarding
- [x] Staged: common host business entity/specialty classification (ordinary and Google signup converge on EditProfile; invitation path must be tested).
- [x] Staged: type and specialty displayed on public host profile; no type grants administrative rights.
- [x] Staged: two activity-specific descriptive fields per selected specialty, required by both frontend and server completeness. Existing email/Google profile flow reused; no credential verification implied.
- [ ] Structured legal/licensing information where needed, guided category-specific listing creation and full validation/testing of onboarding.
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
- [x] Staged: one-page Marketplace demand form with four categories and combined ski/stay/adventure plans; temporary same-tab draft restoration after email/Google sign-in or profile completion; no auto-publication.
- [ ] Verify compare/accept/book path, correct reservation code for Marketplace, draft expiry and OAuth flow; complete localized copy.

## Host Business
- [x] Staged: team directory CRUD (add/edit/archive/reactivate), optimized portrait, opt-in public cards; assignment and separate staff schedule are staged below.
- [x] Staged: resource pools, individually linked team members, weekly single-shift hours (Europe/Belgrade), leave/maintenance blocks, per-unit schedule, automatic allocation and host reassignment within a pool; confirmed guest can see assigned staff identity.
- [x] Staged: verified-email invitation/acceptance, seven-day expiry, owner revoke, archive revokes access, existing Google/email accounts, separate read-only confirmed assignment page; opt-in public specialties, languages and self-reported qualifications.
- [ ] Automated invite delivery, actual role/permission matrix for operational edits, staff contact handoff, skill-based selection, multi-shift and multi-timezone scheduling, guest selection of staff.
- [x] Staged: individually tracked equipment, vehicles and spaces in interchangeable pools; multiple required pools per package; fixed or per-unit needs; shared availability cap and atomic allocation for both booking sources, release on cancellation, owner reassign.
- [x] Staged: pickup/return with condition, individual allocated asset snapshots, recorded deposit and final settlement, service history and availability holds on tracked assets. Owner-only, no actual payment processing.
- [ ] Verify cross-offer concurrency, rollback, cancellation, overdue and service blocking, manual edit, archive and schedule locks. Bulk stock entry, public rental/deposit terms and immutable quote snapshot, partial returns, deposit ledger integration, buffers, aggregate inventory overdue handling still pending.
- [x] Staged: owner-only manual client cards, archive/reactivate, search and booking history; manual reservations with permanent confirmation code, source, agreed price, quantities, future edit/cancel/completion, shared capacity checks and calendar. External rows stay outside platform commission and account-based bookings.
- [ ] Verify manual reservation concurrency, all category rules, existing source/variant capacity changes, client data retention, payment linkage and unified reporting. Online guest CRM and automated external confirmations are not yet integrated.
- [x] Staged: atomic replacement of tariff and calendar-block, with existing ownership/overlap checks.
- [ ] Verify tariff and calendar-block direct editing; category CRUD, archive/restore, no destructive loss of historical reservations.
- [x] Staged: business dashboard section navigation; cash receipts/expenses/refunds ledger, void and CSV, independent of commission and payment status.
- [ ] Central dashboard and permissions; daily operations, calendar, offers, teams, resources, customers, invoices, exports for accountant.
- [x] Staged: consent-gated signed-in listing views (one per account/day/listing), owner-only popularity and booking status counts, CSV, renewed consent, monthly business report with separate currencies and booking value, cash receipts/expenses/refunds, rental deposits and net recorded cash.
- [ ] Verify privacy and dedupe, schedule purge (7-day pseudonymous keys/366-day aggregates), verify consent withdrawal and policy copy; true visitor-to-booking conversion and search-interest analytics not implemented. Reconcile monthly reports against booking and cash data, excluded deposit cash flows, and invoice totals.
- [x] Staged: experience media gallery with 20 optimized photos (250 KB max) and 3 videos (10 MB max, client-side 30 sec), dedicated owned public-media bucket, explicit rights acknowledgement, caption/order/listing links, edit/delete and deferred gallery/video loading.
- [ ] Verify storage isolation, quotas, cleanup including orphaned public files, moderation/reporting, mobile media compatibility, server-side duration validation if required, performance and localization.

## Release gate
- [ ] Review and test migrations against isolated staging before applying production. Existing hosts re-onboard where needed; no invented classifications or booking durations.
- [ ] Full matrix: four categories × individual/organization/association where applicable × email/Google × instant/request × create/edit/archive/restore.
- [ ] Test concurrent reservations with shared capacity/team/equipment, timezone/DST, failure and retry, permission boundaries, guest privacy and storage cleanup.
- [ ] Verify invoices/commission, cancellation, QR optional path, email idempotency, and accounting exports.
- [ ] Test mobile and desktop, accessibility, localization, real measured performance, production smoke tests and rollback plan. No main merge until prerequisites pass.

## Current release blockers
No isolated Supabase branch exists; migrations and the email worker are not applied or deployed. Preview frontend cannot be used against the unmodified production database for new flows. Do not merge until migration and role tests pass. The worker must be scheduled securely and verified with a test recipient before automatic delivery. Manual booking/CRM core is staged, but requires database migration and concurrency tests. Shared staff/resource capacity, staff access, rental operations and specialty onboarding are staged but untested; online guest CRM, external payment linkage, actual conversion analytics, media moderation, Marketplace booking-path QA, and production activation remain incomplete. Analytics/gallery/monthly report/demand simplification are staged. No claim of end-to-end readiness.

## Resource acceptance scenarios
- Ski school: 10 members in one pool; private and group lessons share that pool; eleventh overlapping request is rejected when all ten are allocated. Pending bookings hold capacity. Reassignment must reject an occupied member.
- Quad tour: require one guide per booking and one quad per adventure participant; rental and tour offers reference same quad pool. Booking with missing guide or quad rolls back entirely. Adjacent half-open intervals may reuse an asset.
- Rental: one unit per requested quantity; service/maintenance blocks suppress availability; cancellation releases the same unit. Cross-host reads and updates denied.
- Accommodation: shared spaces may be assigned 24/7; room counts and whole-property overlap rules remain in the existing capacity system. Pickup/return and deposit recording are staged; verify before release.
- Weekly shifts are currently a single same-day window in Europe/Belgrade. Multi-day use requires unrestricted resource hours. Existing future bookings must be resolved before changing requirement rules. Test these limits explicitly.

## Employee and rental acceptance scenarios
- An invite must be accepted only from the matching verified email after profile onboarding; use Google and email signup separately. Expired/revoked/archived memberships and blocked accounts cannot read assignments. Guest and employee cannot read host finances via staff endpoints. Confirm no other employer's clients or schedule are disclosed.
- Test pickup during confirmed rental, duplicate pickup, full return, overdue asset, cancellation after pickup, damage/service opening and closure, retained deposit requiring explanation, settlement sums, zero deposit, foreign-host access. Existing future allocations on damaged or overdue assets require owner review; aggregate inventory without allocated assets is not protected by physical asset holds. No automatic charges or refunds.
- Test all eight specialties, switching selections, multi-category profile, existing hosts completing new requirements and standard/Google registration. Business claims are not verification.

## Analytics, gallery, Marketplace acceptance scenarios
- Consent off => no view request; consent on => one authenticated view per day per listing; own listing, inactive listing and unauthenticated accounts excluded. Two owners cannot read each other's reports. No names/IP/search text in reports. Configure and verify purge before launch. Counts are not total traffic or true cohort conversion.
- Monthly reports: compare totals per RSD/EUR separately; count manual and platform bookings, distinguish booked/cancelled value from actual cash; exclude voided entries and separate deposits. Export CSV and reconcile with source ledger; not a statutory accounting report.
- Gallery: upload compressed image, 30-second/10 MB limits in UI, edit caption, reorder, link each category, reject other host listing, delete both metadata and media, check quotas and orphan cleanup. No fetch of gallery until expanded, no video request until clicked; measure real performance. Public bucket requires rights and moderation process; duration not verified server-side.
- Marketplace: all four categories and mixed/ski plans; email and Google login with same-tab draft, expired/cancelled draft, account completion, no automatic publication; compare offers and shared reservation engine end-to-end.

## Final integration audit (2026-12-13)
- Staged fixes: safe /staff login return and booking return through profile completion; working reservation settings navigation; manual bookings can now be associated with cash receipts/refunds, with owner/currency checks and separate export columns.
- Confirmed from existing production schema that Marketplace booking delegates to create_booking_with_policies, and get_my_profile returns the full profiles row; these support shared confirmation references and the new profile fields after migrations.
- Static delimiter check passed for all 14 migration files. This does not validate PostgreSQL syntax, runtime behavior, or authorization.
- Production read-only inspection: 16 host profiles, zero bookings. No existing data changed. No development database branch exists. Branch creation refused pending explicit cost confirmation; do not treat this as a successful migration test.
- Remaining release gates: isolated database migration and rollback tests, host/user/staff role tests, concurrency, real email delivery and worker scheduling, analytics purge scheduling, consent/retention, browser tests for email/Google onboarding, all four categories, localization, and measured mobile performance. No production merge or deploy before gates pass.
