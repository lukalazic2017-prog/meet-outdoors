# Security phase 3 — catalogue and inquiry boundary

Applied to production Supabase on 2026-12-21 with migrations:
- security_phase_3_active_hosts_and_inquiries
- security_phase_3_public_package_capacity_visibility

The catalogue and child units/variants are public only when the parent is published and the host is active and onboarded. Owners keep archive reads; existing administrator visibility is preserved. Blocked or incomplete hosts cannot mutate listings, child variants, or agent capabilities through these policies; inquiry identity and initial status are checked. The capacity RPC applies the same visibility filter without altering its calculation. Existing active offerings before migration: 3 events, 1 package, 2 accommodation listings; none excluded by host status. 

Run `security_phase_3_rollback_test.sql` as database administrator. Synthetic account and listing data is rolled back; no application or email actions are invoked. The test passed in production on 2026-12-21, including guest and authenticated access, archive ownership, spoofed inquiry identity/status, cross-account mutation, suspended/incomplete hosts, and public capacity visibility.

No finance or booking activation changes. Remaining work: separate public profile projection from internal account metadata without breaking dependent UI, review each remaining exposed SECURITY DEFINER endpoint and abuse controls, enable leaked-password protection if supported, and exercise authenticated flows end-to-end.
