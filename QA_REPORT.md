# Life Analytics 2027 Cloud v2 — test report

## Automated checks
- `npm test`: 40 tests covering original dashboard calculations and validation, backend authentication/security/SQL persistence, and simulated frontend cloud state.
- Real Chromium browser: mock Google identity provider, embedded PostgreSQL; sign-in, health entry, reload persistence, same-account access across two browser contexts, account isolation, stale-write conflict detection and recovery, all six themes across all seven pages on desktop (1440px) and phone (390px), JSON backup, sign-out and signed-out reload. Layout checks include page overflow and clipped glance values. The test does not use genuine Google OAuth or a hosted Neon database.
- Build: static output in dist plus Vercel API handlers at root api/.

## Required production acceptance checks
1. Confirm the Neon schema is initialized; all four la_* tables exist.
2. Open the configured stable Vercel HTTPS URL; Google sign-in should complete without a redirect mismatch.
3. Try an allowed Google account, then an account that is not approved; confirm the latter is denied.
4. Log daily steps, weight, sleep and water, a workout, one expense and one salary payment; reload and verify the saved entries. Verify access from another signed-in device.
5. Test a simultaneous update from two devices; the stale write should be rejected and reload should fetch the latest state.
6. Confirm sign-out; API access must require a new session.
7. If migrating v1 records, make a JSON backup first and verify counts after import.

Actual Google OAuth, a hosted Neon connection, the Vercel production runtime and deployment have not been verified because live credentials and a configured project were unavailable. The package does not include any customer credentials or live data. 

- Local HTTP smoke test: frontend and JS returned 200; missing config APIs returned 503; direct server source, DB schema and .env requests returned 404.
