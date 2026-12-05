# UdyamMitra (उद्यम मित्र)

UdyamMitra is a business management web app for Indian MSMEs and healthcare practices. It connects sales, purchases, inventory, expenses, and banking to party balances and financial reports. A dedicated clinic workspace adds patient billing, pharmacy stock, and clinic finance.

[Hosted app](https://udyammitra.vercel.app/) · [Project checkpoints](PROJECT_CHECKPOINTS.md) · [Feature checklist](FEATURE_CHECKLIST.md) · [Testing guide](TESTING.md) · [Clinic workflows](clinic-feature.md)

## Project status

**Checkpoint 41 — Inventory Extensions is complete and verified locally.** Verification included 264 automated tests, six signed-in Edge tests, and the Node.js 24 production build. The project checklist tracks hosted and provider verification separately.

**Next checkpoint: 42 — Clinic Reconciliation and Finer Roles.** It covers clinic payment matching and narrower access for reception, pharmacy, doctors, and finance. [Checkpoint roadmap](PROJECT_CHECKPOINTS.md)

## What the app does

| Area | Available workflows |
| --- | --- |
| Workspace and team | Email/password and Google sign-in, password recovery, workspace switching, team invitations, and module-level access for staff. |
| Sales | GST invoice calculations, branded invoice PDFs, UPI QR codes, quotations that convert into invoices, collections, and linked credit notes. |
| Purchases and inventory | Purchase orders, partial receipts across multiple bills, supplier payments, linked debit notes, multi-godown stock, adjustments, transfers, and item imports. |
| Inventory catalog | Workspace-unique barcodes, alternate-unit conversions, separate variant and batch stock, expiry checks on sales, and XLSX export and import. |
| Parties and bookkeeping | Customer and supplier ledgers, contact imports and exports, operating expenses, inventory-loss posting, and private receipt attachments. |
| Banking and reports | Manual bank and cash accounts, CSV statement imports and reconciliation, financial statements, saved report snapshots, and PDF, CSV, and Excel exports. GSTR-1 output is available as a review draft. |
| Recurring transactions | Weekly or monthly invoices and expenses with a workspace-selected time zone, manual checks for due records, and cancellation of future occurrences. |
| Approvals and reminders | Optional owner approval for staff's manual purchase bills and expenses, business audit history, and an in-app inbox for invoice and low-stock reminders. |
| Workspace data | Private monthly accountant workbooks and signed backups that restore business records and eligible receipts into a new workspace. |
| GST workflows | GSTR-2B review for regular B2B purchases, standard filing dates, and e-invoice and road e-way bill request JSON with manual portal-result tracking. |
| Clinic workspace | Patient, doctor, and service directories, clinic billing and collections, refunds, pharmacy stock and expiry tracking, supplier purchases, expenses, and clinic reports and audit history. |
| AI tools | Local answers to common bookkeeping questions, optional NVIDIA NIM assistance, and receipt or item extraction for review before saving. |

## Get started

### Requirements

- Node.js 24 and npm. The repository includes a lockfile for `npm ci`.
- A Firebase project with Cloud Firestore and the Email/Password and Google Authentication providers enabled for the sign-in methods you use.
- Java 17 for the repository's Firebase emulator suites. [Testing guide](TESTING.md#1-local-test-workflow)

### Install and run

```bash
git clone https://github.com/shubhammukherjee17/UdyamMitra.git
cd UdyamMitra
npm ci
```

Create `.env.local` in the repository root. Copy the values from your project's Firebase web app configuration.

```dotenv
NEXT_PUBLIC_FIREBASE_API_KEY=your_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id
```

Use the same Firebase project for the browser SDK and Firebase Admin. For server-side routes, set `FIREBASE_ADMIN_SERVICE_ACCOUNT` to the service-account JSON in the server environment, or use Application Default Credentials in environments that support them. Keep credentials and provider secrets in local or hosted environment settings. [Firebase Admin setup](https://firebase.google.com/docs/admin/setup)

| Feature | Additional configuration |
| --- | --- |
| Expense receipt attachments | Provision a private Cloud Storage bucket and set `FIREBASE_STORAGE_BUCKET` to its name. The server also accepts `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` as a fallback. Give Firebase Admin access to manage receipt objects and publish the Storage rules. |
| Scheduled jobs | Set a random, Production-only `CRON_SECRET` of at least 16 characters. Recurring postings, reminders, and accountant exports share it. |
| Workspace backups | Set a separate, stable server-only `WORKSPACE_BACKUP_SECRET` of at least 32 characters. Recovery needs the same key used to sign the backup. [Backup and restore workflow](TESTING.md#back-up-and-restore-a-workspace) |
| Cloud AI and document extraction | Set the server-only `NVIDIA_API_KEY`. Staff need the relevant workspace permission. |
| Optional automated invitation email | Set `APP_URL` to the deployed HTTPS origin and configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, and `SMTP_PASS`. The team page also provides an invitation link and a Gmail draft option. |

For password recovery on a hosted app, add the app hostname to Firebase Authentication's authorized domains. [Firebase email action settings](https://firebase.google.com/docs/auth/web/passing-state-in-email-actions)

```bash
npm run dev
```

Open [the local app](http://localhost:3000). If you use a separate Firebase project for development, publish this repository's rules and indexes to that project so the same queries and access controls apply.

## Deploy on Vercel

1. Select the intended Firebase project and publish the [Firestore rules](firestore.rules) and [indexes](firestore.indexes.json). The index definitions are configured separately from rules. In Firebase Console, the Rules tab accepts the contents of `firestore.rules`.
2. For receipt attachments, provision the private bucket, publish [Storage rules](storage.rules), and configure the bucket environment variable.
3. Configure the matching Vercel environment, including Firebase Admin credentials. Set the Production cron secret if you are enabling the daily jobs in [vercel.json](vercel.json).
4. Deploy and smoke-test sign-in, ledger posting, approvals, and the reminder inbox in a test workspace. Verify receipt upload and download and the scheduled jobs after enabling those features. Use the project checklist for the remaining hosted verification. [Release checks](TESTING.md) · [Vercel cron configuration](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)

With the Firebase CLI authenticated, the Firestore deployment can be scoped to a project explicitly:

```bash
npx --yes firebase-tools@14.27.0 deploy --only firestore:rules,firestore:indexes --project YOUR_FIREBASE_PROJECT_ID
```

After provisioning Storage, publish its rules with the same project ID:

```bash
npx --yes firebase-tools@14.27.0 deploy --only storage --project YOUR_FIREBASE_PROJECT_ID
```

## Test and build

```bash
npm run lint
npm run test:all
npm run build
```

`npm run test:all` runs the unit, Firestore and Storage rules, AI, and Auth suites. Auth test files run one at a time against a shared emulator, while individual tests still exercise concurrent requests.

Run the signed-in browser suite after the other emulator suites finish:

```bash
npx playwright install chromium
npm run test:browser
```

On Windows, you can set `$env:PLAYWRIGHT_CHANNEL = 'msedge'` to use an installed Edge browser. The emulator suites and signed-in browser tests use demo Firebase projects and synthetic records. [Ports, fixtures, and feature retest steps](TESTING.md)

## Architecture and repository

The interface uses Next.js App Router, React, TypeScript, Tailwind CSS, and Zustand. Firebase Auth identifies users. Firestore rules govern direct client access, while Next.js route handlers verify identity and workspace permissions before using Firebase Admin for privileged operations. Financial postings use transactions where ledger, payment, inventory, or audit changes must be saved together.

| Path | Purpose |
| --- | --- |
| [`app/`](app) | Public pages, signed-in workspaces, and server route handlers |
| [`components/`](components) and [`hooks/`](hooks) | Shared UI, authentication, and workspace behavior |
| [`lib/`](lib) | Ledger, inventory, reporting, clinic, AI, and scheduling logic |
| [`store/`](store) | Client workspace state |
| [`tests/`](tests) | Automated rules, Auth, AI, and browser coverage |
| [`firestore.rules`](firestore.rules), [`firestore.indexes.json`](firestore.indexes.json), and [`storage.rules`](storage.rules) | Firebase access and query configuration |

See [SECURITY.md](SECURITY.md) for reporting a security issue.

## Contributing

Create a focused branch, run the relevant checks from the testing guide, and describe the verification in your pull request. Include Firebase rule or index changes alongside the features that use them.

## License

MIT. See [LICENSE](LICENSE).

Built by Shubham Mukherjee.
