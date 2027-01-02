# UdyamMitra Testing Guide

### Razorpay Subscriptions sandbox

- The site accepts only Razorpay Test Mode keys. Set server variables `RAZORPAY_TEST_KEY_ID` (prefix `rzp_test_`) and `RAZORPAY_TEST_KEY_SECRET` in Vercel and redeploy. Enable Subscriptions and UPI AutoPay for that merchant. No real money, payment credentials, provider keys or webhook secrets belong in the browser, Git or chat.
- Set a dedicated `RAZORPAY_TEST_WEBHOOK_SECRET` and configure matching test subscription events in Razorpay for `https://udyammitra.vercel.app/api/billing/webhook`. Include authenticated, activated, charged, pending, halted, paused, resumed, cancelled and completed events. The server checks the signature against raw bytes and fetches current state. Without webhooks, use **Refresh status**.
- Choose a monthly or yearly example at /#pricing and sign in as workspace owner. After consent, prepare the test checkout, open Razorpay and use test details only. Verify UPI AutoPay is available, approve the simulated mandate, return to refresh and compare the charge count with the test Dashboard. Simulate a subsequent billing cycle in Razorpay and confirm cancellation stops further test charges.
- Example schedules are 12 monthly or 3 annual test charges. Orders are per business. One open subscription blocks switching until cancelled or expired. The separate server-only collections `_razorpayTestPlans` and `_razorpayTestSubscriptions` do not update paid access, trial dates, sales or bank balances.
- The auth suite uses mocked Razorpay API responses and real local Firestore and Auth emulators. Browser tests intercept billing calls. They cannot verify merchant activation, provider availability, UPI mandates or settlement. Live billing requires a separate reviewed release with approved pricing, paid entitlements, reconciliation, refund handling and verified merchant settlement details.

### Unified financial intelligence

For a valid comparison, match the business, date range, filters and permissions. An older briefing is a snapshot. New payments and corrections can change a live report. No existing ledger or briefing is rewritten.

| Figure | Basis |
| --- | --- |
| Net invoiced sales | Posted invoices including GST less posted credit notes. Dashboard and local chat use this for sales. |
| Revenue | Subtotal less discounts before GST, with credits reversed once. For legacy headers without a subtotal, use complete net lines. Ask “revenue today” locally. |
| Profit | Revenue less recorded cost of sales, operating costs and stock losses. Credits reverse the recorded returned cost. Missing or zero costs and unmatched lines require review. |
| Cash flow | Receipts and payments on their posting day, including unlinked amounts recorded on older paid invoices. Stock losses are excluded. |
| Outstanding | Invoice total less recorded payments and return credits. Briefings only cover the disclosed range of dated balances. |

* Open Reports → Profit & Loss and check the sales reconciliation against the Sales Register. The invoice total should match the revenue plus GST when the tax breakdown is complete. Inspect warnings before relying on provisional profit. Compare equal periods with Performance and Business Health. Dashboard, AI month and reporting defaults use IST. Date-picker values keep the entered day. Timed collections with an explicit offset use their IST posting day.
* Chat computes revenue locally. AI Insights shows it separately and retains the existing opt-in payload of two tax-inclusive totals, document counts and month. No new ledger details leave the workspace for commentary.
* Cash forecasting checks the median linked receipt delay in the older 28 days against the next 28 complete days. Require five receipts in each period. Mean absolute error is in days with delays clamped to 0–90. This only tests the delay assumption on observed receipts. It cannot establish collection probability or full cash forecast accuracy.
* Run `npm test`, `npm run test:auth` and `npm run test:browser`. The shared fixture checks ₹88.50 invoiced, ₹75 revenue, ₹18 profit and ₹9.99 net cash from the same ledger. The mobile test compares the breakdown to the performance page. `npm run test:load:unified` reduces 800,000 synthetic invoices, 200,000 credit notes and 100,000 expenses in memory in bounded batches and checks exact paise without materializing customer or product rankings.

### Scheduled work, cost and capacity

* Run `npm test` for the 100,000-job worker simulation. Run `npm run test:load:queue` on a clean Firestore emulator for 1,000 businesses. For 10,000 use `npx --yes firebase-tools@14.27.0 emulators:exec --project demo-udyammitra-queue-load --only firestore "node tests/load/queue.mjs --stress"`. Both fixtures include identical source IDs across tenants, a 351-invoice outlier and a daily briefing per 50 businesses. They verify every alert's owner and count, every edition's invoice count, lease cleanup, a forced expired deadline and an empty rerun. The harness invokes follow-up passes immediately. Production has a daily budget and scheduled recovery.
* Health checks, recurring postings, accountant exports and reminders page through due work with 4, 4, 3 and 8 concurrent workers respectively. An expired budget with unstarted work sets `backlog` and produces a monitored 503. The reminders queue gives each visit up to eight seconds within 42 seconds total, then revisits up to 128 partial jobs per round for up to four rounds. A full scan commits reminders, progress and deduplication state transactionally by page. Large jobs checkpoint and release their leases between visits.
* Inspect server-only `_jobStatus/reminders` and the structured `scheduled_job` logs. Track `durationMs`, `checked`, `pending`, `failed`, `backlog` and `visits`. Compare `sourceReads` (returned source documents, including briefing inputs), `stateReads` (deduplication lookups) and `alertWrites` (new reminders) per visit. These counters exclude queue and control documents, empty query charges and index entries. Retries can add reads. They are diagnostic, not a bill.
* The primary reminder route runs at 21:00 UTC. Standby passes at 23:00 and 01:00 UTC use the same authenticated lock and skip healthy or uninitialized jobs with HTTP 204. A failed or interrupted run can resume due work. Check for a stale last success or another backlog after recovery. Investigate failures before using the authenticated catch-up route again. No production jobs should be invoked during smoke tests. Sustained backlog requires more scheduled capacity or a dedicated task queue.
* Run `node scripts/reminder-cost.mjs` for modeled operation counts, optionally supplying read and write prices per 100,000 operations from the project's billing data. For one new due invoice per enabled business per day, sales reminders only, a single successful page formerly needed ten document reads (queue, two initial checks, progress, candidate, three transactional rechecks, duplicate check, lease release) and four writes. The same path now needs five reads and three writes. The model excludes shared operational overhead, other modules, storage, network, index entries and compute. Compare with billing reports before budgeting.

### Daily briefings and proactive alerts

As the owner, open Dashboard → Daily briefing → Enable daily briefing. Check the bell, open the briefing, mark it read and reload. Turn off briefings and confirm deletion, then check the active inbox is gone. Staff must see neither the panel nor the bell entry. Restoring a backup discards these editions and requires fresh opt-in.

* The existing reminders queue processes due businesses once daily. Opening the app also checks for a missing IST edition. An edition is a dated snapshot. No email, push or customer message is sent. Seven editions are retained.
* Compare yesterday’s net sales and operating expenses with the preceding seven calendar days including zeros. Look for a sales decline of at least 25% or expense growth of at least 50% against a positive average. Check stock losses separately. Verify dated invoice balances from 30 days ago through six days ahead and stocked products expiring today through six days ahead. Undated bills and older arrears require separate review.
* Run `npm test`, `npm run test:auth` and `npm run test:browser` with the local demo emulators as appropriate. The briefing tests cover same-date pagination, concurrent opt-in, legacy receipts, checkpointing, ownership transfer, restore, retention and the mobile journey.
* `npm run test:load:briefing` checks arithmetic over one million invoices plus 100,000 expenses and 100,000 products in memory. `npm run test:load:briefing-db` races three deliveries over 10,000 same-date invoices in the Firestore emulator and checks resumed totals. Database reads scale with records in the date windows. Each visit is bounded by time and page count. Large workspaces can need multiple visits. Monitor pending and failed counts in the reminders job. An unfinished edition is never shown and a new day starts a fresh snapshot.

### Business health and early warnings

- Open Today as a business owner. The panel uses the general business records in the current workspace and reads active expense schedules. It recalculates on dashboard load, date change or Refresh records. It does not create transactions, send messages or run a background monitor. Staff should never receive the panel.
- The score is a planning heuristic. Cash carries 30 points, collections and profit 20 each, expenses and inventory 15 each. Clear earns full weight, watch half and urgent zero. Exclude missing areas, normalize to 100 and cap at 49 if any urgent flag exists. Show the score only with at least three assessed areas, current sales or spending activity and no invalid inputs.
- Check the explanation in the expanded panel for the alert thresholds. Verify that a low score links to the relevant workflow. Missing or zero costs pause the score while cash and stock warnings remain available. Cash uses manually recorded balances and dated receipts, with a second scenario excluding additional collections.
- Run `npm test`, `npm run test:browser` and `npm run test:load:business-health` on Node 24. The local load test times calculation over one million invoices and 100,000 each of products, expenses and movements. It excludes network, Firestore and initial dashboard rendering. Existing dashboard stores still load workspace records.

### Profitability and performance

