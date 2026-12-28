# UdyamMitra release audit

## Phase 1F.6 · Account lifecycle and operator procedures

Account & privacy is available directly at /account and from the workspace sidebar, including staff accounts. The service derives identity from a verified Firebase token. Downloads contain selected sign-in metadata, personal profile fields and privacy state. They do not include accounting data. Workspace owners use Settings → Workspace data for accounting exports. Reauthentication is required for export, changes and session revocation. Existing client tokens may continue until expiry after sign-out.

The account-wide AI switch applies on the server before provider use, including document scanning. Local chat still works. Pending deletion pauses provider use without erasing the previous preference. Cancellation restores it. The account timeline stores the latest 20 preference and lifecycle changes. Request references and revisions prevent stale cancellations and duplicate submission. Users can cancel while pending. The original 30-day deadline survives review and release.

### Operator checklist

Assign a primary and backup privacy operator with protected administrative credentials. Check the privacy inbox and queue daily. Verify mailbox delivery separately. Keep operator assignments and approvals in the restricted case log. Never paste service credentials into chat, tickets or version control. Use Node 24 and an approved service account for the intended project. The command below lists at most 50 open cases ordered by deadline. To page forward append the last case reference after list.

```sh
node --env-file=.env scripts/privacy-queue.mjs PROJECT_ID list
```

1. Replace list with `review CASE_ID` to take a pending case. Look up the case in the protected _accountPrivacy collection using deletion.caseId. Verify the account and ownership independently. A reference alone is insufficient. Use `release CASE_ID` before freezing if the user needs to cancel. Check pending requests daily even when health status is green.
2. Resolve ownership and access with authorized people. Check legacy membership documents without uid or status. Resolve outstanding invitations, report links, personal support content, images, external copies, recovery points, reservations, exports and schedules. Check retention obligations and isolate required business records. Document dispositions and any required communications. Never remove a tenant or transfer it based solely on a personal request. Escalate blockers immediately.
3. After verified review, `freeze CASE_ID --reviewed` disables the detached identity and revokes refresh tokens. An interrupted freeze can be retried. This closes the cancellation window. If frozen in error, stop and escalate to the designated administrator. Wait at least 65 minutes, then recheck attachments, sessions and the restricted case log. Verify the project and case again.
4. Only with documented approval, `finish CASE_ID --confirm-permanent-removal` permanently removes the disabled Firebase identity, profile, AI and invitation counters, recovery root and privacy state. The operation checks for owned businesses, indexed active memberships, known legacy paths, profile subcollections and recovery blockers. These checks cannot replace the manual review above. It never recursively deletes a shared workspace. If Auth removal succeeded but Firestore cleanup failed, retry the identical case. Confirm completion in the restricted log.
5. A completion receipt stores case ID and times without account UID, name or email. Receipts expire after 90 days. The existing daily health job removes up to 100 expired receipts per run. Inspect backlog if this cap is reached. The job reports the oldest deadline as clear, pending, due-soon (within seven days) or overdue. scripts/check-jobs.mjs exits nonzero for due-soon or overdue. No email or pager delivery is implied.

Rehearse with local emulators only. The lifecycle tests cover ownership blockers, races, cancellation, disabled accounts, interrupted cleanup, token wait and expiry. Never use real customers as test fixtures.

## Phase 1F.5 · Security, privacy and production checks

