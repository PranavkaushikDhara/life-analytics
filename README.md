# Life Analytics 2027 — v3.2.0 · Feature preferences and reports

This is an additive upgrade of the Google-authenticated v2 dashboard. All six themes and manual health, finance and workout records remain supported. Read README-v2.md for initial Google / Neon setup if needed. No real credentials or financial data are included in this package.

## Upgrade from v3.1.4

1. Export a JSON backup in Settings before updating.
2. Review and merge the changed files into your existing GitHub project; do not replace newer customizations blindly. Run `npm ci` and `npm test` using Node 22, then push your production branch to trigger Vercel.
3. Open Settings > Tracking features and switch modules on or off. Overview and Settings are always available. Account preferences synchronize with the existing cloud dashboard JSON; no schema migration or new environment variables are required.
4. Hiding a feature does not delete records or disconnect linked banks. Re-enable it to view records again. To stop bank syncing, disconnect institutions in Finances before hiding the module. Older app versions strip feature preferences on save, so avoid rolling back while relying on these settings.
5. Reports use one date-range control, responsive chart sections, readable expense legend rows and full-width record tables. Long month ranges scroll inside the chart.

QA: build and the core/UI automated tests passed. Full server/DB/Plaid suite and real-browser regression could not run in the packaging environment because required dependencies and the Chromium executable were unavailable. Run `npm test` and `python tests/feature_browser_test.py` (with Playwright Chromium installed) in your checkout before deploying.

## Upgrade from v3.1.3

- **Rent + Utilities** combines rent, electricity, gas, water, Wi-Fi/internet and mobile bills. **Household** covers furniture, lamps, home supplies and home improvements, separately from rent, groceries and general Shopping.
- Past Rent, Electricity, Wi-Fi and Mobile bill category labels are grouped automatically, including existing manual records, stored bank classifications, merchant rules and payment splits. Home & household becomes Household. Amounts, dates, merchant notes and split allocations are preserved. Original category labels are merged when manual records are next saved; export a backup before deployment if you need the old labels.
- On Finances, select **Add manual expense** or **Add manual income** in the page header. Enter the date, amount, category and optional merchant/note, then select Save transaction. Expense records can also be split; manually entered records can be edited or deleted in the ledger. Manual and bank records both affect totals, so avoid entering the same bank payment twice.
- Push the updated application files to your existing GitHub production branch and let Vercel redeploy. No database migration, credentials or bank reconnection required. Older app versions do not understand the new category labels.

## Upgrade from v3.1.2

Shopping is a separate expense category for everyday retail purchases, such as clothes, footwear, electronics and online shopping. It is available in manual entries, imported bank transaction categorization, payment splits, expense summaries, reports and CSV exports. Automatically classified general merchandise now suggests Shopping rather than Luxury, with a review flag. Specific categories such as Groceries, Household and Subscriptions still take priority; manually assigned categories and remembered merchant rules remain intact.

Replace the application files with v3.1.4 (review changes first if your project is customized). Push to the production branch and let Vercel redeploy. No database migration, new variables or bank reconnections are required. Do not downgrade after saving new categories.

## Upgrade from v3.1.1

Replace the application files with v3.1.4 and push to your production Git branch to rebuild on Vercel. For a customized project review the cumulative changes before applying. Do not change database credentials, environment variables or bank connections. No database migration is needed. Do not roll back to an older version after saving the new categories, because earlier validators do not recognize them.

New expense categories:
- **Self care**: grooming, haircuts, skincare, beauty and other personal care. Plaid transactions tagged Personal Care are now suggested here, flagged for review. Medical expenses remain under Health.
- **Subscriptions**: recurring streaming, software and similar service charges. Explicit subscription descriptions and recognizable services (such as Netflix, Spotify, iCloud and ChatGPT) are suggested as Subscriptions and flagged for review. This is a merchant/description heuristic, not an automated recurring-payment product. Ambiguous transactions can be categorized manually and remembered for the merchant.

Both categories are supported in manual expense entry, bank categorization, payment splits, summaries, reports and CSV exports. Existing manual categories, splits and remembered rules stay as assigned. Previously auto-classified bank transactions may move to these categories on the next dashboard refresh; the overall amount spent does not change.

## Upgrade from v3.1 (scroll fix)

If you already installed v3.1, replace the project files with v3.1.4 and push to your production Git branch. To apply only the functional fix to a customized v3.1 checkout, review and replace `src/app.js`; the build regenerates the bundled assets. No new Vercel variables, database migrations, authentication configuration or Plaid reconnection are needed. Existing records and overrides remain unchanged by deployment.