- Open Dashboard → Profitability or Reports → Profitability as the owner. Select 7, 30 or 90 days. Windows include today in IST and compare against the immediately preceding equal number of calendar days. Refresh after posting. The dedicated route skips the workspace transaction download. Only the owner can query it.
- Compare the figures with the unfiltered profit and loss report for matching dates. Posted sales less discounts and credit notes exclude tax. Product contribution deducts linked inventory losses. Customer contribution is before overhead. Review missing and zero costs before using provisional totals. Unallocated records may prevent a reliable per-product breakdown.
- Run `npm test`, `npm run test:auth` and `npm run test:browser` for reconciliation, access, same-day page boundaries, filters and mobile layout. The smoke test also requests the private report and API signed out.
- Run `npm run test:load:performance` on Node 24. The local benchmark aggregates one million synthetic invoices and 1,000 expenses, serializes pages, merges them and ranks 100,000 items and 100,000 customers. It excludes Firestore, network and rendering time. Server reads scale with the documents in the two periods. Browser memory scales with distinct products, customers and expense categories.

### Cash flow forecast

- Sign in as the owner, select Cash flow forecast from the dashboard or open Reports → Cash flow forecast. Select a 7, 30 or 90 day horizon. The first day is today in the report calendar. Confirm the starting balance after today's postings. Scenario inputs stay in memory and do not edit accounts, post payments or create schedules.
- Confirm dated sales use unpaid balances after returns. Overdue and undated sales remain outside the projection. Supplier bills without due dates count at the later of today and the bill date. A dated sale delayed beyond the horizon contributes zero. The stress case removes outstanding invoice collections while retaining payments already recorded with future dates.
- Check recurring expenses against their next scheduled date and month-end anchor. Verify that posted periods, inventory losses and recurring expense sources are excluded from the optional historical spending rate. Collection timing uses linked receipts from the preceding 56 complete days. Five receipts are required to suggest a delay. The sample omits unpaid customers.
- Run `npm test` and `npm run test:browser` for financial cases and a 320 px owner journey. Run `npm run test:load:cash` under Node 24 to measure one million synthetic invoice contributions and 1,000 scenario changes. This times the in-memory calculation only. Reports still loads the workspace ledger. Verify real-world accuracy by comparing a dated scenario with subsequently reconciled balances.

### Purchase search

- Run `npm run test:load:purchases` with Node 24 and the local Firestore emulator. The test indexes 10,000 bills, then runs 100 requests with 10 workers per scenario. Check exact numbers, partial numbers, common supplier prefixes, distinct suppliers, duplicate protection and totals. Record emulator memory and compare p95 under similar conditions.
- Existing workspaces upgrade on the first non-exact bill search. Each transaction reads at most 75 existing projections in document ID order and commits the cursor with the new search fields. The endpoint attempts up to eight batches per request and returns HTTP 202 until complete. The client retries automatically. Exact search and totals bypass this upgrade.
- The auth tests exercise an interrupted upgrade, Unicode, equal dates, ordered pagination and preserved balances. The release browser journey checks the purchases page and the live smoke test checks signed-out access to both the page and its API.
- Search uses automatic single-field indexes on token dates. Prefer a forward fix if rollout fails. A code-only rollback to array search would omit migrated bills because their old terms arrays are removed. Keep token-aware reads and writes together.

### Demand forecast

- Run `npm test` for daily aggregation, returns, weekday patterns, model selection, stock depletion, expiry exposure and purchase planning. Forecasts start tomorrow in IST. Missing days are zero and the final 14 completed days are used for model selection when enough data is available.
- Run `npm run test:load:forecast` under Node 24 for a synthetic million sales records across 100,000 products. Check history aggregation, model fitting, report and planning times separately. These local timings exclude database reads, network transfers and rendering.
- The emulator suites check same-day sales across API pages and the mobile inventory journey. In Inventory → Stock monitor → Demand forecast, verify barcode search, horizon changes, expiry and shortage filters, and Plan with forecast. Check that sparse histories and batches expiring in the buying period require review. The original purchase plan remains available.
- To measure accuracy on a specific business, save forecasts before a horizon starts and compare with actual net units after it closes. The displayed daily error is a historical model selection metric. It does not measure future performance or capture lost sales during stockouts.

### Supplier comparison

- Under **Inventory → Stock monitor → Plan purchases**, select up to 100 products with a positive suggested quantity. **Compare suppliers** requires inventory, sales, purchase and party view access. Only purchase editors can carry estimates into an order. Original catalog ordering remains available.
- The comparison reads up to 180 days of bills and orders on demand using the transactions type/date index. Each page rechecks access. Counts and elapsed times depend on all purchase activity in this window, including bills for unselected products. A new selection or manual refresh runs a new comparison. No background scan runs.
- Match saved vendors and product IDs in the same recorded unit. Ignore draft, cancelled, returned, invalid and walk-in observations. Average the latest day's discounted net unit costs by quantity, round to paise and show the previous purchase day's price where available. Use current tax rates on the proposed quantities. Only complete baskets qualify for ranking. A missing catalog cost suppresses the difference. Historical estimates exclude freight and do not establish a supplier commitment.
- For fully received orders in the window with matching vendor and linked bills, compare the latest bill date with the due date. This measures recorded billing timing. Actual physical delivery dates are unavailable.
- Run `npm run test:load:suppliers` on Node 24 for a synthetic in-memory test of one million bills across 1,000 vendors. It excludes Firestore, HTTP and UI time. The auth suite tests same-date pagination and revoked access. The mobile journey exercises a failed refresh and verifies the saved vendor and order amount.

### Purchase planning

- Open **Inventory → Stock monitor → Plan purchases**. Sales, inventory and purchase view access are required. Purchase editors can select up to 100 lines to review in the shared order form. Saving creates a sent order without emailing the vendor or changing on-hand stock. Confirm vendor terms and open orders before committing.
- The default horizon uses 7 lead days, 3 safety days and a 14-day buying cycle. Settings are temporary. Reorder at the higher of the minimum stock or lead plus safety demand, then add one cycle of demand to the target. Deduct available and outstanding quantities. Missing prices and tax are excluded from the estimate. Overdue quantities count as outstanding until resolved.
- Order pages use the status index and stable document cursors. Sales, catalog and open orders are separate reads. Refresh after concurrent changes. The planner does not reserve stock or prevent simultaneous buyers from creating similar orders.
- Run `npm run test:load:monitor` to check 100,000 partial orders in addition to the sales workload. The auth suite verifies purchase access revocation across pages. The mobile inventory test saves a reviewed PO in the emulator and checks that incoming stock prevents another suggestion.

### Stock monitor

- Open **Inventory → Stock monitor** with both inventory and sales view access. The tab is read-only. **Refresh outlook** reloads the catalog and recent sales. Review counts before relying on estimates after changes from another device.
- The endpoint reads invoices and credit notes in 200-document pages over 180 calendar dates, using the existing transactions index on type and descending date. Subsequent pages reuse the sales snapshot time. Stock comes from the separately loaded catalog. Each refresh incurs reads proportional to recent activity. No background polling or external AI calls are needed.
- Run `npm run test:load:monitor` on Node 24 for one million synthetic records and 100,000 products. The benchmark checks every product after merging 5,000 batches in memory. It excludes Firestore read latency, transfer time and browser rendering. Measure those separately before planning high-volume rollouts.
- Unit cases cover 30-day net demand, returns, selling frequency, unknown costs, inactivity and stock discrepancies. The auth suite checks permission combinations and same-date pagination. The mobile inventory journey verifies filtering, search, failed refresh and cancellation recovery on 1,200 products.

### Inventory accuracy and search

- Use **Items → Review counts** to identify negative stock, missing or duplicate godowns, invalid quantities and stock allocated beyond the total. This filter is read-only. Compare physical counts before adjusting. **At or below minimum** and **Out of stock** apply to products. An expiry date is inclusive through the listed day in India.
- The global pool is the current total less all assigned quantities. Stock calculations use millionths of the base unit. A transfer preserves the total. A sale consumes the pool before active godowns. Returns unwind those allocations in reverse. An absolute adjustment or item edit using an outdated revision requires a refresh. Retrying a completed operation with the same request ID does not move stock again.
- Search supports unordered words across item names, variants, batches and barcodes. The index follows the loaded inventory snapshot. Use **Refresh inventory** after changes from another device. Transfer selection shows up to 100 product matches.
- Run `npm run test:load:inventory` for a local 100,000-item catalog, 1,000 barcode lookups and an in-memory round trip through 10,000 locations. This measures client calculations and excludes document downloads, UI rendering and Firestore write limits.
- Run `npm run test:load:concurrency` for contested stock, replay, payments and 1,000 mixed postings with isolated workspaces. Run `npm run test:rules` for overlapping physical counts and godown transfers. Run `npm run test:browser` for purchases, invoices, returns, search filters, explicit zero counts and reloads. Use the signed-out production smoke script after promotion.

### Sales search performance

- `npm run test:load:sales` seeds 10,000 synthetic invoices. Compare the median and 95th percentile for 100 requests with ten workers. The broad case repeats one customer query, so concurrent requests may share a read. The distinct customer case checks every returned ID against an independent scan. The substring case uses 100 different invoice numbers with exact mode off. Keep the exact lookup and collections cases as controls.
- `npm run test:auth` checks workspace permissions, Unicode, legacy projections, same-date pagination, edits and payment updates. `npm run test:browser` checks typing, clearing, exact mode, a failed summary and automatic retries during index preparation.
- Partial sales searches order by the date stored for a matching fragment, then by document ID. Keep automatic single-field indexing enabled for the nested `_salesIndex.tokens` fields. These fields are server-managed and use more index storage than the old array. Changes to invoice numbers, customers or dates replace the fragment map. Payments reuse it.
- The first partial search in an older workspace upgrades up to 75 projections per transaction. Each request runs at most eight batches and checks authorization for each. A 202 response tells the client to continue. The committed cursor survives interruptions. Exact lookup and summary reads remain available during the upgrade. For rollback to an array-based release, rebuild the legacy search fields before routing partial searches to it.

