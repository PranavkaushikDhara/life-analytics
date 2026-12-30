# Life Analytics 2027

A responsive, local-first dashboard for personal health, activity and finances. Six switchable design styles share exactly the same data.

## Quick start

1. Extract the ZIP.
2. Install a current Node.js LTS release (Node 18 or later; a current LTS is recommended).
3. Open a terminal in the extracted `life-analytics-2027` folder, where `package.json` is located.
4. Run:

   ```sh
   npm install
   npm run dev
   ```

5. Visit **http://localhost:5173**. You can also run `npm run build` then `npm start -- --dist` for the production build.

The included `dist/` directory is the prebuilt production output. For a basic offline preview, open `dist/index.html` directly in a current browser. Browser storage behavior for file URLs can vary, so use the local HTTP server for real tracking and testing.

The dashboard opens with clearly marked illustrative demo data. Click **Start tracking** to remove the sample records and start with a blank workspace. All sample records, including any records added before leaving demo mode, will be removed. Your selected style and target preferences are retained.

## Features

- Overview with steps, weight, sleep, water, workouts, monthly expenses, salary and cash flow.
- Six designs: Apple-inspired minimal (original branding), premium dark, Bento grid, glassmorphism, professional analytics, and calendar-centric.
- Daily log with editable records, notes and date navigation. A blank metric means unlogged, not zero.
- Multiple workouts per day, with category, duration, optional calories and exercise notes.
- Income and expense transactions with category, amount, date and notes. Add, edit and delete.
- Monthly cash flow, spending breakdown, budget usage, salary received, savings rate and year-to-date net savings.
- Seven-day, 30-day, 90-day and year-to-date trends; calendar with day-by-day records.
- Custom goals for steps, target weight, sleep, hydration, workout days, expenses and net savings.
- Full JSON backup and restore. Separate CSV exports for daily metrics, workouts and finances.
- Preferences: display name, styling and currency display.
- Responsive desktop, tablet and mobile layouts.

## Data model and privacy

This app intentionally has no login, cloud database, API key, health integration or bank integration. All data is manually entered and stored in the current browser's localStorage. The website's static code can be publicly reachable, but the records you enter are not uploaded to the host.

Important: localStorage is not encrypted and is available to a person or software that can access the same browser profile. The data belongs to the exact site origin (protocol, hostname and port). Your local development data will not automatically appear on Vercel, a different device, a new domain, or a different browser. Use Settings → Export JSON backup and Import JSON backup to transfer your data. Keep backups in a private, secure location. Clearing browser site data deletes records.

The app starts with demo records solely to show the visual design. Those records are fictional. The profile name and goals are configurable. Changing currency changes display labels, not the underlying amounts; it does not perform currency conversion.

Financial totals show transactions that you actually enter, through the selected date. Cash flow is total income less total expenses; it is not bank balance or investment net worth. Monthly budget and annual savings are editable preferences. Health targets are tracking preferences, not medical advice. The selected-day score averages recorded steps, water, sleep, and completed workout goal percentages. Missing metrics are excluded and each component is capped at 100%. Weekly workout frequency counts distinct workout days, while workout history counts individual sessions.

## Deploy to Vercel with your own account

### Recommended: GitHub import

1. Create a new repository on GitHub (private is preferable).
2. Upload the contents of the extracted project folder into the repository root. At root level, you should see `package.json`, `vercel.json`, `index.html`, `build.mjs`, `src/` and `tests/`.
   - Do not upload the ZIP itself, personal JSON backups or `node_modules/`.
   - The generated `dist/` directory can be ignored in Git because Vercel rebuilds it.
3. Sign in to https://vercel.com under your own account.
4. Open your dashboard and choose **Add New → Project** (or New Project).
5. Connect GitHub if prompted. Select and import your new repository.
6. Verify the settings:

   | Setting | Value |
   |---|---|
   | Framework Preset | Other |
   | Root Directory | repository root (the folder containing package.json) |
   | Install Command | default (no third-party app dependencies) |
   | Build Command | npm run build |
   | Output Directory | dist |
   | Environment Variables | none |

   The included `vercel.json` already defines the build command and output folder, along with security headers.
7. Click **Deploy**. Open the assigned `.vercel.app` URL after the build succeeds.
8. Verify the dashboard loads and switch to your preferred theme. Start tracking when ready. To move local records, export your backup from localhost and import it in the deployed dashboard. Never put personal backups into GitHub or the deployment folder.

Vercel references:
- https://vercel.com/docs/git
- https://vercel.com/docs/builds/configure-a-build

### Optional: command-line deployment

If you prefer, run `npx vercel` from the extracted project directory, sign in, follow Vercel's linking prompts, verify the configuration above, then run `npx vercel --prod` to publish to production. This requires installing the Vercel CLI when prompted.

## Tests

### Automated code tests (no third-party app dependencies)

```sh
npm test
```

This runs the production build, core logic tests, and a simulated-DOM integration harness on the built JavaScript bundle. It checks calculations, date boundaries, missing/zero values, security escaping, data validation, all six themes and seven pages, add/edit/delete workflows, preference changes, backup import/export, corrupted or unavailable storage, and more.

### Real Chromium browser suite

For a complete rendering/interaction check on your own machine:

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser_test.py
```

The script builds the production output, starts a temporary local server, opens a fresh Chromium browser profile, and runs desktop/mobile layout and interaction checks. It visits all six themes and seven pages, checks horizontal overflow, verifies record workflows and downloads, and saves 12 full-page screenshots in `test-results/`. On Windows, use `py` instead of `python` if needed. You may set `CHROMIUM_EXECUTABLE` to the path of a compatible locally installed Chromium binary.

Browser suite status at delivery: **not executed end-to-end**. The build environment did not have a functioning Chromium executable, and its connected browser could not reach the local server. The code and simulated-DOM tests passed. Inspect the screenshots and browser test results before deploying.

### Manual acceptance checklist

- Check every design at laptop, desktop and phone widths. No card clipping or horizontal page overflow.
- Confirm the seven sections navigate correctly and the mobile menu opens/closes.
- Use Start tracking. Add a daily record, reload, verify it persists, and edit/clear it.
- Log two workouts on the same date; verify two sessions but one distinct workout day.
- Record income and multiple categorized expenses. Verify the totals, budget and net cash flow.
- Change the calendar date, including month/year boundaries; confirm the correct daily record.
- Change goals and currency/style preferences; verify the dashboard updates.
- Export a JSON backup. Clear records only after backing up. Restore the backup and confirm all records return.
- Export all three CSV files and open them in a spreadsheet application.
- Test with the browser console open. Review any JavaScript errors or failed resource requests.
- Repeat a smoke test on the deployed Vercel URL. Confirm records are stored separately from localhost.

## File map

- `index.html`: development HTML shell.
- `src/core.js`: date, formatting, analytics, validation, backup and CSV logic.
- `src/ui.js`: icons, chart, panel and progress renderers.
- `src/app.js`: screens, data entry, interactions and browser storage.
- `src/styles.css`: responsive design and six theme/layout variants.
- `build.mjs`: builds the production bundle into `dist/`.
- `server.mjs`: dependency-free local static server.
- `vercel.json`: deployment configuration and security headers.
- `tests/`: core, simulated-DOM integration and real browser tests.
- `QA_REPORT.md`: recorded test results and limitations.