- Verify private API and shared report responses have no-store and noindex directives on the hosted domain. Check for no-referrer, frame and object restrictions and local font assets. The CSP limits embedding, objects and base URLs. It does not restrict script sources.
- Test workspace membership, revocation, roles, receipt isolation, invitation authentication and the 4 KiB invitation request limit on local demo emulators. Anonymous production checks must never execute scheduled work. Do not include request bodies, credentials, raw SDK errors or contact details in production diagnostics.
- Cloud business chat defaults to the current question. Sharing workspace context and up to four prior messages is per question and resets on close or send. Local answers use the available records in the browser. Test both the client request and provider payload with synthetic fixtures. Other AI tools have their own input flows.
- Profile files under users are owner-only in storage.rules. Verify and deploy these rules before enabling a bucket. The existing production project has no Storage bucket. Keep Firestore receipt storage in place.
- Confirm ownership of the published privacy inbox and document how deletion requests are verified, tracked and completed within the published timeline, including applicable backups. Deletion must distinguish personal accounts and shared business data. No automatic destructive deletion is enabled by this release.
- Repeat npm audit --omit=dev, the regression suites and production checks on each release. Track deployment errors, scheduled job outcomes and provider quotas separately. Do not infer formal compliance from these tests.

## Phase 1F.4 · Frontend and mobile

- The homepage uses native scrolling and renders the main action immediately. The interactive chart loads within 400 pixels of the viewport. Workspace search, notifications and the assistant load on demand. The assistant retains a draft across close and reopen within the same workspace.
- Changes to the dashboard period recalculate the selected cash totals independently of party rankings, recent transactions and seven-day chart data. Inventory search reuses normalized labels while filtering a snapshot. Global search defers matching during input and hides stale results.
- Run the browser suite for reduced-motion phone, landscape and tablet checks plus signed-in navigation, period changes, assistant focus, search and transaction tabs. Keep the Playwright output directory separate from archived release reports.
- Run `node tests/load/frontend.mjs` against a production build on localhost port 3000 or add `--live` for three public homepage visits. Use PLAYWRIGHT_CHANNEL=chrome for installed Chrome. The 360 by 780 test uses 100 ms simulated latency and 200,000 bytes per second downstream. It reports median largest contentful paint, initial script body bytes, summed unexpected layout shifts and primary action position. These lab samples cannot establish real-user percentiles.

## Phase 1F.3 · Simultaneous postings and contention

Run `npm run test:load:concurrency` using Node 24 and local Firebase emulators. The harness requires a loopback demo project. It checks competing stock deductions, payment limits, duplicate requests, invoice number collisions, migrated businesses and separate SDK clients. The sustained runs use 32 workers for 320 invoices across eight workspaces and 100 workers for 1,000 mixed sales and purchases across 25 workspaces. Each mixed workspace must finish with 20 units, 40 stock revisions, 40 posted documents and matching movements, audit entries, number reservations and financial events.

**Posting behavior.** A local queue orders overlapping invoice, order, item and payment requests in each workspace. Disjoint keys can proceed together. After eight seconds of waiting or 64 queued requests, clients receive a 503 with Retry-After and should reuse the same request ID and original input. Expired work is removed before execution. This limit applies to waiting on one server instance. All permission checks, period locks, request receipts and balance validation still run inside the Firestore transaction. Independent instances rely on Firestore conflict handling.

**Number migration.** On sales and purchase overview visits, each existing index processes up to 50 source documents per page. Completed totals remain readable. The migration adds point lookups and one-time writes for missing reservations. Historical collisions retain the indexed verification path. The completion marker and reservations commit together. Direct Firestore imports outside the posting service need derived indexes and number coverage rebuilt before use. Standard workspace restores omit derived indexes and rebuild them through the overview.

**Measurements.** Before coordination, the isolated last-stock and balance races took 20.334 and 17.912 seconds at p95. Six of 32 multi-workspace workers finished all ten postings. After coordination and number reservations the same races measured 1.303 and 0.883 seconds, and all 32 workers finished. The expanded mixed test measured 403 ms p95 across 1,000 postings with zero failures. These measurements cover emulator data-layer calls on one machine. Re-test staging traffic, operating costs and multiple server instances before committing to a production capacity target.

## Phase 1F.2 · Database performance and cost checks