### Collections and payment follow-ups

Open **Sales → Collections** or **Today → Collections & follow-ups**. The queue covers posted sales invoices with a positive balance after recorded payments and credits. It uses India time. The next contact date takes precedence over the original deadline. Equal dates put promises first, then larger balances. Invoices without a date are listed last until a contact is scheduled. **No date** means neither date is available.

Sales viewers can inspect the queue. Sales editors can review or copy a draft and save an outcome. Copying rechecks the amount and latest follow-up version. It does not send a message or save an outcome. Review the recipient before sharing. Saving retains the latest ten outcomes per invoice in the workspace backup. Record money received through **Record payment**. A promise never posts a receipt.

- `npm test` checks ranking, amounts, exclusions and message content. `npm run test:auth` checks conflicts, restricted access, stale balances, pagination and rebuilding saved promises. `npm run test:rules` verifies direct access is denied.
- `npm run test:browser` creates invoices on a simulated phone, copies a draft to a test clipboard, reloads a promise and settles the remaining balance. `npm run test:load:sales` seeds 10,000 invoices and checks 100 paginated requests with ten concurrent workers.
- The initial visit prepares legacy indexes in resumable batches. Refresh if prompted to continue. Subsequent pages request 21 projections, display 20 and use the extra record to detect a next page. No new scheduled job or messaging provider is needed.

### Daily dashboard regression checks

- Run `npm test` for sales less returns, settlement dates, partial payments, expense exclusions, stock thresholds and closing arithmetic. The 100,000-invoice test measures aggregation over loaded data and bounds detail rows to 20 per page. It does not measure Firestore reads or concurrent users.
- Run `npm run test:browser` with isolated emulators. The first-invoice journey checks ₹618 in sales, ₹218 received and ₹400 outstanding, refreshes, opens source invoices and checks matching and mismatched balances. The core journey verifies the pending queue for the owner and its absence for staff. Mobile coverage includes expense entry, period selection, the assistant and workspace navigation.
- Use the device calendar day shown on Today. Compare opening cash and bank balances plus recorded operating movement against actual closing balances for the same accounts. Other transfers and financing may explain a difference. The check does not write entries or close a period. Refresh records after changes from another session.
- After deployment, run `node scripts/smoke-production.mjs` for public journeys, the signed-out dashboard redirect and rejection of anonymous approval and AI requests. Keep financial writes in the emulator.


## 1. Local test workflow

Use a current Node.js 24 release (24.12 or later), npm, and Java 17. Start from the repository root with ports 8080, 9099, and 9199 available. The first emulator run downloads Firebase CLI 14.27.0 and the Firestore and Storage emulator components.

```bash
npm ci
npm run lint
npm run test:all
npm run build
```

Use the [release audit](RELEASE_AUDIT.md) to interpret performance measurements. Run `node tests/workspace-benchmark.mjs` for synthetic search and ledger timings. After a production build, run `node tests/public-load.mjs` with port 3217 free. This starts and stops a local server. Run emulator suites one at a time, after dependency installation has finished.

Run either part separately when diagnosing a failure.

```bash
npm test
npm run test:rules
npm run test:ai
npm run test:auth
```

`npm test` runs the top-level contact, clinic, chat, and security simulation suites. `npm run test:rules` uses the repository's Firestore rules via `@firebase/rules-unit-testing`.

The rules suite uses the demo project `demo-udyammitra-rbac-test` and requires a loopback emulator. It needs no Firebase credentials or `.env.local`. Each test resets and seeds only the demo project. The [fixtures](tests/fixtures/firestore.mjs) include an owner and staff permission variants, a separate business, and a clinic with an authorized staff member and synthetic patient data. The runner runs emulator test files sequentially to prevent one file from resetting another file's fixtures.

The emulator suite checks team roster permissions, owner protection, revocation, direct `sales` permissions, and cross-business and clinic isolation. It also tests the application's shared `transactions` collection with owner, sales-only, purchases-only, read-only, and revoked roles. The tests use the same transaction type groups as the app's Firestore queries and cover all eight supported types.

### Core release browser checks

With ports 8080, 9099, 9199, and 3100 available, install the Playwright browser and run the signed-in journey after the other emulator suites finish.

```bash
npx playwright install chromium
npm run test:browser
```

On Windows, set `$env:PLAYWRIGHT_CHANNEL = 'msedge'` before running the suite to use an installed Edge browser. The suite starts a separate Next.js development server and the Firebase Auth and Firestore emulators for `demo-udyammitra-release`. It uses synthetic records and verifies team email through the Auth emulator. It exercises the in-app invitation link with SMTP disabled.

The owner signs up, creates a customer, supplier, and product, and posts a purchase that increases stock from 5 to 9. An invited billing executive verifies their email, gains sales access, and is denied purchase, inventory-edit, report, and team routes. The staff member posts a ₹236 invoice and records full payment. The owner verifies that stock drops to 7 and that the Day Book CSV contains the invoice, collection, and purchase with the expected amounts.

The [Core release workflow](.github/workflows/core-release.yml) runs lint, the complete automated suite, and the production build in one job. A second job runs the signed-in browser check. On browser failure, inspect `test-results/` or download the workflow's browser artifacts.

### Sales quotation conversion

1. Open **Sales → Quotations → Create Quotation**. Add a customer and a stocked item with a discount or GST. Save and check that the quotation is **Draft** with the expected total.
2. Select **Mark Accepted**. Reload and confirm the accepted state. Inventory, sales totals, and the customer balance should still match their starting values.
3. Select **Convert to Invoice**. Confirm one unpaid invoice with the quoted quantities and prices. Follow the links from quotation to invoice and back. Check that stock decreases by the quoted quantity and the customer balance reflects the invoice.
4. The browser journey retries conversion after a lost response. The Auth emulator checks concurrent conversion, insufficient stock followed by a retry, and workspace and role restrictions. The rules emulator checks that client writes cannot change managed quotations.

Publish the [Firestore rules](firestore.rules) with the app release to protect quotation state and linkage. The quotation feature uses the existing transaction queries and requires no additional indexes.

### Sales and purchase returns

1. Open a posted sales invoice and select **Record Return**. Return part of a product line, then return the remaining quantity. Each credit note should show the linked invoice and its share of the original discount and GST. Confirm that stock returns to the original locations and the unpaid balance drops.
2. Repeat on a posted purchase bill. Each debit note should reduce the tracked purchase tax and stock in the global pool where the bill received it. Check that an insufficient-stock attempt leaves both the bill and inventory intact. Restore stock and retry.
3. Open **Reports** to verify the negative note amounts in the registers and Day Book, the lower GST totals, and the linked changes in the party ledger. Earlier reporting periods retain the original figures. A paid return creates an account balance adjustment and leaves recorded cash movements intact.
4. For a month with sales credit notes, the GSTR-1 review prompts for Table 9B handling in the GST portal. General GST reports include the adjustments.

The Auth tests cover permission boundaries, concurrent returns, and request replay. The rules tests cover server ownership of note and stock movement writes. Publish the [Firestore rules](firestore.rules) with the app before exposing the feature. No new composite indexes are required.

### Bank statement reconciliation

1. Open **Banking → Reconcile** for a bank account. Import an INR CSV with `Date,Transaction ID,Description,Debit,Credit`. Dates use YYYY-MM-DD. Use each bank transaction ID once per account and enter either a debit or a credit per row. Import up to 200 rows under 256 KB per file.
2. Enter the statement opening and closing balances. Confirm an incorrect closing balance is rejected. Upload the same rows again and confirm they open the existing import. A partially overlapping file is rejected intact. Import only the new rows with their corresponding opening and closing balances.
3. Confirm a suggested exact match and choose a manual match for another row. Manual matching allows a different date with the same amount and direction. Eligible sources are posted sales and purchase payments and expenses paid by bank, UPI or card. Banking editors need view access to the relevant ledger.
4. Leave a third row unmatched. Reload, then verify the summary and CSV. The reconciled balance equals opening balance plus matched credits minus matched debits. Check the unmatched count separately because unmatched debits and credits can offset. Removing a match makes the source available for another row.

Publish the [Firestore rules](firestore.rules) with the updated app. Imported statements keep their own balances. The Banking and Balance Sheet totals still use the account’s recorded manual balance. No new composite indexes are required.

### Clinic access and directories

The browser suite also signs into a pharmacy workspace with clinic edit access, registers a synthetic patient and doctor, adds a service without an assigned doctor, removes a legacy doctor record, and saves clinic settings. A second signed-in clinic viewer checks the saved records and disabled editing. Staff without clinic permission and retail users are denied.

The Firestore emulator tests exercise the same industry and staff permission checks on direct database reads and writes. The [Firestore rules](firestore.rules) must be published to the configured project before releasing this checkpoint.

