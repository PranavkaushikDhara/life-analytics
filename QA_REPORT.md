# Life Analytics 2027 v3.1.1 — QA report

Automated tests:
- 46 tests covering the original dashboard, Google authentication, embedded PostgreSQL persistence, version conflict handling, Plaid environment validation, AES-GCM token encryption/tamper prevention, classification (income, refunds, pending, transfers, electricity, rent, Wi-Fi, groceries), atomic cursor pagination and mutation retry, account isolation, single-use flow, duplicate institution cleanup, category corrections and merchant rules, splits, protected scheduled sync, reconnect, disconnect, and HTTP authorization/origin enforcement.
- Real Chromium browser suite with a mocked Google sign-in and mocked Plaid SDK / provider, connected through actual server endpoints and embedded PostgreSQL: connect, verify salary/expense/net totals and transfer exclusion, multi-category imported splits, the $50 Walmart manual expense ($40 groceries + $10 household lamp), invalid allocation rejection and exact remaining balance, split editing, deletion, unchanged total, reload, verify another browser for the same account, verify isolation with a different account, disconnect, all six themes and seven pages at desktop and mobile widths, JSON download and sign-out. 
- Existing Google/Neon functionality is not replaced. No database migration needed when upgrading from v3.0. Additive database migration tested against real embedded PostgreSQL, not production Neon.

Limitations:
- Real Plaid production/sandbox credentials, institution OAuth/consent and live Neon/Vercel runtime were not available; these are required for production acceptance testing.
- Browser UI mock tests do not verify external institution OAuth redirects or Plaid iframe rendering. Plaid Link uses the official web SDK and the specified redirect resume flow.
- Vercel GitHub access failed certificate verification; no repo changes were pushed. Package is based on the previously delivered v3.1 project. No remote Git repository was changed. Review any custom changes before applying.
- Daily sync is periodic (not immediate), uses legacy Vercel Cron configuration and requires CRON_SECRET. Plaid posting delays and Vercel runtime/plan limits apply.
- Category accuracy is heuristic; manual matches are flagged, not silently suppressed. Non-profile currencies and sandbox/demo imports do not affect real totals.

Prior local HTTP smoke test (v3.1): frontend and bundled JS returned 200; unconfigured APIs returned 503; requests for server/Plaid source, database migration and .env returned 404. External Link SDK loading with a genuine Plaid account is still a production acceptance step.


## v3.1.1 scroll-position regression

- 46/46 automated Node tests passed.
- Dedicated real Chromium long-history test passed with 95 synthetic imported transactions, three pages, and a scrollable desktop table. Verified saving a new category, cancel, debit and credit exclusions, a rejected save followed by cancel, mobile split, and a row leaving the Review filter. The row (or nearest surviving neighbor) remained at its previous viewport position within 4 CSS pixels; tested cases restored keyboard focus and retained the second page and active filter.
- No changes to database schema, OAuth, bank APIs, or categorization calculations. Existing data and credentials are preserved when deploying this patch.
- The production website was not modified. Real user bank/Google accounts and Safari were not used for QA.

- Full v3.1.1 Chromium dashboard regression suite also passed: Google mock login, cloud persistence and conflict handling, account isolation, mock Plaid Link, bank sync, multi-category split, manual records, disconnect, all six themes and seven screens at both desktop and mobile sizes, backup and sign-out.