- Sales and purchases keep partial matching by default. Select **Exact number** for a complete invoice or bill identifier. The new equality queries use number and descending date indexes. Deploy firestore.indexes.json and test both queries before promoting the application. Same-date results use the document ID as a tie breaker.
- New or updated index records store the list fields alongside normalized terms. Compact search reads those fields and falls back to the source for older rows. Existing indexes require no bulk rewrite. Downloading an invoice from search fetches the complete source document. Other API clients still receive full rows unless they request compact results.
- Each authorized query can share an identical pending read within one server instance. Workspace, database, module, query options and cursor separate results. Entries expire on completion or failure. Receipt bytes, encrypted backup lines and compact previews are excluded from unnecessary single-field indexes.
- Monthly and lifetime amounts use three independent sums in a read-only transaction. Hosted Query Explain on 55 synthetic rows per module reported one read operation and 64 scanned index entries per sum. Previously each module fetched 16 shard documents. Permission checks, migration, supplier rankings, write costs and index storage are separate. Recheck scan counts as monthly history grows.
- Direct visits to inventory, clinic, settings and ordinary expense screens avoid an unrelated ledger fetch. The master store skips transfer history. Warehouse changes batch the current and previous default updates and update the local list without reloading parties or items.

Run both sales and purchase load scripts. Each seeds 10,000 rows and uses ten workers with 100 requests per operation. The exact test now uses the explicit number option. The substring case measures the original partial-match behavior on the same number inputs. Broad tests use identical overlapping terms, so results include request sharing. Emulator times do not establish production capacity.

## Phase 1F.1 · Operations and recovery checks

**Scheduler health.** Each of the five authenticated daily runners records one private status document in `_jobStatus`. Run `node --env-file=.env scripts/check-jobs.mjs vypaar-business` from a trusted operator machine with the matching Firebase Admin JSON. The command reads five documents and exits nonzero for missing, running, interrupted, failed or overdue jobs. Allow a full schedule cycle at rollout. Investigate `scheduled_job` and `request_error` in Vercel logs for failures. Request telemetry uses route templates and excludes headers, URLs and payloads. No outbound alert service is configured.

An active runner holds a 90-second lease against duplicate delivery. A killed invocation remains visible as interrupted until the next run. The operator can check counts, last success and last failure in Firestore. Investigate failures before rerunning a job. Recurring, reminder and export jobs can post real entries and deliver real messages. Never use an authenticated production cron URL as a probe. HTTP 503 covers partial failures and outstanding backup backlog. The backup worker retries transient page failures twice and makes a failed schedule eligible after 15 minutes. The daily trigger can leave eligible retries waiting until the next day. Take a manual backup if the last success is missing or older than 27 hours.

**Receipt storage.** On deployments without a bucket set RECEIPT_BACKEND to firestore and NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED to true before building. Uploads up to 4 MiB use private 768 KiB chunks under the business, separate from list queries. The manifest is published after staging. Restore and download verify the file contents. Monitor Firestore space, bandwidth and document quotas, including duplicate backup copies. Disable uploads with the public flag if capacity is low. Keep the backend configured for existing downloads. Migrate and verify all files before changing backends or rolling back to a version without this adapter.

**Recovery drill.** Store a downloaded archive on independent media. Preserve the owner UID and original WORKSPACE_BACKUP_SECRET separately in an approved secrets manager. With RECOVERY_OWNER_UID and that secret injected in a trusted Node 24 environment, run `node scripts/verify-recovery.mjs <file.umbackup>` offline. A successful check authenticates the frames, order, completion and compressed pages without printing records. Follow the restore drill below in an isolated environment to verify application behavior. Do not rotate the live key or assume a hosted secret is recoverable. Firestore database deletion protection guards the database resource only. Document loss still requires a recovery point.

## Phase 1E · Workspace backups and disaster recovery

Open **Settings → Workspace data** as the owner. Create a recovery point, wait for completion and download the encrypted `.umbackup` file. Keep a copy outside the Firebase project and periodically rehearse restoring it. The server vault shares the primary Firestore database. A database loss requires an external copy, the original Firebase owner UID and the original WORKSPACE_BACKUP_SECRET. Operators should escrow that secret separately before relying on recovery. Changing it can make old files unreadable.