When saving a category, exclusion or split, the imported transaction list retains its filter, current page, document scroll and local table scroll. The edited row is kept at the same viewport position where possible. If its new classification removes it from the current filter, the nearest remaining row is used; the page is clamped if it no longer exists. Cancelling or returning from a failed save also preserves your place. Intentional navigation between dashboard screens still scrolls to the top.

## Upgrade from v3.0

Back up your records and replace the project files with v3.1.4 (see step 6 below). No database migration or new environment variables are required if v3.0 was already set up. Do not downgrade after saving new split allocations. Fix a login origin error by setting the Production `APP_URL` to the stable site origin, updating Google's exact authorized redirect URI to that origin plus `/api/auth/callback`, and redeploying. For this project the origin is `https://life-analytics-three.vercel.app`. The Plaid OAuth redirect URI is the same origin plus `/`.

## Splitting a payment

From Finances, choose **Split** next to a posted debit or manual expense. For a new manual expense, choose **Split payment** as the category. For a $50 Walmart purchase, enter Groceries $40 and Household $10 with the optional note Lamp. Add or remove allocations (2–12), or use **Fill remaining**. The remaining balance must equal zero before saving. Edit the split later or select a single category to clear it. The total is counted only once, and the category breakdown and finance CSV use the allocated amounts. The CSV repeats the original Payment ID for its allocation rows. 

## Upgrade an existing v2 deployment

