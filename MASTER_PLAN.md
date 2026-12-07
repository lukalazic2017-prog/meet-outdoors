# MeetOutdoors — master plan

Updated 2026-12-06. Status: verified = inspected directly; installed = database objects exist, not end-to-end tested; reported = prior conversation, needs source audit; pending = not yet verified/implemented.

## Rules
- Work on premium-redesign; no merge to main without approval.
- Preserve data and existing functionality; no synthetic production bookings. Full end-to-end testing at end; verify individual changes structurally.
- Four categories: adventure, accommodation, rental, service. User pays host directly; first three completed bookings per host commission-free, then 10% per prior project decision; monthly host invoices. No new online payment model without agreement.

## Checkpoint
- React: prior checkpoint 26.26, reported; next 27.1. Direct repository inspection confirms Create React App (react-scripts), React 19, Supabase client, QR rendering and ZXing dependencies; PWA manifest exists. Do not assume Vite.
- Database: 27.33.13.4 installed: private.sync_offer_booking_package, private.sync_offer_variant_booking_package, private.trigger_sync_offer_packages, private.trigger_sync_offer_variant_packages; two enabled sync triggers. Existing capacity guards and partial unique indexes confirmed. No offers/variants at installation. Full behavior not yet tested.
- Accommodation sync functions installed earlier. Audit nullable currency handling and exact partial-index conflict predicates before release. Audit shared capacity, concurrency, active flags and booking guards across categories.

## Required work (audit existing implementation before changing)
- [ ] Complete booking database, availability/calendar, shared and independent capacity, pricing/duration, booking lifecycle, cancellation, contact gating, QR redemption, disputes, verified reviews.
- [ ] Commission, monthly invoices, host financial dashboard and admin controls; verify first-three rule.
- [ ] Marketplace requests/offers and booking linkage; user/host profiles, notifications, chat, saved items, verification, search and filters.
- [ ] Auth: Google, password reset, account security and permissions; audit existing implementation.
- [ ] PWA: service worker audit, Web Push subscriptions, authenticated server-side delivery, preferences, deep links, offline fallback, update lifecycle, icons/splash and supported badges. Android and installed iOS PWA support; permission required.
- [ ] Transactional email: provider/domain setup, secure QR ticket on confirmed booking, reminders, cancellations, auth emails; idempotency, retries, localized templates. Provider credentials via secure secrets only. Resend proposed, not yet configured.
- [ ] React integration of all four categories and dashboards; premium responsive design across every page, accessibility and performance.
- [ ] Localization: Serbian, English, German; persisted preference, translated UI, errors, emails and notifications.
- [ ] SEO, public pages, security/RLS, backups, observability and production readiness.
- [ ] Full end-to-end testing; enable previously disabled scheduled jobs only after verification; launch approval.

## Optional proposals (not approved scope)
Apple login, loyalty, gift cards, AI planner, coupons, dark mode, additional languages. Confirm business implications before implementation.

## Change log
- 2026-12-06: Supabase connection established; 27.33.13.4 migration applied and objects verified. No existing rows changed. GitHub branch and package/manifest inspected. Next: resolve booking sync edge cases and audit capacity enforcement.

- 2026-12-06: 27.33.13.5.1 migration installed: corrected accommodation unit partial-index predicate, nullable currency fallback for inactive packages, nullable offer activation and conflicting variant duration bounds. 27.33.13.5.2 audit: shared/independent resource keys, capacity calculation, insert guard and immutable booking schedule/quantity already exist. No duplicate functions created. Concurrency and end-to-end behavior remain untested; audit lock ordering and parent/child transitions before release.

- 2026-12-07: Booking/finance readiness release: versioned host commercial consent, private host billing and administrator issuer details, booking contact permissions, active host eligibility, resource availability and all four category settings, finance panels, immutable invoice snapshots and printable PDF, manual invoice void/replacement and payment/audit logs. Applied `booking_finance_readiness` and `booking_finance_audit_fix`. Rollback smoke test passed all four categories, availability/pricing, cancellation, duplicate/over-capacity, contact gating, first-three + 10% commission trigger simulation, manual invoice draft/issue/void/partial/full payment. No fixture records persisted. React production build passed without ESLint diagnostics (pre-existing ZXing sourcemap and browser-data warnings). Existing host profile reminder stays active; all five booking/finance cron jobs remain disabled explicitly. Real host commercial consent, complete offer duration, real billing details, fiscal/accounting requirements and live time-elapsed QR/outcome E2E must not be inferred or fabricated.

- 2026-12-07: Transactional invoice emails: `invoice_email_delivery` migration queues each issued invoice privately; verified Auth recipient, admin-only Edge Function, service-role send claims, provider idempotency, manual retry and safe synthetic test to admin or explicit test address. Deployed `invoice-email` v2 (JWT required); tested SQL rollback and mock provider. Requires actual `RESEND_API_KEY` and `INVOICE_EMAIL_FROM` secrets, with a verified sender domain. Provider acceptance is not confirmed inbox delivery. No emails sent in tests, no production invoices created, and all five existing booking/finance cron jobs remain disabled. Invoice issue in the admin panel attempts delivery immediately; if the browser leaves, the durable queue allows manual retry.

- 2026-12-07: Phase 4 release QA: public home, featured hosts, Ibarska adventure, host profile, login/recovery routes and anonymous admin protection inspected in live browser. Fixed PKCE recovery handling before React mount (installed auth-js automatic exchange drops the recovery redirect type); ordinary sessions cannot unlock reset, authorization is scoped to the verified session and expires. Kept existing reset email request unchanged. Added race-safe auth/profile loading and retry, old navigation redirects, a not-found screen and clearer closed-booking wording. Automated UI/unit coverage added for recovery purpose, expiry, session change and concurrent sign-out/profile requests. Six existing database rollback suites re-run successfully (auth/Google legal onboarding, map, notifications, booking prerequisites, full finance, email outbox). No real booking, email or invoice was sent/created. PWA navigation uses network with offline-only fallback; no authenticated API response caching. Full multi-device/mobile and authenticated browser E2E still require a real test account and a willing host, real billing/issuer details, and host commercial opt-in. Booking/finance scheduled jobs remain disabled; existing host profile reminder remains active. No automatic activation.