1. Sign in as the original owner. If necessary, create a blank workspace to reach settings. Import the saved file or choose an existing completed point.
2. Restore into a new private workspace. Resume after interruption or discard the unfinished copy. The original workspace stays intact. Verify balances, history, receipts and the last transaction against independent records before switching operations.
3. Review staff access, approval settings and schedules before re-enabling them. Reconcile activity since the snapshot and avoid running duplicate schedules across copies.

The manual workflow pages through a fixed Firestore read time. Finish capture within 55 minutes or start a new point. Receipt capture requires working Storage and matching file content. A missing file blocks completion. Legacy JSON remains available for small workspaces.

Daily backup is opt-in per workspace. The 19:00 UTC cron processes up to three workspaces concurrently with a shared 42-second work budget. Monitor the last completed date and failures. A backlog can leave workspaces waiting for a later run. Use manual capture for large workspaces and provision additional workers before relying on a daily recovery target at scale. Retention targets the latest three successful scheduled points, deferring deletion during recovery. Manual and imported points remain until removed. Budget for Firestore reads, writes and stored copies.

## Phase 1D · Financial history and controlled recovery · 27 December 2026

Open **Reports → Financial history** as the workspace owner. The list reads 25 summaries and a lookahead row ordered by time and document ID. Selecting an event retrieves the saved values. Before-and-after versions start with this release. Earlier activity remains in the business audit log where available.

- **Approve a correction** after comparing the values and entering a reason. The server uses saved records from the same workspace. The version, owner, lock and eligibility checks, financial writes, new history and request receipt commit together. Replays have no additional effect. A correction can be traced to its source.
- **Restore an edit** on an eligible unpaid sale or purchase. The original posting service revalidates stock, party, current revision, invoice number, taxes and applicable order or GST restrictions. This restores financial inputs using the current master records. It does not rewind later activity.
- **Reverse or reinstate a separate collection** on the latest eligible version. Reversal cancels the linked receipt, updates the invoice and report summaries and preserves the receipt ID. It does not move money at a bank. Remove any existing bank match first. Initial payments, stale versions and unsupported legacy entries are excluded.
- **Recover an ordinary expense** from a deletion entry as a new record. Recurring expenses and inventory losses require separate review. Restoration uses the original amount, date and category ID. Expense removal batches also count history writes toward the transaction limit.
- **Close through a date** to protect trading invoices, purchase bills, returns, collections and expense postings or removals. Edits check both dates. A new collection or return can settle an older charge in an open period. Collection timestamps use the India calendar day. Standalone client payment writes are disabled while locked. The policy does not lock clinic accounts, inventory maintenance or master records. Reopening requires an owner reason. No existing business was locked automatically.
- **Resolve or reopen a finding** in Financial health. Notes apply only to the reviewed snapshot and remain in history. A fresh scan independently checks the underlying data. Marking a finding resolved does not suppress it or edit the ledger.

Signed workspace backups include the history, policies and correction receipts. The existing 400-record archive limit includes these additional records. Run `npm run test:load:history` with Node 24 and Java to check cursor paging on 10,000 events, equal timestamps, summary projection and concurrent retries.

## Phase 1C · Financial health · 27 December 2026

Owners can open **Reports → Financial health → Run check**. Expand Financial health to enable or disable daily checks. Scheduling is opt-in because each scan reads the business's transaction, party, movement, item and financial summary history. Findings appear in Reports. There are no external notifications or automatic repairs.