### Clinic bill and stock posting

In **Clinic → Billing**, post a service-only bill and confirm the receipt appears after the save and pharmacy stock stays the same. Then add a pharmacy line from the catalog. The signed-in browser fixture adds 2.5 units at ₹20 with 5% GST to a ₹500 consultation. It checks the ₹552.50 receipt and the stock change from 9 to 6.5 from a second account.

The test deliberately blocks a stock-movement write. The form stays open and the failed attempt leaves the bill, stock, and related records unchanged. Retrying the same form creates one bill, one initial payment when applicable, and one stock movement per affected item. The Auth emulator suite also checks inline patient registration, concurrent stock changes, and repeated requests after a successful commit.

Deploy the app with the new posting endpoint, then publish the [updated Firestore rules](firestore.rules). The rules prevent direct bill creation, and the endpoint uses the same Firebase Admin configuration as sales and purchases.

### Clinic payments, refunds, and cancellations

Open **Clinic → Outstanding AR** with a ₹100 unpaid bill older than 30 days. Record ₹40 and reload to confirm that ₹60 remains in the same aging band. Record the remaining ₹60 and confirm the bill leaves the aging view. The signed-in browser fixture blocks the first write and verifies that the same form can be retried without recording the collection twice.

In **Clinic → Billing**, record refunds of ₹30 and ₹70 against the paid bill. Confirm that the net paid amount drops to ₹70 after the first refund, the second refund changes the status to **Refunded**, and neither refund creates an amount due. Cancel a separate ₹25 unpaid bill and reload from a second account to confirm it is absent from aging. Check the patient ledger balance and audit entries. A refund records money already returned and credits the bill by the same amount. Cancellation requires a zero net payment and leaves pharmacy stock adjustments to the stock workflow.

The Auth emulator checks legacy bills with separately saved collections, rejected amounts, repeated operations, and a failed audit write. Publish the [Firestore rules](firestore.rules) after deploying the settlement endpoint. The rules reserve bill, payment, patient financial totals, and financial audit writes for server transactions.

### Clinic supplier stock and expenses

In **Clinic → Suppliers → Purchase Invoices**, record a supplier invoice with 2.5 units at ₹12 and 5% GST. With no payment, the purchase total and supplier payable both increase by ₹31.50. Choose a saved stock entry to receive into that batch, or choose **New stock entry** to add a separate batch.

In **Clinic → Inventory**, verify a starting quantity of 4 increases to 6.5. Reduce the same item by 1.25 and confirm that 5.25 remains. In **Clinic → Expenses**, save a ₹175.25 expense. Sign in from another session and verify the invoice, supplier totals, remaining stock, expense, and audit entries. A read-only clinic user should be able to see these records with write controls disabled.

The emulator tests force an audit write to fail and confirm the purchase, stock movements, inventory, and supplier totals all roll back. Retry the same request and verify it posts once. Publish the [Firestore rules](firestore.rules) after deploying the clinic bill, settlement, and operations endpoints. The rules reserve new clinic transaction records and the related stock, supplier balance, and audit updates for the server.

### Clinic finance and release checks

Run `npm run test:browser` against the local Firebase emulators. The same command runs in the GitHub Actions browser job. The clinic finance journey registers a patient, posts a ₹210 service bill, collects ₹50 at billing and ₹160 through the balance screen, then checks the saved records.

- Verify ₹210 in patient collections, ₹30 in supplier payments, ₹10 in expenses, and ₹170 in net cash. The day-end report uses India calendar dates and counts supplier payments recorded with purchases on the invoice date. Its current due figure reflects the latest balance of the bills issued on the selected day.
- Compare the report CSVs with the displayed doctor and inventory tables. The test verifies the ₹50 estimated payout on ₹200 in service revenue, a ₹36 stock valuation, and names containing commas. Doctor estimates use current share percentages and account for discounts and refunds.
- Compare the monthly GST CSV with the recorded invoice lines. The test expects ₹10 outward GST, ₹2.50 inward GST, and a ₹7.50 difference. This summary is for review of recorded taxes. It does not establish credit eligibility or filing figures.
- Confirm expired items and items due within 60 days are visible as distinct statuses. Verify the bill and payment audit entries carry the authenticated account ID. Direct client audit writes cannot supply this ID under the updated [Firestore rules](firestore.rules).

### Report snapshot checks

The [report-sharing suite](tests/firestore-rules/report-sharing.test.mjs) checks private document reads and scoped lists, owner-only publishing, anonymous access by active link, and atomic revocation and deletion.

1. Save a snapshot in **Reports**. Open **Saved Reports** and verify the snapshot is private. A user with report access can open it there.
2. As the owner, enable and copy a public link. Open it in a signed-out browser. A legacy URL that uses the private snapshot ID should show **Report Not Found**.
3. Revoke the link and reload it in the signed-out browser. The private snapshot should still open for authorized users. Enable sharing again and check that the old URL stays unavailable.
4. Delete the shared snapshot. Verify that the new public URL and the private snapshot both become unavailable.

### Workspace isolation checks

1. Open a workspace with distinct invoices, contacts, and reports. Hold its reads in the test browser until after switching to a second workspace.
2. Release the first workspace's responses. Verify that the dashboard, lists, and search still show data from the second workspace only.
3. Sign out and sign in as a different test user in the same tab. Check Sales, search, and Clinic for that user's records.
4. In a separate session, revoke a staff member while they have a list open. Verify the list is removed, search omits the old data, and the staff member cannot reopen the restricted route.

### Firestore rules releases

When a checkpoint changes rules, run `npm run test:rules` and review the diff in [firestore.rules](firestore.rules). Publish that file in the Firebase Console under **Firestore Database → Rules**, or deploy it with the Firebase CLI after signing in and confirming the target project and any edits made in the console.

```bash
firebase deploy --only firestore:rules --project PROJECT_ID
```