1. Back up current manual records using Settings > Export JSON backup in the existing app.
2. In your **existing** Neon project, use SQL Editor on the production branch and run the entire `db/plaid.sql` script. This is additive and idempotent. It creates three new tables: `la_bank_items`, `la_bank_flows`, `la_bank_rules`. Do not delete existing Google or dashboard tables. For a new install, use the complete `db/schema.sql` instead.
3. Create or open your [Plaid Dashboard](https://dashboard.plaid.com/). Verify that the Transactions product is available, the intended environment is enabled, and the institution is supported. For real bank data use the production secret and set PLAID_ENV to production. For initial simulated testing use sandbox credentials and PLAID_ENV=sandbox. Sandbox imports are isolated and excluded from real dashboard financial totals.
4. In Plaid Dashboard > Developers > API / Allowed redirect URIs, register the exact stable production HTTPS origin plus a trailing slash, e.g. `https://your-actual-domain.vercel.app/`. This is the Plaid Link bank OAuth return address; your existing Google OAuth callback stays at `https://your-actual-domain.vercel.app/api/auth/callback`. The app resumes the same short-lived Link token after redirect in the initiating browser tab. If an embedded webview opens a separate tab and loses its session, start the connection again from a regular browser. Verify your domain in Vercel project Settings > Domains. Plaid may require application details or institution-specific production approval.
5. Keep all five v2 Production environment variables already present. Add the following under Vercel project Settings > Environment Variables, scoped to Production (case-sensitive):

| Key | Value |
|-----|-------|
| PLAID_CLIENT_ID | Plaid client ID |
| PLAID_SECRET | matching sandbox or production Plaid secret (sensitive) |
| PLAID_ENV | production for real accounts, sandbox for test accounts |
| PLAID_TOKEN_ENCRYPTION_KEY | 64 hexadecimal characters, randomly generated (sensitive) |
| CRON_SECRET | independent random secret for the daily Vercel schedule (sensitive) |

Generate the encryption key locally using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Run the same command a second time for a separate CRON_SECRET. Keep a secure private backup of the encryption key. Do not paste the secrets into chat, into a Git repository, into browser code, or into README. Changing or losing the encryption key makes existing bank access tokens unreadable; disconnect using the old key first if you plan to rotate it.

6. Extract the ZIP and copy **the extracted project folder contents** into your existing Git checkout. Preserve .git, all custom code changes, and any private local config. Review changes before committing. Vercel uses Framework Other, Node 22.x, `npm run build`, and dist output. API files are in root api/. Use `npm ci` and `npm test`, then commit and push. Vercel redeploys after the push. Environment variable changes only take effect on a new deployment.
7. Sign into the stable production URL with your approved Google account. Open Finances > Connect bank. Plaid Link handles bank authentication and consent. Select the accounts you wish to import. The application asks only for Transactions and does not initiate payments, transfers or account changes.
8. Wait for institution history to populate; click Sync when necessary. The first Link request asks for 180 days of transactions, subject to bank availability. Daily Vercel cron is configured for 12:00 UTC, with Hobby plan timing tolerance. It retrieves available updates, not a paid forced bank refresh. Check the last checked time and connection errors. If an institution requires reauthentication, use Reconnect. 

## Finance and classification

- The bank connection card shows institution and masked account information, last synchronization check and errors. Review imported transactions (All / Review / Excluded / Pending) with pagination and CSV export.
- Salary is detected using the Plaid income/wages category. Existing categories include Rent + Utilities, Car, Groceries, Household, Shopping, Luxury, Health, Self care, Subscriptions, Dining, Travel, Other, Salary, Bonus, Freelance, Other income. Plaid categories and merchant hints are mapped to them. Corrections can be remembered for the same merchant and debit/credit direction; the stored rule applies to matching transactions unless they have an individual override. 
- Pending transactions and identified transfers/credit-card repayments are excluded. A posted transaction replaces its matched pending record; changes/removals are processed incrementally. Unknown or low-confidence categories may require review; review excluded transfers in case an actual expense was flagged. Refunds recognized as expense types reduce expenses. Split expenses support 2–12 allocations and must add up to the original posted debit or manual expense. 
- Bank data contributes to dashboard, finance, calendar, goals, reports and combined finance CSV in Production (not Demo or Sandbox), only for transactions matching the profile currency. No FX conversion. Sandbox records are viewable only in the import panel and do not inflate actual totals.
- Matching manual date/amount/category entries (or same date/amount where a split is involved) are flagged as possible duplicates, not automatically deleted. Review them and remove the redundant manual entry or exclude the imported record. No automatic fuzzy matching or guarantee that all transfers are recognized.
- Disconnect revokes the Plaid Item and removes imported history for that connection from the app. Export the separate imported bank CSV beforehand if desired. Merchant rules remain for future connections. One connection per institution per user to limit duplicate bank imports (multiple accounts can be selected within a connection); up to 10 connections. 
- Existing v2 JSON backups are still valid and restore only manual dashboard state. Imported records and their rules are stored separately and not restored through JSON. Finance CSV exports combined included transactions; imported CSV includes bank history and exclusions. Clear manual records / load sample data does not erase bank connections. 
- Built for personal use, not a financial ledger or multi-tenant financial product. Each bank connection uses a versioned JSONB transaction snapshot with the cursor committed atomically. Limit 12,000 transactions per connection, 3.5 MB bank API response; no silent truncation. A future larger deployment should use a normalized transaction ledger and paginated reporting. Daily jobs may time out with many accounts or very large initial syncs; individual Sync controls remain available. No webhook-based real-time sync.
- Plaid API credentials never reach the browser. Access tokens are encrypted using AES-256-GCM with owner/item context and held in server-only Neon tables. Bank actions require the authenticated Google account and same-origin checks; CRON_SECRET protects scheduled updates. Transaction data is not application-level end-to-end encrypted. Enable MFA on Google, Plaid, Vercel and Neon, and securely retain the encryption key. Do not use production credentials in sandbox development.

## Production acceptance checks

1. Confirm the migration and new environment variables.
2. Sign in, connect a bank using Plaid Link, verify the last checked time and masked account.
3. Verify at least one posted transaction and manually compare its date, amount, sign/currency and category against the bank.
4. Correct a category, optionally remember the merchant, split a debit; reload and verify.
5. Verify salary and expenses on the main dashboard, and verify transfers/pending records are excluded.
6. Verify the same account sees imported data on a second device; unapproved Google users cannot view data. 
7. Test manual Sync, verify no duplicate records; check Vercel cron logs next day. Reconnect only if required.
8. Export CSV; disconnect a disposable test connection and confirm it is no longer listed in Plaid as connected and its imported records are removed.

## Local test / QA

```bash
npm ci
npm test
```

For browser tests use Python and Playwright:
```bash
python -m pip install playwright
python -m playwright install chromium
python tests/browser_test.py
python tests/scroll_browser_test.py
```

The QA server is local-only with mocked identity and Plaid providers plus embedded PostgreSQL. No real account or bank credentials are used. For real Plaid Sandbox testing you must configure a separate development database / environment and Google callback. See QA_REPORT.md.

Official docs: [Plaid Link Web](https://plaid.com/docs/link/web/), [Plaid OAuth](https://plaid.com/docs/link/oauth/), [Transactions Sync](https://plaid.com/docs/api/products/transactions/), [Vercel Cron protection](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs).