- One read-only Firestore transaction scans selected fields in 250-document pages. In-memory maps join receipts, notes and stock movements by document ID. Calculations use paise and millionths of an inventory unit. Time and working memory grow with the size of a business's records.
- Compare sales and purchase lines, discounts, tax, duplicate numbers, payment direction, party links, return totals, opening stock plus changes, warehouse allocations and invoice-linked quantities. Reconstruct party balances from openings and activity. Unallocated stock is valid. Walk-ins are excluded from named party totals.
- Compare net monthly activity, all-time outstanding amounts, collections, purchase tax and supplier dues only when the relevant index is ready. An incomplete index or missing historical evidence is shown as partial coverage. Older paid entries without receipts can contribute to balances. The checks cover the trading ledger and stock. They do not certify bank statements, clinic accounts or tax filings.
- The owner API rechecks the workspace on publication. Only the latest completed snapshot is retained, including the count by category and up to 100 examples. A timeout or failed run leaves the previous report intact. A lease expires after 65 seconds. The owner can rerun after reviewing the problem.
- Vercel invokes the protected queue daily at 23:00 UTC. It selects due work by timestamp, checks the enabling owner, and starts up to four scans at a time. New batches start within the first eight seconds. A scan has a 45-second soft deadline. Excess work waits for the next invocation. Reports flags overdue results after 48 hours. Track queue depth and execution times before increasing participation. Large tenants and sustained backlogs will need resumable worker jobs.
- Run `npm run test:load:health` on Node 24 with Java available. It checks a clean fixture with 10,000 sales, 10,000 bills and 10,000 receipts, then changes a single payment and requires exactly one matching finding. API tests cover ownership, interrupted scans, scheduling, page boundaries and inconsistent records. Browser tests exercise the owner controls across reloads.

## Phase 1B · Transaction integrity · 27 December 2026

- Sales invoices reserve a business-wide number for the April–March year. Purchase bills reserve one per supplier ID or normalized walk-in supplier name for that year. Comparisons trim the ends, normalize Unicode to NFC and ignore case. Drafts do not reserve numbers. Cancelled documents retain theirs. Correcting a number releases only a reservation held by that document.
- The posting transaction checks the number, writes its reservation, posts inventory and ledger effects, updates projections and records the audit event together. A replay of a committed request returns its result without another event. Existing duplicates require review and are never silently renumbered.
- Once the search index is ready, the lookup reads exact number matches and verifies relevant source documents. Before preparation completes, it reads selected fields for the document type and financial year. Finish index preparation via Sales and Purchases after restoring a large workspace to avoid repeated year scans.
- Current payment and return forms submit the displayed document revision. A conflict requires refreshing and checking earlier activity. Older API callers that omit the revision retain balance and quantity validation but cannot detect every stale partial submission. Draft sales invoices reject collections. Firestore rules protect legacy sales invoices against direct deletion.
- Posting retries once with fresh reads if Firestore closes a transaction during contention and returns the specific closed-transaction error. Permission, validation and other invalid argument failures are propagated.

## 26 December 2026 release