[Firebase rules deployment guide](https://firebase.google.com/docs/rules/manage-deploy)

### Firestore membership and invitation indexes

The Firestore **Indexes** tab should list two composite indexes with **Collection group** scope and ascending field order. Use [firestore.indexes.json](firestore.indexes.json) as the reference.

| Collection ID | Fields in order |
| --- | --- |
| `members` | `status`, `uid` |
| `invites` | `email`, `status` |

Create any missing indexes in the target project and wait for them to finish building. This is a separate operation from publishing rules. Afterward, verify that a signed-in user can discover an active membership or a pending verified-email invitation and a billing employee can save an invoice. The local browser test covers invoice creation when the matching membership is absent from discovery and the account has a saved workspace.

### Invitation checks

The [invitation rules suite](tests/firestore-rules/invitations.test.mjs) exercises verified recipient matching, owner-only creation, duplicate pending invites, expiry, revocation, atomic acceptance, and protection of existing members. Use local Firebase Auth and a loopback SMTP test server for end-to-end email delivery tests.

1. With a verified owner account, open **Settings → Team**, add an employee and check the SMTP test inbox. Repeating an automated send within five minutes returns a cooldown. Test an SMTP failure and confirm the Gmail fallback and retry.
2. Open the invitation's `/login?team=1` link in a separate session. Sign in or create an account with the invited email, verify that address, and continue. Confirm the assigned role. A new invite-only account should open the invited workspace without creating its own.
3. Check that a different account, an unverified address, and an expired or canceled invitation cannot claim membership.

Publish the updated app and [Firestore rules](firestore.rules) as a coordinated release. Pending invitations created before checkpoint 05 lack the server-checked expiry timestamp and need to be reissued. Existing team memberships keep their assigned access.

### First invoice

Run `npm run test:browser` with the Firebase emulators. The first-invoice test creates a fresh retail owner, adds a product, selects full payment, drops the successful API response, reloads the draft and retries. Check that stock falls once and the receipt PDF downloads. It then adds a service and customer and tests partial payment and credit. Staff and quotation coverage remains in the core release suite.

New invoice drafts use tab session storage, scoped to the signed-in user and business. The editor accepts a draft for up to eight hours after the last write. Saving, discarding and signing out clear it. Check both recovery and expiry with `npm test`. Customer and item creation save independently of the invoice. No server-side draft is posted.

### Financial answers and consent

Run `npm test` for the four-record regression, credit notes, missing data, IST day boundaries, recorded GST and a 100,000-document calculation. The volume test uses memory and does not measure concurrent users or Firestore traffic. The assistant uses the loaded authorized ledger. Reload to include changes from other sessions. Sales include tax and exclude separate receipts. Profit and loss uses a different revenue basis.

Run `npm run test:browser` to check a new mobile business, local sales answers, tax question isolation and the consent step on a populated workspace. The local browser tests intercept provider requests. Run `node scripts/smoke-production.mjs` after promotion for signed-out checks at two widths. This command targets the live site, requires Playwright Chromium or PLAYWRIGHT_CHANNEL=chrome, and submits no business records.

### Cloud AI authorization checks

`npm run test:ai` runs the five production route handlers against local Firebase Auth and Firestore in the demo project `demo-udyammitra-ai-test`. It replaces NVIDIA requests with stub responses and uses synthetic JSON, CSV, PDF, and image data. It checks anonymous and invalid credentials, disabled and revoked accounts, cross-workspace and role denials, authorized calls, oversized inputs, concurrent requests, and provider failures. [AI authorization suite](tests/ai-routes/authorization.test.mjs)

Each account can make up to 24 requests in a one-minute window across workspaces. The per-route limits in that window are 12 for chat, 8 for tax and 8 for extraction, and 4 each for insights and vision. Requests beyond a limit return HTTP 429 with `Retry-After`. Chat, tax, extraction, and insights have JSON limits of 96, 48, 16, and 64 KiB respectively. Vision allows a 4 MiB JSON request, which fits a file just under 3 MiB after encoding. Scan PDFs with up to 15 pages.

The rate-limit collection is server-only under the existing default-deny Firestore rules. Checkpoint 06 requires Firebase Admin credentials on the app server and no additional Firestore rules deployment. See the [Cloud AI and OCR behavior checks](#cloud-ai-and-ocr-behavior) for response validation and live provider verification.

### Account recovery and onboarding checks

`npm run test:auth` uses local Firebase Auth and Firestore in the demo project `demo-udyammitra-auth-test`. Test files share one emulator and run serially to avoid lock timeouts across unrelated workspaces. Individual tests still exercise concurrent requests. The suite covers email signup, mock Google sign-in and resumption, denied writes and retry, concurrent setup, legacy workspace recovery, cross-workspace access, and reset-link use. [Auth integration suite](tests/auth/onboarding.test.mjs)

1. Sign up with an email, complete business details, and confirm the dashboard opens. Sign out and confirm the same account reopens the same workspace. Repeat with Google using the emulator popup.
2. Reject the first Firestore setup commit. Confirm the account stays signed in, the submitted details remain visible, and completing setup again creates exactly one workspace. For a clinic workspace, check that the owner member, profile, and default clinic settings exist together.
3. Open **Forgot Password?** from sign-in. Use the reset link printed by the Auth emulator to set a new password. Confirm the original password is rejected, the reset link is single-use, and the new password opens the same workspace. [Firebase Auth emulator guide](https://firebase.google.com/docs/emulator-suite/connect_auth)

Publish the updated `firestore.rules` with the app release. The signup transaction needs the rules that allow the first owner membership and initial clinic settings to be created with a new workspace. The app domain must be on Firebase Auth's Authorized domains list for the reset link to return to sign-in. [Firestore rules](firestore.rules) · [Firebase email action settings](https://firebase.google.com/docs/auth/web/passing-state-in-email-actions)

### Inventory adjustments and godown transfers

`npm run test:rules` runs the stock transaction suite with competing writers, a denied movement write, and retries. The global pool is the total stock minus the quantities assigned to named godowns. Adjustments change the total and the selected location. Transfers change the two named godowns and preserve the total. [Stock movement tests](tests/firestore-rules/stock-movements.test.mjs)

1. Add or reduce a fractional quantity in the global pool and in a godown. Confirm that reductions above the available quantity are rejected. Set an absolute quantity and compare the resulting stock and movement record.
2. Transfer stock between two godowns. In another session, reduce the same source while the transfer is pending. Confirm that committed requests fit within the source stock and that the overall total reconciles.
3. Reject a movement write and confirm that stock and history both stay unchanged. Retry the same request and confirm one movement. If the first commit succeeds but the response is lost, retry an unchanged form and confirm it records no duplicate.
4. Edit quantities for more than one location on the item details page. Reload and compare the saved counts to the movement records.

Publish the updated [Firestore rules](firestore.rules) with the app release. Checkpoint 08 adds inventory-editor access to immutable request receipts in `stock_operations`.

### Sales invoice posting

`npm run test:auth` exercises the sales invoice API with local Auth and Firestore. Test a sales editor who has inventory view access, a sales viewer, and a user from another workspace. Verify that an invalid invoice, insufficient stock, or a rejected write leaves both the invoice and stock unchanged. Retry in the same form and confirm that there is exactly one invoice and one set of stock movements. [Sales invoice tests](tests/auth/sales-invoice.test.mjs)

Confirm that discounts reduce the taxable amount and that the preview and saved invoice round line amounts and tax to two decimal places before summing. Include a service line and repeat a product on two lines. The service leaves stock unchanged, and the product quantities combine. Stock comes from the global pool first, then from existing godowns in document ID order. Editing a posted, unpaid invoice applies only the stock difference. Older invoices whose original deductions cannot be verified keep their existing item quantities.

Release the updated app with [Firestore rules](firestore.rules) and Firebase Admin credentials on the server. Direct Firestore invoice creation and financial edits are blocked so they cannot bypass stock posting. Record invoice payments through the app.

If the default production build fails while resolving Google Fonts in Turbopack, run `npm run build -- --webpack`. Checkpoint 09 passed the production build with that command.

### Invoice payments

`npm run test:auth` verifies initial, partial, and final collections, overpayments, concurrent submissions, rollback, and repeat requests. The payment API uses the current invoice balance and records amounts to the paisa. The invoice update and its linked receipt commit together. [Invoice and payment tests](tests/auth/sales-invoice.test.mjs)

1. Create an invoice with an initial amount received. Verify the linked receipt and the remaining balance.
2. Open the payment form as a sales editor and submit a partial collection. Repeat with a failed request and a retry after a committed response is lost. Confirm there is one receipt per successful collection.
3. Reload the invoice, pay the displayed balance, and reload again. Confirm zero due and a disabled payment button. Check that overpayments and requests by a sales viewer or an unrelated user are rejected.

Initial receipts use the invoice date for a new invoice. Collections recorded later use the posting date. The cash inflow report counts linked receipts on their own dates and retains the portion recorded on legacy invoices with no corresponding receipt.

Release the updated rules with the app. The rules block direct invoice balance changes and direct writes to linked sales receipts. [Firestore rules](firestore.rules)

### Customer and supplier balances

`npm test` checks signed balances, linked and legacy payments, aging buckets, date-filtered statements, read scopes, and contact exports. `npm run test:auth` checks the customer credit limit against posted ledger history and competing invoice requests. [Ledger fixtures](tests/party-balances.test.mjs) · [Invoice API tests](tests/auth/sales-invoice.test.mjs)

1. Open a workspace with a customer and a supplier who have opening balances and posted documents. Verify that Parties, Dashboard, and both aging reports agree. In a separate role with sales access only, confirm supplier balances are unavailable.
2. Post an invoice with an initial payment. Record a later payment, then reload. Compare the customer balance in Parties and Dashboard with receivables aging, the party ledger, and the exported amounts.
3. Filter the party ledger to a period after the first invoice. Verify the opening row carries prior activity and the closing amount equals that opening balance plus the period entries. Export the statement and compare its closing amount.

Negative balances are amounts to receive and positive balances are amounts to pay. The ledger counts linked receipts on their recorded dates and uses the unlinked portion of older paid totals on the invoice or bill date. Drafts, cancelled documents, estimates, and purchase orders carry no balance. Aging applies linked payments to their document first, then offsets the oldest open amounts with other credits. The app derives balances from the current workspace's permitted transactions and requires no Firestore rules update for this checkpoint.

---

## 2. Manual QA Verification Checklist

Follow this checklist using two different browser sessions (e.g., standard browser window for the **Owner** and an incognito / secondary profile for the **Employee**).

### Pre-requisites:
- Business vault created with an authenticated owner user.
- A secondary Google or email account for the employee.

---

### Verification Steps

- [ ] **Step 1: Owner Invites an Employee**
  1. Log in as the Business Owner.
  2. Navigate to **Settings** → click **Manage Team & Roles** (or direct URL: `/settings/team`).
  3. Click **Add Employee**.
  4. Enter the employee's email (e.g. `employee@example.com`).
  5. Select role: **Billing Executive**.
  6. Verify the permission matrix preview shows:
     - Sales: `EDIT`
     - Inventory: `VIEW`
     - Parties: `EDIT`
     - Purchases, Banking, Expenses, Clinic, Reports, Settings: `NONE`
  7. Click **Send Invitation**.
  8. Verify the email appears in the **Pending Invitations** section with status `Pending Sign-In`.

- [ ] **Step 2: Employee Signs In & Auto-Claims Membership**
  1. In a separate browser session, open the link ending in `/login?team=1`.
  2. Sign in or create an account with the exact invited email address. Verify that address if prompted.
  3. Confirm the invite is accepted and the assigned membership appears. An existing user can select the invited workspace in Settings.
  4. Confirm that only permitted navigation items are visible:
     - **Visible**: Home, Sales, Parties, Items (Inventory in read-only).
     - **Hidden**: Purchases, Orders, Expenses, Clinic Workspace, Reports, Banking, Settings.

- [ ] **Step 3: Route-Level Access Guard Enforcement**
  1. In the employee's browser, manually paste restricted URLs into the address bar:
     - Direct visit to `/purchases`
     - Direct visit to `/banking`
     - Direct visit to `/settings/team`
  2. Confirm that each restricted route displays the **Access Restricted / Permission Denied** screen with:
     - "Your current role (Billing Executive) does not have view permissions to access this module."
     - "Return to Dashboard" action button.
  3. Confirm the page does not crash, flash blank, or expose raw data.

- [ ] **Step 4. Shared transaction permissions**
  Run `npm run test:rules` to verify the database boundary. For the signed-in check, open **Sales**, **Purchases**, and **Purchase Orders** using an owner, a sales-only member, a purchases-only member, and read-only members. Verify that the permitted lists show their documents, restricted routes display **Permission Denied**, and read-only members cannot open payment recording, bill import, or order creation. Revoke sales access while the sales list is open and confirm that the list is removed.

- [ ] **Step 5: Real-Time Role Elevation**
  1. Return to the Owner's browser window at `/settings/team`.
  2. In the team roster, find the employee and click **Edit Role**.
  3. Change the role from **Billing Executive** to **Manager**.
  4. Click **Save Role Changes**.
  5. Look at the employee's browser window:
     - The real-time snapshot listener propagates the change immediately without requiring a full page refresh.
     - Nav items (Purchases, Expenses, Banking) become visible.

- [ ] **Step 6: Real-Time Access Revocation**
  1. In the Owner's browser at `/settings/team`, click the **Revoke** button next to the employee.
  2. Notice the employee's badge changes to `Access Revoked`.
  3. In the employee's browser, observe that their active permissions are cleared in real time.
  4. Any subsequent read or write request from the employee is rejected by Firestore security rules.
  5. In the Owner's browser, click **Restore** to reactivate their access.

- [ ] **Step 7: Owner Protection & Immutability**
  1. In `/settings/team`, verify the Owner's row:
     - Badge says `Vault Owner` and `Protected Root Account`.
     - "Edit Role", "Revoke", and "Delete" buttons are disabled/absent for the owner.
  2. Even if a malicious request attempts to update or delete `businesses/{id}/members/{ownerUid}`, Firestore Security Rules enforce `memberId != request.auth.uid` and `memberId != ownerId`, blocking any owner demotion or deletion.

- [ ] **Step 8: Single-Owner Business Backward Compatibility**
  1. Log into an older or newly created business account with no `members` subcollection.
  2. Confirm the owner retains 100% full access to Sales, Purchases, Inventory, Banking, and Settings without errors.

## Purchase bills and stock receipt

1. Sign in as a purchase editor and post a bill with a product, a service, a named custom line, and an initial payment. Check the bill detail, supplier balance, and inventory from a fresh sign-in. The product quantity should increase in the global pool with one linked stock movement per product. Service and custom lines leave inventory alone.
2. Post an unpaid bill. Open it from Purchases, increase a product quantity, then reopen the bill and reduce it. Check that the changes use only the difference and that a reduction exceeding the global pool is rejected.
3. Open the form for the same bill in two sessions. After saving one edit, verify that a submission using the older revision is rejected. Simulate a failed save and a lost response after a commit. Retrying the same submission should leave one bill and one set of stock and payment records.
4. Review an imported receipt draft. Verify that it stays out of posted totals until saved. In a cash-flow report, verify that each linked payment is counted on its payment date.

Release the app and [Firestore rules](firestore.rules) together. Updated rules restrict direct purchase writes to unpaid drafts and reserve posted purchase bills and linked payment records for the server. The deployed app needs Firebase Admin access for this endpoint. On earlier bills with no verifiable receipt history, financial edits can preserve tracked quantities without receiving them again.

## Purchase order conversion

1. As a purchase editor, open a sent purchase order and choose **Receive Items**. Confirm the vendor and item identities are fixed. Enter 1.5 units against a four-unit order and save the bill.
2. Reopen the order after a reload. Confirm 1.5 received and 2.5 remaining, one linked bill, and just 1.5 units added to product stock. Receive the remaining 2.5. Confirm **Fully billed**, zero remaining, and two linked bills that each link back to the order.
3. Block a stock write and retry the same request. Confirm the failed attempt left progress, inventory and related records intact. Repeating a successful request returns its original bill. A stale order page and a duplicate bill number are rejected.
4. For orders with repeated items, change each original line independently and enter zero for any line left for a later bill. Verify that price and tax can be recorded per bill and the form apportions the suggested order discount by received quantity. Check that quantity and order line identity are fixed when editing posted bills.
5. Older full conversions retain their original bill and link. The server can recover a single historical bill with a valid reverse link or post a single historical linked draft in place. Conflicting historical links require review.

Release the app and [Firestore rules](firestore.rules) together. Only the server may set received quantities, the order revision and fulfillment status. The existing linked-bill query needs no new index.

## Expense posting

1. As an expense editor, post a normal expense and verify the category, amount, and payment method after reload. Confirm stock is unchanged. Check that a viewer can read categories and expenses without editing them.
2. With expense and inventory edit access, record damaged stock in the global pool or a named godown. Verify the server uses the purchase price and records the location, stock movement, and non-cash expense together.
3. Simulate a failed stock write and a lost response after commit. Retry and check that one expense and one stock deduction remain. Attempt removal with an expense editor who lacks inventory edit access, then with an authorized editor. Stock is restored once to the original location.
4. Verify that bulk removal checks the whole selection before changing expense or stock records. Older inventory losses without a verifiable movement require manual reconciliation. Missing products or locations also prevent automatic reversal.

Release the app with the updated [Firestore rules](firestore.rules). Expense documents and expense-linked stock movements are written by the server. Category management retains expense-edit permissions.

## Expense receipt attachments

1. Save an expense and use **Attach receipt** on its row. Choose one PDF, PNG or JPEG up to 4 MB. Try an oversized file and a renamed file with a mismatched signature. Verify both are rejected and the expense remains intact.
2. Reload and download the attachment. Check the name, bytes and account access. Expense viewers can download. Upload and removal require expense edit access. Direct Storage reads, writes, listing and download URLs are denied.
3. Retry after a failed upload with the same file. An incomplete upload cannot be downloaded. Remove an attachment and reload. If Storage fails during removal, retry until both the object and its attachment metadata are cleared. An expense with a receipt must have its attachment removed before the expense can be deleted.

Before hosted verification, provision a private Firebase Storage bucket, configure its name and the server's object permissions, and publish the [Storage rules](storage.rules). The emulator uses a synthetic bucket and requires no cloud billing.

## Recurring invoices and expenses

1. From **Sales → Recurring Invoices** or **Expenses → Recurring Expenses**, choose a posted template, a weekly or monthly schedule, and a start date in the selected time zone. Invoices are generated unpaid using the original due-date offset. Inventory-loss expenses are excluded.
2. Choose **Run Due Now** twice for a due schedule. Verify one posted record, one inventory deduction for a stocked invoice, and the next date in the schedule after reload. Record amounts and stock checks use the existing posting flows.
3. Test a January 31 monthly schedule through February and March, a weekly schedule across a daylight-saving transition, and a due time immediately before and after local midnight. Verify a failed stock check leaves the same period due for retry and cancellation preserves earlier records.
4. For hosted verification, publish the [Firestore rules](firestore.rules) and the ascending collection-group index on `recurring_schedules.nextRunAt`. Configure a Production-only `CRON_SECRET`, then deploy [the Vercel cron job](vercel.json). The daily job checks which periods are due in each schedule's own time zone. Confirm the endpoint denies unauthenticated requests.

## Approvals and business audit history

1. As the workspace owner, open **Approvals** from Purchases or Expenses and enable **Require owner approval**. As staff with edit access, fill out a purchase bill. Try **Save Purchase Bill**, then choose **Request approval**. Repeat for a new expense. Verify the pending requests are visible to the requester and that neither record appears in the ledger yet.
2. As owner, approve the bill and reject the expense with a reason. Verify the bill and its stock movement after reload and confirm the rejected expense is absent. As the requester, verify both outcomes and the rejection reason. Review controls and audit history should be absent for staff.
3. Open **Business audit history** as owner. Confirm the accepted decision, rejected decision, and denied direct posting each show an actor, action, and timestamp. The Auth tests also cover concurrent decisions, permissions revoked before posting, cross-workspace access, and retry recovery.
4. For hosted verification, publish the [Firestore rules](firestore.rules) and [approval composite index](firestore.indexes.json), then deploy the app and repeat the flow in a test workspace. The optional policy only applies to manual posting of purchase bills and expenses. Recurring expenses continue to use their schedule permissions.

## Scheduled reminders

1. Open **Notifications → Scheduled reminders** as owner. Turn on invoice due and overdue reminders and low-stock alerts. Choose the invoice lead time and workspace time zone, then save. Both categories are off by default.
2. With an unpaid sales invoice due within the lead time and a product at or below its threshold, click **Check now** twice. Verify the inbox keeps one reminder for each event after reload. In later checks, an outstanding invoice can progress from due soon to due today to overdue. A low-stock alert is generated again after a check observes stock back above the threshold and a later check finds it low again.
3. Confirm that staff with only Sales view access can see sales reminders, and that they cannot access low-stock reminders, workspace settings, or run history. Verify that disabling a category stops new alerts while keeping the previous deliveries.
4. Run the Auth emulator suite to check failed delivery. The test interrupts a Firestore inbox write, confirms that the alert and its deduplication state both roll back, and verifies that the next eligible run records one delivery. The owner can use **Check now** to retry immediately.
5. For hosted verification, publish the [Firestore rules](firestore.rules) and [index configuration](firestore.indexes.json), configure `CRON_SECRET` in Vercel Production, then deploy and confirm a daily check in a test workspace. Delivery uses the in-app inbox. The owner can see the latest 20 runs, including failures, in **Delivery history**.

## Scheduled exports and workspace recovery

### Verify a closed-month workbook

1. As the owner, open **Reports → Scheduled exports**, or **Settings → Exports and workspace recovery**. Enable monthly exports and choose the reporting time zone. The first run covers the latest closed month. Subsequent runs continue one month at a time.
2. Select **Generate due workbook** and download the XLSX. Compare the sales and purchase registers, Day Book, P&L, Cash Flow, GST Summary, expense categories, and aging to the equivalent Reports tabs for that month. Verify that a collection timestamp after local midnight belongs to the new month.
3. Run again and confirm there is one workbook per month. The emulator also verifies overlapping executions and blocked access for staff. A failed month stays due, and the page displays the latest failure. The hosted daily job reuses the Production `CRON_SECRET` and needs the Firestore schedule index.

### Back up and restore a workspace

1. Configure a stable server-only `WORKSPACE_BACKUP_SECRET` of at least 32 characters. Keep it with your deployment secrets. Restoring a backup requires that same signing key and the Firebase owner account that created the backup.
2. Open **Settings → Exports and workspace recovery** as the owner and choose **Download workspace backup**. Store the archive in private encrypted storage. The archive is signed for integrity and can contain financial records, patient data, and receipt files.
3. Use a synthetic test workspace first. Upload the JSON in **Restore into a new workspace**, and wait for the app to open the new copy. If the original workspace is gone and the app prompts for setup, create a fresh workspace to reach the restore screen.
4. Compare party balances, invoice and payment links, expense receipts, bank reconciliation and matched rows, warehouse quantities, and a sample report. The original workspace stays separate. The copy starts with just the owner, with monthly export and reminder jobs disabled. Active recurring schedules are copied as cancelled, pending approvals are closed, and public report links and team invitations are excluded.
5. If an upload fails, retry with the same file in the open page. The restore uses a request ID so a retry cannot publish a second copy. The emulator checks this behavior and verifies receipt bytes after recovery.

The in-app archive supports up to 400 Firestore records, 2 MiB of combined receipt files, and a 4 MiB archive file. Larger workspaces need an administrator-managed Firestore and Storage backup workflow. The monthly workbook supports up to 8,000 records per input collection and an 800 KiB generated file. [Vercel Functions payload limits](https://vercel.com/docs/functions/limitations#request-body-size)

## GST integrations

### GSTR-2B and filing calendar

1. Open **Reports → GST workspace**. As a user with Reports, Purchases, and Parties view access, select the return month and import the GSTR-2B document-details JSON for the workspace GSTIN. The comparison uses regular B2B invoice rows and matches supplier GSTIN, invoice number, and document date. Use the CSV for review of amount mismatches, missing records, duplicate keys, and other flagged rows. The comparison uses taxable value and total tax. Review eligibility, tax components, and excluded sections in the portal before using the figures. [GST Portal GSTR-2B guide](https://tutorial.gst.gov.in/userguide/returns/Manual_gstr2b.htm)
2. Import a malformed file or one for another GSTIN or period. Confirm it is rejected, then retry with the correct file. The parser tests cover invoice-level amounts and line-level totals. The local fixture is synthetic. Confirm the file layout with a real portal download before hosted rollout. [GSTR-2B provider response reference](https://docs.enriched-api.vayana.com/routes/basic/gstn/apis/returns/Gstr-Download-Lite-Api/gstr-2b/)
3. Check the standard filing calendar for a monthly return, the first two months under QRMP, and quarter-end in Maharashtra and West Bengal. Compare with the GST Portal's due dates for the selected taxpayer, period, and applicable extensions. [GST welcome kit](https://tutorial.gst.gov.in/downloads/news/welcome_kit_for_new_taxpyers.pdf#page=20) · [QRMP advisory](https://tutorial.gst.gov.in/offlineutilities/returns/QRMP_Advisory.pdf#page=4)

### E-invoice and e-way bill

1. Open a posted domestic B2B sale with supplier and customer GSTINs, then choose **GST documents**. Enter the dispatch and destination address and line classification. Prepare and download the IRP v1.1 request JSON. For a regular outward road shipment of goods, choose **E-way bill**, add the vehicle and distance, and prepare the independent NIC v1.03 request JSON. [Notified e-invoice fields](https://einvoice6.gst.gov.in/content/notified-e-invoice-schema/) · [NIC e-way bill request schema](https://docs.ewaybillgst.gov.in/apidocs/version1.03/generate-eway-bill.html)
2. The download is the single-document request data. Direct submission, encrypted provider envelopes, the provider's bulk-upload wrapper, and signature verification require external tools or a separate provider connection. Complete generation externally through the authorized portal or provider, then enter its IRN and acknowledgement or its 12-digit e-way bill number and issue date. Use the official portal for cancellation and other document variants.
3. As a local test, record a synthetic rejection, correct the draft, and retry. Record a synthetic result of the correct format against the current draft. Confirm that malformed or duplicate references and changed invoice data are rejected. Reload and verify the saved result. A recorded reference prevents local invoice edits. The Firebase test also verifies read and write permissions and two concurrent requests for the same result.
4. Publish [Firestore rules](firestore.rules) for `gst_documents` and `_gstDocumentKeys`. Use a provider sandbox or test registration to verify external acceptance before treating the workflow as hosted. Synthetic local reference checks do not establish portal issuance.

## Inventory extensions

1. Create two items with the same product name but different variants or batch numbers. Enter a unique barcode for each. For a boxed item, choose the base unit and enter `BOX` and its base-unit conversion factor. In Inventory, search by barcode, variant, and batch. Verify that assigning a barcode already in use is rejected.
2. Use **Convert BOX** during a stock adjustment or transfer. Check the base quantity before saving, then verify the source and destination balances and the batch label in the movement history. For a product with 12 pieces per box, 1.25 boxes must yield 15 pieces.
3. Open a sales invoice and scan or type the barcode. A keyboard-style scanner can finish the entry with Enter. Apply an alternate quantity, post the invoice, and check the base quantity, rate, and batch description on the invoice. Verify that only the selected batch's stock changes and an invoice dated after its expiry is rejected. The same converter is available on purchase bill quantities.
4. Filter Inventory and select **Export catalog XLSX**. Import the file into a separate test workspace and verify leading barcode zeroes, variant, batch, expiry, conversion factor, and opening stock. The workbook carries the selected items' total stock as opening stock. Use the workspace backup for location balances and movement history.
5. Publish the [Firestore rules](firestore.rules) together with the app. The `item_barcodes` collection claims each barcode within its workspace. The emulator verifies duplicate imports, controlled reassignment, and denial of writes that break the claim.

## Contact and item imports

1. Export a customer and vendor to CSV, Excel, and vCard. Import them in a separate test workspace and check names, roles, phones, emails, and addresses. Spreadsheet files also preserve opening balances, credit limits, and payment terms. vCard displays balance notes as contact information and starts the imported ledger at zero.
2. Import an item CSV or workbook containing a valid product, a duplicate name, a malformed price, and a service with a stock quantity. Check the row statuses and verify inventory contains only the accepted items with their opening quantities. The item sample CSV uses the same parser.
3. Force one accepted row to fail after another row succeeds. Retry from the preview. The saved row should remain saved and the failed row should import once. Check an already-committed row can be safely retried after a lost response.
4. On a device whose browser exposes the contact picker, choose phone contacts and confirm they appear in the same preview before saving. Automated and Edge tests simulate supported picker responses. A physical Android device remains a release check.

Release the updated [Firestore rules](firestore.rules) with the app. The contact and item import keys use the existing Parties and Inventory edit permissions. Each key and its imported record are saved in the same transaction.

## Invoice PDF and sharing

1. Open a sales invoice with a workspace logo, signature, and GSTIN. Compare the screen, file download from the invoice and Sales list, and browser print. Check the line values, GST, discount, amount paid, remaining balance, and due date.
2. Print a long invoice and download its PDF. Verify continuation pages include the item rows and that totals, signature, and footer are readable.
3. Try file sharing with support enabled and unavailable. A supported browser receives the prepared PDF. An unavailable share downloads the same file for manual attachment. Cancelling the share sheet ends the action.
4. Test a partial payment with a synthetic UPI address. Confirm the QR uses the saved outstanding amount, invoice number and workspace name. With a missing or invalid UPI ID, the invoice explains payment is unavailable and leaves out the QR. Fully paid, cancelled and draft invoices also omit the payment QR.

This checkpoint uses the existing business, party, and invoice read permissions. It needs no new Firestore rule changes.

## Cash flow and dashboard totals

1. Post a sales invoice dated in the previous month with an initial payment of ₹30.10. Record a later payment of ₹50.00 in the current month. Expect ₹30.10 in the earlier month, ₹50.00 in the current month, and ₹80.10 across both periods. Compare the dashboard month and all-time views with the Cash Flow report.
2. Add a linked vendor payment of ₹40.01 and an ordinary expense of ₹12.31 in the current month. Expect ₹52.32 in current outflows. An inventory loss affects profit and stock but leaves cash outflows unchanged. Verify the report CSV and Excel totals match the displayed figures.
3. Filter the current period by an item from the earlier invoice. Its linked payment is still included. An item filter selects payments for invoices containing that item at their full recorded amount. General operating expenses with no item association are excluded by the item filter.
4. Sign in with sales access only and reports view. Inflows remain visible. Outflows and net cash flow show Unavailable. Test a legacy invoice with a stored paid amount. Amounts with no matching receipt remain on the invoice date.

This checkpoint uses the existing Firestore read permissions and needs no new rules.

## Financial statement and export parity

1. Use the fixed ledger in the financial-report tests. For November 2026 it expects sales after discounts of ₹180.00, cost of sales of ₹60.00, operating expenses of ₹10.00, inventory loss of ₹5.00, and net profit of ₹105.00. An applied Rice filter changes sales revenue to ₹120.00 and net profit to ₹55.00. Edited filters take effect only after applying them.
2. Compare the financial statements and selected registers with PDF, CSV, and Excel. The downloads include every row in the selected report. An empty report retains its column headers. A saved snapshot preserves the same scope and rows.
3. In the same ledger, November receivables are ₹192.40 before the December collection. Aging uses the selected end date. The current balance sheet uses recorded cash and inventory balances and posted party activity through today. Its net GST figure is an estimate from recorded invoices and bills.
4. Stock valuation uses current on-hand quantities and purchase prices. The item filter applies. The Rice fixture has 8 kg at ₹30.00 and a stock value of ₹240.00.
5. Review the rows before publishing a saved snapshot. An enabled public link exposes the saved report to anyone with the link. The existing Firestore report permissions and publication flow apply.

### GSTR-1 draft review

1. In Business Settings, enter the test workspace's regular GSTIN. Open Reports → GST Summary. Select a filing month from August 2024 onward and the preceding financial year's turnover band. Change the report's party, item, and date filters and verify that the review keeps the full filing month.
2. Expand a posted sale. Confirm the place of supply and buyer registration. For a registered buyer, check the suggested party GSTIN against the original invoice. Enter the HSN/SAC and GST unit for each line. Check that four digits are insufficient when the six-digit turnover band applies and that the download identifies invoices with missing data.
3. Review one intra-state and one inter-state invoice with mixed rates. Reconcile taxable values and taxes with the saved invoices. The review allocates the odd paise from an intra-state line to CGST. Verify that an inter-state sale to an unregistered buyer appears in B2CL only when the invoice value is above ₹1 lakh. Smaller unregistered supplies are grouped by rate and place of supply. HSN/SAC is grouped separately for B2B and B2C.
4. Download the draft and check its supplier GSTIN, `MMYYYY` filing period, invoice counts, exceptions and section totals. Verify that an invalid supplier GSTIN blocks the download and a month with no posted sales produces empty tables. Review entries are temporary and clear when you leave GST Summary.

The download uses UdyamMitra's `udyammitra-gstr1-review-v1` schema and is for accountant review. GSTIN checks are local. Confirm registration and HSN/SAC master entries separately. The review covers monthly regular domestic taxable invoices. Nil or exempt supplies, exports, SEZ, reverse charge, cess, notes, amendments and other filing tables require separate treatment. GST Portal upload compatibility remains open. [GST Portal guide](https://tutorial.gst.gov.in/userguide/returns/Creation_of_Outward_Supplies_Return_in_GSTR-1.htm)

### Cloud AI and OCR behavior

1. Open **Purchases → AI Receipt Scanner** with a synthetic receipt. Check the vendor, date, invoice number and lines in **Receipt preview**. Confirm that discarding the preview creates no transaction. Choose **Save draft and continue** and verify that one unpaid draft opens in the bill editor. Inventory and ledger balances should change only when a bill is posted.
2. Open **Items → Import** and choose a synthetic PDF or image catalog. Review the items and any fields filled with defaults. Verify that inventory changes only after confirming **Import Items**. Repeat with inline receipt or single-item scanning and confirm the fields stay in the form until saved.
3. Try a corrupt PDF, a blank or unreadable file, and a simulated malformed or timed-out provider response. Verify that the user sees a retryable error and can select another file. Ask chat a supported balance question while the cloud provider is unavailable and verify that the local reply still works.
4. Run `npm run test:ai` for the authenticated route and provider-stub tests, including API-only transaction extraction, ordered bulk PDF results, image OCR fallback, invalid results and timeouts. With the server-side `NVIDIA_API_KEY`, check AI Insights with sample sales and expenses. Also try an open-ended Copilot question, Tax Assistant, and a synthetic receipt image. Import a multi-page synthetic catalog and compare the preview count and prices against the file. Local image OCR uses the English Tesseract model.

Scan limits are under 3 MB, up to 15 PDF pages and up to four pages requiring image OCR per PDF. Bulk inventory previews support up to 100 items per AI upload. Purchases accept PDF, PNG, JPEG, WebP, CSV and plain text. Bulk inventory uses AI for PDF and common images and parses Excel and CSV locally. The hosted provider can receive the uploaded image or text extracted from the document. These changes use the existing Firestore rules.

### Support and public links

1. Open the public Help Center, search for a topic, and use **Open workspace support**. Sign in and confirm that the app returns to Support.
2. In a test workspace, choose a category and submit a synthetic issue. Verify the saved reference and check that the same reference and description appear in **Your recent tickets** after reload. Simulate a failed write and verify that the form retains the description and allows retry.
3. Run the Firestore rules suite to verify that another user, workspace owner, non-member, or revoked member cannot access the requester’s private tickets. Requesters can read their 25 most recent tickets. Support operators with Firebase IAM access can review tickets at `businesses/{businessId}/supportRequesters/{requesterUid}/supportTickets/{ticketId}`.
4. Open the landing product and demo anchors, legal links, and pricing links. Check the test mode warning and verify that no live checkout is available. In Banking, use the verification and financing demos and confirm that invoice UPI opens an eligible sales invoice with the workspace’s configured QR.

Publish the updated [Firestore rules](firestore.rules) to the same project used by the app before releasing the support form. The Firebase CLI requires deployment access to that project. For a console rollout, verify the project and publish the rules in **Firestore Database → Rules**.

### Manual bank and cash accounts

1. As the workspace owner, open **Banking** from the navigation. Create a bank account with ₹1,000.25 and a cash register with ₹80.10. Confirm both starting current balances and total liquidity of ₹1,080.35 in an empty workspace.
2. Edit the bank opening balance to ₹500 and its current balance to ₹1,250.25. Edit the cash current balance to −₹10.10. Reload and verify total liquidity of ₹1,240.15 in Banking, Dashboard, and Balance Sheet. The balances are entered manually.
3. Cancel an account deletion and check that the row remains. Confirm the deletion and verify the updated total after reload. Test a legacy account that stores only its opening balance and verify that the app uses it as the initial current value.
4. Sign in as a banking viewer and verify that account rows are visible while create, edit, and delete controls are unavailable. Open the create and edit URLs directly and verify access is denied. The rules suite verifies editor writes, owner-only deletion, and malformed values.

Publish the updated [Firestore rules](firestore.rules) with the account changes. The same rules file includes support ticket access from checkpoint 21.

### Workspace navigation and search

1. As an owner, use **Ctrl+K** or **Cmd+K** to open workspace search. Check sales invoices, purchase bills, parties, and items. Confirm that invoices and bills open the matching record. Use Escape to close the dialog and verify that focus returns to the opener. Enter an unmatched query and verify the empty result message.
2. As a staff member with purchase edit access, party and inventory view access, and no sales access, verify that the create action opens a purchase bill and sales results are absent. Verify that search opens read-only results in focused lists. Check that direct URLs for restricted features display a permission message.
3. Generate in-app notifications by saving report snapshots. At desktop and mobile widths, mark one read, mark all read, dismiss one, and clear the tray. Browser alerts can be enabled from the tray.
4. Open and close the mobile drawer with the More button and Escape. Switch to a second workspace from Settings and verify that the prior workspace’s search records and notifications are cleared.

The in-app tray holds notifications for the active workspace in the current app session. Checkpoint 23 adds no Firestore rules changes.

### Margin calculator

1. Enter ₹118 as a GST-inclusive cost with 18% GST and a 20% target. Markup should give ₹120.00 before GST and ₹141.60 including GST. Gross margin should give ₹125.00 before GST and ₹147.50 including GST.
2. Keep gross margin selected and enter 10 paid and 2 free units. At the regular price the effective margin should be 4%. The adjusted price should be ₹150.00 before GST and ₹177.00 including GST. Set the paid quantity to zero with free units present. The calculator should explain the error and hide the result.
3. Try blank and malformed costs, a 100% gross margin, and fractional quantities. Choose a product with zero cost and zero GST to verify that both inputs stay zero and applying a price is disabled.
4. As a user with inventory edit access, select a product with ₹12.34 pre-GST cost and 5% GST. A 2.50% markup should give ₹12.65 before GST and ₹13.28 including GST. Apply the price and select the product on a single-unit sales invoice to verify the same rate and total. Repeat with inventory view-only access and verify that the calculator can read the product while the apply action is unavailable.

The scheme estimate excludes GST from profit and adds the cost of free units. The calculation rounds the pre-GST recommendation up to a paise when needed, and then calculates GST using the same rounding as an invoice line. Checkpoint 24 adds no Firestore rules changes.
