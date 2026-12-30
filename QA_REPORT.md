# Life Analytics 2027 v3.1 — QA report

Automated tests:
- 46 tests covering the original dashboard, Google authentication, embedded PostgreSQL persistence, version conflict handling, Plaid environment validation, AES-GCM token encryption/tamper prevention, classification (income, refunds, pending, transfers, electricity, rent, Wi-Fi, groceries), atomic cursor pagination and mutation retry, account isolation, single-use flow, duplicate institution cleanup, category corrections and merchant rules, splits, protected scheduled sync, reconnect, disconnect, and HTTP authorization/origin enforcement.
- Real Chromium browser suite with a mocked Google sign-in and mocked Plaid SDK / provider, connected through actual server endpoints and embedded PostgreSQL: connect, verify salary/expense/net totals and transfer exclusion, multi-category imported splits, the $50 Walmart manual expense ($40 groceries + $10 household lamp), invalid allocation rejection and exact remaining balance, split editing, deletion, unchanged total, reload, verify another browser for the same account, verify isolation with a different account, disconnect, all six themes and seven pages at desktop and mobile widths, JSON download and sign-out. 
- Existing Google/Neon functionality is not replaced. No database migration needed when upgrading from v3.0. Additive database migration tested against real embedded PostgreSQL, not production Neon.

Limitations:
- Real Plaid production/sandbox credentials, institution OAuth/consent and live Neon/Vercel runtime were not available; these are required for production acceptance testing.
- Browser UI mock tests do not verify external institution OAuth redirects or Plaid iframe rendering. Plaid Link uses the official web SDK and the specified redirect resume flow.
- Vercel GitHub access failed certificate verification; no repo changes were pushed. Package is based on the previously delivered v3.0 project. Review any custom changes before applying.
- Daily sync is periodic (not immediate), uses legacy Vercel Cron configuration and requires CRON_SECRET. Plaid posting delays and Vercel runtime/plan limits apply.
- Category accuracy is heuristic; manual matches are flagged, not silently suppressed. Non-profile currencies and sandbox/demo imports do not affect real totals.

Local HTTP smoke test: frontend and bundled JS returned 200; unconfigured APIs returned 503; requests for server/Plaid source, database migration and .env returned 404. External Link SDK loading with a genuine Plaid account is still a production acceptance step.

Final v3.1 verification: 46/46 Node tests passed; final real Chromium suite passed across 6 themes, 7 screens, 2 viewport sizes. The live production dashboard GET probe returned HTTP 400 wrong_origin, not a confirmed database error. Production APP_URL and Google callback must match the production domain before actual Google/Neon/Plaid acceptance tests. No real bank account was connected by QA.