**Published to [udyammitra.vercel.app](https://udyammitra.vercel.app/).** The Vercel CLI promoted deployment dpl_9uBUWCV455YeizhEYjPASiRhwRh6 from the local checkout. The prior deployment was dpl_DZBkYyNbzRuHpt4ULvjCLskTkYhD. These deployment identifiers describe the 26 December release before the GitHub dashboard optimization.

The inventory covers 364 tracked files at revision 4a98c3c, including 69 page entry points, 25 API handlers and seven stores. Review focused on data flow, tenant permissions, posting, deployment and test coverage. Automated journeys cover a subset of UI states. No customer records were used for benchmarks.

## Phase 2A · Sales and invoices

Direct visits to Sales request 50 dated invoices and one lookahead document. Deploy the transactions index on type and descending date before publishing the client. Invoice detail, editing, GST and payment routes can read just the original invoice and its linked credit notes. Existing workspaces with a complete ledger in memory reuse it.

### Phase 2A.2 · Sales totals and search

The Sales page now loads totals automatically. The authenticated overview route checks Sales view permission and reads eight monthly and eight lifetime summary documents. The invoice transaction, linked payments and returns update the derived amounts in paise atomically. The current month uses the India calendar. Monthly sales subtract posted credit notes, received sums invoice payments, and pending sums nonnegative posted balances after credits.

Deploy the Firestore indexes first and wait for the collection-scoped `_salesIndex` terms/date index to become ready. The first Sales visit prepares existing or restored data in resumable batches of 50 invoices or credits. A 202 response means another batch is required. Users can browse during preparation. Closing the page pauses preparation until the next visit. The index contains customer names and invoice numbers and is restricted to server access. Backups contain the source transactions and exclude these derived collections.

Search matches normalized substrings, using an indexed token and checking the complete term before fetching matching invoices. A request considers at most 255 candidates and returns up to 50 invoices. Common tokens can require another page even if a batch has no matches. This trades extra index storage and posting work for bounded requests. Direct database imports that bypass the posting code need reconciliation. Resetting only the progress marker handles inserted rows, but cannot repair modified or deleted rows. After out-of-band edits or a rollback to writers without index support, rebuild both derived collections from source with writes paused before serving summaries.

Run `npm run test:load:sales` with Node 24 and the local Firestore emulator. It seeds 10,000 synthetic invoices, checks the migration, then runs 100 requests per operation with ten workers. The initial local run took 29 seconds for indexing and measured p95 of 23 ms for totals, 9,073 ms for invoice-number searches and 9,015 ms for customer searches. These timings cover the data layer only. They exclude the network path to Vercel, authentication and browser rendering. The slow emulator search needs comparison with hosted index execution before drawing capacity conclusions. Dashboard, global search and assistant flows can still load the full permitted ledger.

### Phase 2A.3 · Purchases and suppliers

Deploy the collection-scoped `_purchaseIndex` terms/date index before releasing the client. Purchases uses the same 50-row cursor approach as Sales. Opening Purchases also initializes legacy bills and debit notes in batches of 50. Each transaction commits its progress with the new entries and monetary changes. Until preparation finishes, the list remains available and the UI withholds incomplete summaries. Purchase orders use separate date pages. Their substring search checks up to five pages per request and can continue from the last cursor.

The server updates bill search, monthly net purchases, all-time net purchase tax, outstanding bills and supplier rankings alongside each post, edit, payment and return. Net purchase tax is the tax on posted bills less debit notes. It does not determine tax-credit eligibility. The supplier panel ranks remaining bill balances by vendor ID, using normalized names for walk-ins. The panel excludes opening balances and unallocated payments. A settled or overpaid bill contributes zero due. Later payments record a linked payment-out entry and respect the workspace direct-posting policy.

Summary reads use 16 partitioned documents and up to three ranked suppliers. The source ledger remains authoritative. Backups omit derived collections. After out-of-band edits or deletes, pause writes and rebuild `_purchaseIndex`, `_purchaseTotals` and `_supplierDues` together. Resetting the progress document alone only covers newly inserted bills. The global ledger, reports and master data remain separate scaling concerns.

Run `npm run test:load:purchases` with Node 24 and Java. The local emulator run used 10,000 bills across 100 vendors, ten concurrent workers and 100 requests per operation. Indexing took 30.275 seconds. The 95th percentile was 41 ms for summaries, 9,583 ms for bill search and 10,435 ms for supplier search. These are data-layer measurements for synthetic records. They do not establish hosted throughput or concurrent user capacity.

### Phase 1A · Financial reconciliation

The Sales page upgrades its derived summary on the first authorized visit after release. A version 2 progress marker tracks 50 records per batch. Existing contributions are compared with the source before applying receipt differences. An interrupted visit resumes at the last committed cursor. Posted invoices marked paid with a missing paid amount use the invoice total. An explicit zero stays zero. Draft and cancelled invoices contribute no receipts. Source invoices and historical exports are unchanged.

Dashboard party volumes use party IDs, net of posted returns. Working capital is summed in paise. Cash flow and historical reports exclude payments attached to voided charges. Standalone payments remain part of cash flow. The invoice receipt summary covers recorded invoice payments only. The GSTR-1 review now matches invoice documents when local tax has an odd paise, assigning the remainder to the state component. This is a consistency check, not certification of tax filings.

Regression cases include a two-batch repair, a reload, cancelled and draft payments, an odd-paisa invoice and a synthetic 10,000-invoice report with 5,000 linked receipts. Existing workspaces have not been inspected for historical discrepancies. This migration does not reconstruct deleted source records or repair arbitrary out-of-band edits.

## Hosted verification

- The original text model timed out. Two replacement NVIDIA models passed structured-response checks. The new primary can fall back once to the second model within the original timeout. Live chat, transaction extraction, financial insights, tax assistant and CSV document scanning all returned 200 with nonempty results. These checks do not establish accounting or tax accuracy.
- A signed backup was restored to a separate synthetic workspace and ownership was verified. The prior day's job execution logs fell outside the Vercel plan's retention window.

- Firebase CLI deployed the Firestore rules and indexes. A readback matched the local rules. All six composite indexes and the three schedule field indexes reached READY. The workbook field is exempt from indexing.
- Vercel functions run in Mumbai alongside Firestore. The production environment now has separate backup and schedule secrets. Preserve the backup signing key across releases. Temporary automation access was revoked after staging.
- All 13 public pages returned 200 with page titles and frame protection. Workspace data, approvals, receipt and all three job endpoints rejected unsigned requests with 401.
- Chrome verified signup and fresh-session login, a customer, a unique barcode, an invoice for two units, collection of ₹236, inventory reduction from five to three, the upload availability notice and a signed backup download. A separate clinic workspace verified patient and clinician persistence after reload. Synthetic workspaces and login accounts were removed.
- The production schedule lists recurring postings at 20:30 UTC, reminders at 21:00 UTC and accountant exports at 22:00 UTC. Check logs after the first scheduled runs. Manual production runs were avoided to prevent unexpected postings.

## Remaining release limitations

- Billing is disabled and there is no storage bucket. The plan was left unchanged. Receipt uploads are disabled in the UI and the API. Normal expense entry is available. Storage rules passed emulator tests only. Follow the README before enabling uploads.
- Google sign-in, receipt storage, external invitation and recovery email delivery, and completed scheduled runs still require hosted verification.

## Implemented fixes

- Concurrent approval and GST requests failed when Firestore closed a transaction. The affected handlers now retry that exact error once and recheck persisted outcomes. Other invalid requests and permission errors are not retried.
- Inventory and party tables render 50 rows at a time. Search resets pagination and exports retain their full scope. Workspace search retains at most five matches per rank and includes barcodes.
- Balance-only views skip ledger sorting, aging lots and running histories. A closed chat panel no longer calculates balances. The seven-day chart and today's inflow share one pass over cash movements.
- Contact dialogs and the inventory Excel reader load on demand. Workbook readers parse only the sheet they use. SheetJS is pinned to the publisher's tarball. The Firebase client and rules test SDKs were upgraded together.
- Storage rules previously accepted a revoked member document as proof of membership. Shared access now checks status. Receipts remain server-only.

## Scale and maintenance backlog

| Priority | Constraint | Recommended next change |
| --- | --- | --- |
| P1 | The dashboard initializes stores across authorized modules. Transaction and master-data stores read complete collections. The clinic store requests 11 collections. UI pagination reduces rendering only. | Load modules when needed. Use indexed date and document ID cursors and separate reconciled totals from visible rows. Compare with full history for returns, backdated edits and linked payments. Measure reads per login and page. |
| P1 | Workspace archives stop at 400 documents in lib/workspace/exportModel.ts. | Add chunked exports, a signed manifest, resumable restore and verification before activation. Test interrupted restores above 400 documents. |
| P1 | Three daily jobs have bounded work windows. Backlogs can outlive a run. | Measure oldest due time, throughput and failures. Partition work with leases and idempotent retries. Test interruption mid-batch. |
| P1 | Search scans loaded records. The dashboard still downloads the complete transaction history. Large imports, OCR and exports use CPU and memory. | Add tenant-scoped indexed queries, cap input complexity and use bounded workers for large jobs. Profile memory and verify fairness between workspaces. |
| P1 | Production capacity and costs are unknown. | Establish latency, error, read/write and cost budgets. Add alerts for queue lag, errors and posting discrepancies. Rehearse rollback. |
| P2 | ESLint reports 110 warnings including hook dependencies and unused code. Browser startup logged chart sizing warnings. Both npm and Bun lockfiles and historical lint reports are tracked. | Resolve warnings by module, check charts at mobile widths, reconcile package-manager policy and move reports to CI artifacts. |
| P2 | Checkpoints 42–44 remain open. | Complete clinic payment matching and finer permissions. Define offline conflict handling. Select providers before implementing commerce, verified payments and bank feeds. |

## Verification

| Check | Local result |
| --- | --- |
| Unit tests | 113 passed |
| Firestore and Storage rules | 75 passed, including shared asset denial after revocation |
| Authentication, access and business posting | 71 passed, plus one new disabled-upload test. Both receipt tests passed after the flag change. |
| AI routes | 18 passed with simulated provider responses, including timeout failover |
| Signed-in Chrome | 6 passed, including five clinic scenarios and the owner/staff journey |
| Next.js production build | Passed on Node 24.24.0 |
| npm advisory check | 35 production findings initially, zero reported by the final full audit. This covers known advisories available to npm. |

Use Node 24 and [TESTING.md](TESTING.md). Run emulator suites sequentially. Local Java was 27 and CI specifies 17. Windows left a demo Firestore JVM on port 8080 during initial runs. The Storage emulator logged a shutdown exception after successful tests. An interrupted run during dependency installation and a failed first browser run were excluded from final counts.

After a production build run **node tests/public-load.mjs**. This loopback-only test checks status, title and frame policy across 13 public routes. One initial startup exceeded ten seconds. The repeat separates startup and warmup from measurement, retaining the ten-second limit on measured requests.

| Concurrent requests | Completed | Requests per second | p95 response time |
| ---: | ---: | ---: | ---: |
| 1 | 250 | 299 | 5 ms |
| 10 | 250 | 330 | 58 ms |
| 25 | 250 | 368 | 114 ms |

**node tests/workspace-benchmark.mjs** used 100,000 synthetic invoices for one party. Seven-run medians were 202.3 ms for a detailed ledger, 22.8 ms for the summary and 2.8 ms for broad search. These results exclude database transfer, rendering and hosted network latency.

For a capacity test, seed an isolated staging project with small and large tenants. Start with 10 signed-in sessions and advance through 100 and 1,000 only while budgets hold. Mix reads, sales, duplicate payments, reporting and simultaneous edits of the same stock. Record p50/p95/p99 latency, failures, fairness, stock and ledger consistency, cost and queue age. Repeat with a sustained peak and recovery interval. Plan higher stages from measured demand. Registered accounts alone do not predict concurrent traffic.

## Dashboard ranking benchmark

On Node 24, selecting the five latest invoices from 100,000 rows took a median 14.5 ms over seven runs versus 121.3 ms for a full sort. The bounded algorithm preserves tie order and ranks invalid dates last. This measures local processing only. Firestore reads are unchanged.

## Rollout

1. Confirm signed-in accounts and preserve prior deployment and ruleset identifiers. Verify hosted settings without printing secrets.
2. Provision storage, deploy indexes and verify readiness. Publish compatible rules before enabling dependent writes.
3. Exercise owner and staff journeys on a Vercel preview with isolated data. Promote only after hosted checks pass.
4. Monitor failed requests, stock reconciliation and queue lag. If the release regresses, restore the prior compatible deployment and rules. Keep additive indexes and reconcile committed financial records before retrying jobs.
