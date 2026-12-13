# MeetOutdoors automated QA

Public production smoke checks, desktop and mobile emulation. No sign-ins, bookings, data writes, payment or email tests. All non-read HTTP requests are blocked, except explicitly allowed public read RPCs. No privileged credentials needed.

Run from qa/: npm install; npx playwright install chromium; npm test.
The workflow runs on changes to main, this QA branch, and manual dispatch. Reports may contain publicly visible pages; retain for 7 days.
Authenticated end-to-end flows require isolated fixtures and a dedicated non-production database; do not use real host accounts or insert production bookings. OAuth login is not verified by presence of the Google button. A live smoke test does not verify a pending PR build.
