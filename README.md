# Life Analytics 2027 · Cloud v2

The six dashboard designs, daily health entries, workouts, expenses, salary, calendar, goals, and reports from v1, with private Google sign-in and persistent Neon Postgres storage.

## Deploy to your existing Vercel project

1. In Vercel, open the existing project and use Storage / Marketplace to provision a Neon Postgres integration. Create a dedicated database and connect it to the Production environment. Verify that the integration added `DATABASE_URL` (the app also supports `POSTGRES_URL`).
2. Open the Neon database SQL Editor. Run the complete [db/schema.sql](db/schema.sql) script. It creates four tables and can safely be run again. Alternatively run the local migration command below.
3. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project. Open **Google Auth Platform**. Configure Branding and Audience; for personal Gmail accounts select External. While the app is in Testing, add your own Google email under Test users. Under Clients create an OAuth client of type **Web application**. In Authorized redirect URIs enter:
   
   `https://YOUR-EXACT-VERCEL-DOMAIN/api/auth/callback`
   
   Use your actual stable production domain, without a trailing slash after callback. Optionally add `http://localhost:5173/api/auth/callback` for local development. The app requests only openid, email, and profile.
4. In Vercel project Settings > Environment Variables, set the following for Production:
   
   | Variable | Value |
   | --- | --- |
   | APP_URL | Exact HTTPS production origin, e.g. `https://life-analytics-example.vercel.app` |
   | GOOGLE_CLIENT_ID | Google OAuth web client ID |
   | GOOGLE_CLIENT_SECRET | Google OAuth web client secret (sensitive) |
   | ALLOWED_GOOGLE_EMAILS | Your verified Gmail address. Separate additional permitted accounts with commas. |
   | DATABASE_URL | Neon connection string, typically provided by the integration (sensitive) |

   Do not commit real credentials or paste them into chat. Do not set secrets in client-side environment variables. No separate authentication secret is required: sessions use random opaque tokens stored as hashes in Postgres.
5. Merge the source files into your existing Git repository (preserve the .git directory, and review any custom changes). Commit and push. Set Vercel Framework Preset to Other, Node.js version to 22.x, Build Command to `npm run build`, Output Directory to `dist`, and use the repository root as Root Directory. The included vercel.json supplies the build and response headers. Vercel deploys the root api/ functions separately. If you change any environment variable, redeploy Production.
6. Visit the exact configured APP_URL. Sign in using the permitted account. Add a test daily record, reload, and open the same URL in another browser or on your phone. Sign in with the same account and verify the record. Sign out. Verify that unapproved accounts cannot sign in.

Official references: [Vercel storage](https://vercel.com/docs/storage), [Neon on Vercel](https://neon.com/docs/guides/vercel), [Google OAuth web server apps](https://developers.google.com/identity/protocols/oauth2/web-server), [Vercel environment variables](https://vercel.com/docs/environment-variables).

## Local development

Use Node.js 22.x.

```bash
npm ci
cp .env.example .env.local
```

Set the values above in .env.local; for local development set APP_URL to http://localhost:5173 and add that callback URI to the Google client. Use a separate Neon development database, not the production database, if you plan to write test records.

```bash
npm run db:migrate
npm run dev
```

Open http://localhost:5173. Keep .env.local private (gitignored). If using Windows PowerShell, use `Copy-Item .env.example .env.local` instead of cp.

## Existing v1 data

A signed-in account starts empty. Existing v1 browser data is not automatically uploaded. In the same browser and at the same origin where the old data is stored, open Settings and use **Import previous browser data** after creating a JSON backup. Alternatively export a JSON backup from v1 before deploying and import it from Settings in v2. Import replaces the current dashboard after confirmation. Export and inspect the backup before removing old browser data. Records in different browsers are not automatically combined.

## Design and security

- Google OAuth authorization code flow with PKCE, state, nonce, and verified ID tokens. Only the configured approved Google accounts can sign in.
- Server-managed sessions, HttpOnly cookies, Secure cookies in production, and logout that revokes the server-side session.
- Every dashboard read/write resolves the account from its authenticated session; clients cannot choose another user's identity.
- Postgres stores one versioned JSONB dashboard document per Google subject, suitable for a personal dashboard. There is a 3 MB request limit. This is not a normalized data warehouse.
- Changes are saved to Neon on each successful update. Other devices see the latest record on login or reload. There is no continuous cross-device push or offline synchronization. Concurrent changes result in a conflict, not a silent overwrite.
- Existing user-entered data is sensitive. Access is account-restricted, but there is no application-level end-to-end encryption. Keep the provider account secured, and export backups periodically. No automatic health platform or bank integrations.

## Testing

```bash
npm ci
npm test
```

The tests include application calculations, validation, simulated authentication, embedded real PostgreSQL SQL behavior, account isolation, session and state enforcement, and client synchronization.

For real browser QA, install Python and Playwright:

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/browser_test.py
```

The browser suite runs a local **test-only** OAuth provider with an isolated embedded Postgres instance. It does not use your credentials or production data. See QA_REPORT.md for scope and live-deployment checks.
