# v3.2.0 verification

- Source baseline: saved v3.1.4 release, not the live GitHub HEAD.
- Build passed; 38 core and VM-based UI tests passed, including backward compatibility, sync, disabling, re-enabling, and record preservation.
- Full DB/bank tests blocked by unavailable npm dependencies; browser test blocked by missing Chromium executable. Added browser regression test for responsive report layout and feature switches. No production deployment or live-bank verification was performed.

---

# Life Analytics 2027 v3.1.4 — QA report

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

## v3.1.2 category update

- 48/48 Node tests passed, including new category validation, exact payment allocation, totals, CSV and chart legend, bank-category heuristics, medical/income/transfer safeguards, negative subscription refunds, explicit overrides, remembered rules, and actual PostgreSQL persistence.
- Scroll fix retained without changes. API routes, database schema and deployment credentials unchanged.
- Subscription recognition uses merchant/description hints with review flags; it is not proof of recurring billing. Automatic categories may change for existing bank data. Manual overrides remain authoritative.
- No actual user's Google account, bank or production deployment was accessed.

- Full v3.1.2 Chromium suite passed, including both new categories in imported transaction edits, four-way split, manual expenses, charts, reports, CSV download, all six themes and seven pages on desktop/mobile. Dedicated 95-transaction scroll regression also passed on v3.1.2.

## v3.1.3 Shopping

- 50/50 automated Node tests passed, including Shopping in manual expenses, split allocation and totals, CSV, chart legend, bank classification, explicit overrides, remembered merchant rules and actual embedded PostgreSQL persistence.
- Full real Chromium dashboard regression passed with mocked Google and Plaid providers, including Shopping in manual and imported expenses, five-way split, report and CSV, six themes and seven pages at desktop/mobile sizes.
- Dedicated 95-transaction Chromium scroll regression passed; row position, filters and pagination retained through categorization, exclusions, cancellation, failed saves and mobile splits.
- General merchandise now suggests Shopping for review, rather than Luxury. Existing explicit categories and merchant rules take precedence. No new database migration or credential changes are required.
- No real bank or Google account was accessed, and the update was not deployed to production.

## v3.1.4 Rent + Utilities, Household and manual entry

- 53/53 Node tests passed. New tests verify legacy manual data and backups, unchanged amounts and split allocations, classifications and remembered rules in actual embedded PostgreSQL, merged categories in charts and CSV, utility refunds and independent household categorization.
- Full real Chromium test passed using mocked Google and Plaid with the actual local server and embedded database. Verified both categories in bank categorization, manual expenses, reports and CSV, household allocation in bank/manual splits, manually added income and removal, retained balances, desktop/mobile layouts, all six themes and seven screens. Manually inspected finance header screenshots at 1440 and 390 CSS pixels.
- Dedicated 95-transaction browser scroll regression passed. Prior scroll, focus, filter and pagination behavior retained.
- Older rent, electricity, internet and mobile labels are grouped into Rent + Utilities; Home & household is renamed Household. No database migration required. Original labels of manual records are merged on subsequent saves. Export a backup if the previous category breakdown needs to be retained. No real accounts or production deployment tested.
