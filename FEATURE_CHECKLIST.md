# UdyamMitra Feature Checklist

Reviewed 30 November 2026 against the local working tree, including the existing AI changes.

## What UdyamMitra does

UdyamMitra is a web app for Indian small businesses that need to issue GST invoices, record sales and purchases, track stock and balances, and prepare reports for bookkeeping. The main workflow connects customers and suppliers, invoices, payments, stock movements, expenses, and reports. A dedicated clinic workspace adds patient billing, doctor and service directories, pharmacy stock, supplier purchases, outstanding balances, and clinic cash flow.

The app uses Next.js and React for the interface, Zustand for client state, and Firebase Auth and Firestore for identity and business data. A local chat engine handles common bookkeeping questions. Cloud AI handles broader queries and document extraction, and SMTP supports invitation delivery.

## Verified locally

- [x] TypeScript passed with `tsc --noEmit --incremental false`.
- [x] The six top-level test files passed. Node reported 42 passing results for `node --test 'tests/*.test.mjs'`. The default `npm test` script runs the security simulation file only. [Package scripts](package.json)
- [x] Contact parser tests exercised vCard import, phone normalization, spreadsheet column and tag mapping, and browser-contact data parsing. A direct smoke test of the production vCard formatter also passed checks for tagging, phone formatting, escaping, and batch output. [Import tests](tests/vcard-parser.test.mjs) · [Spreadsheet tests](tests/spreadsheet-parser.test.mjs) · [vCard formatter](lib/export/vcard.ts)
- [x] The local chat engine answered the tested receivables, payables, party balance, low-stock, reminder-draft, and GST-guide queries. [Chat engine tests](tests/chat-engine.test.mjs)
- [x] The clinic script reported 8 passing scenarios for billing arithmetic, stock changes, supplier balances, aging, partial payments, doctor payouts, GST arithmetic, and industry selection. It exercises fixture logic. [Clinic tests](tests/clinic.test.mjs)
- [x] The in-memory security model passed its simulated access tests. The separate Firestore emulator suite reported 27 passing tests for the covered roster, owner protection, direct sales permissions, and revocation cases. Its sales tests use the direct `sales` collection. The application uses a shared `transactions` collection that needs its own coverage. Firebase CLI 14 ran the suite with local Java 17. The default CLI resolved to v15, which requires Java 21 or later. [Security simulation](tests/security-rules.test.mjs) · [Emulator suite](tests/firestore-rules/team-access.test.mjs)
- [x] The production build passed after allowing Google Fonts downloads. Chart rendering emitted a warning about container dimensions during prerendering.
- [x] The production server returned HTTP 200 for 12 routes, including the landing page, login, signup, dashboard, sales, purchases, inventory, banking, reports, team settings, clinic, and web manifest. This check covers the HTTP response before sign-in.
- [ ] ESLint reported 59 errors and 223 warnings. The largest error group was explicit `any` usage, followed by React Hooks lint errors.

## Implemented features to verify end to end

Use a test workspace with sample data. Since these workflows were reviewed in code, carry each check through save and reload before marking it complete. Include permission-denied, failed-save, and retry cases for financial and clinical records.

- [x] **Sign-in and setup.** Checkpoints 04 and 07 verified workspace switching during a pending load, email and Google signup, recovery from a failed workspace save, returning sign-in, password reset, and logout against local Firebase emulators. [Auth provider](hooks/useAuth.tsx) · [Account recovery tests](tests/auth/onboarding.test.mjs)
- [ ] **Team access.** Test an owner inviting an employee, invite acceptance, role changes, read-only screens, revocation and restoration, and automated SMTP or manual Gmail delivery. Check permissions across modules and verify that billing staff can complete the invoice and stock workflow with their assigned role. [Team management](app/(dashboard)/settings/team/page.tsx) · [Team QA guide](TESTING.md)
- [x] **Workspace navigation, search, and in-app alerts.** Verify permitted routes, search destinations, no-results handling, workspace isolation, and tray actions on desktop and mobile. [Dashboard](app/(dashboard)/dashboard/page.tsx) · [Global search](components/ui/GlobalSearchModal.tsx) · [Notification store](store/useNotificationStore.ts)
- [x] **Sales invoice posting.** Verify discounts, tax rounding, product and service lines, billing staff permissions, and atomic stock posting with rollback and retry. [Sales invoice tests](tests/auth/sales-invoice.test.mjs)
- [x] **Sales collections.** Initial, partial, and final collections post with linked receipts. Checkpoint 10 covers rollback, concurrent collections, overpayment, and retries. [Invoice and payment tests](tests/auth/sales-invoice.test.mjs)
- [x] **Sales quotations.** Draft and accept quotations, then convert them into one linked unpaid invoice. Only conversion posts stock and receivables. [Quotation screens](app/(dashboard)/sales/quotations/page.tsx) · [Acceptance tests](tests/auth/sales-invoice.test.mjs)
- [x] **Sales and purchase returns.** Post linked credit and debit notes for partial and full returns. Verify stock, balances, GST and Day Book adjustments, role restrictions, and retry safety. [Acceptance tests](tests/auth/sales-invoice.test.mjs) · [Retest steps](TESTING.md#sales-and-purchase-returns)
- [x] **Invoice delivery.** Verify branding, totals, multi-page print and PDF, the download fallback, and the QR payload using a test UPI ID. [Invoice PDF](lib/pdf/generateInvoice.ts) · [Retest steps](TESTING.md#invoice-pdf-and-sharing)
- [x] **Manual purchase bills and stock receipt.** Post vendor bills, review saved bills, record initial payments, and edit unpaid bills. Stock, bill, payment, and retry records commit together. [Purchase bill tests](tests/auth/sales-invoice.test.mjs) · [Retest steps](TESTING.md#purchase-bills-and-stock-receipt)
- [x] **Purchase order conversion.** Convert an order into one bill with both links, the full quantities, and a single receipt, including after an interrupted save. [Purchase orders](app/(dashboard)/purchases/orders/page.tsx) · [Retest steps](TESTING.md#purchase-order-conversion)
- [x] **Partial purchase fulfillment.** Receive one order over multiple bills. Verify quantities and stock after each receipt, with duplicate bill number, retry, and stale submission protection. [Purchase orders](app/(dashboard)/purchases/orders/page.tsx) · [Retest steps](TESTING.md#purchase-order-conversion)
- [x] **Purchase receipt import.** Review or discard extracted receipt details before explicitly saving a draft. [Import](app/(dashboard)/purchases/import/page.tsx)
- [x] **Stock adjustments and transfers.** Checkpoint 08 verified available stock, location and total balances, concurrent writes, rollback, and retries with Firestore. [Stock movement tests](tests/firestore-rules/stock-movements.test.mjs)
- [ ] **Inventory setup.** Verify item creation, godown management, and low-stock indicators. [Inventory](app/(dashboard)/inventory/page.tsx)
- [x] **Contact and item imports.** Verify row previews, duplicates, validation, partial failures, retries, and CSV, Excel, and vCard contact round-trips. [Import checks](TESTING.md#contact-and-item-imports)
- [ ] **Physical contact picker.** Verify contact selection on a supported Android device. [Import dialog](components/parties/ContactImportModal.tsx)
- [ ] **Parties and ledgers.** Create a customer and supplier, verify their balances, and check contact export controls. [Parties](app/(dashboard)/parties/page.tsx) · [Export dialog](components/parties/ContactExportModal.tsx)
- [x] **Expense posting.** Verify ordinary expenses, inventory losses and reversals, category permissions, failed stock writes, and retry behavior. [Expense tests](tests/auth/expense-post.test.mjs) · [Retest steps](TESTING.md#expense-posting)
- [x] **Banking.** Create, edit, and remove manual bank and cash accounts. Verify opening and current balances, displayed totals, and role permissions. [Banking](app/(dashboard)/banking/page.tsx)
- [x] **Operating cash flow.** Verify that the dashboard, report, CSV, and Excel count each posted payment in its reporting period and show unavailable totals for restricted roles. [Cash-flow checks](TESTING.md#cash-flow-and-dashboard-totals)
- [x] **Financial statements and exports.** Compare P&L, balance sheet, cash flow, registers, aging, party ledger, and stock valuation with a fixed ledger. Verify applied filters, PDF/CSV/XLSX values, and saved snapshots. [Report checks](TESTING.md#financial-statement-and-export-parity)
- [x] **GSTR-1 draft review.** Prepare a full month of regular domestic taxable sales using the workspace GSTIN, confirmed buyer registration, place of supply, HSN/SAC and unit codes. Show excluded invoices and download a validated review draft. [Reports](app/(dashboard)/reports/page.tsx)
- [ ] **Business settings.** Save business details, invoice branding and UPI settings, then confirm the invoice reflects them. [Settings](app/(dashboard)/settings/page.tsx)
- [x] **Margin calculator.** Verified margin, markup, free-item schemes, decimal rounding, input errors, and pre-GST catalog prices against the sales invoice form. [Margin calculator](app/(dashboard)/tools/margin-calculator/page.tsx)
- [x] **Cloud AI and OCR.** Verified structured AI output, local chat fallback, text and scanned PDFs, unreadable files, provider failures and timeouts, and explicit purchase and inventory review before saving. [Tests](TESTING.md#cloud-ai-and-ocr-behavior) · [Vision route](app/api/vision/route.ts)
- [x] **Clinic bill and stock posting.** Verified service-only and mixed bills, initial payments, exact stock deductions, rollback, and retry. A second signed-in session confirmed the receipt and remaining stock. [Retest steps](TESTING.md#clinic-bill-and-stock-posting)
- [x] **Clinic collections and reversals.** Verified partial and full collections, refunds, cancellation, failed-write rollback, retries, receivables aging, and audit records. [Retest steps](TESTING.md#clinic-payments-refunds-and-cancellations)
- [x] **Clinic supplier stock and expenses.** Verified supplier invoices, stock receipts and adjustments, expenses, rollback, retries, and persisted audit records. [Retest steps](TESTING.md#clinic-supplier-stock-and-expenses)
- [x] **Clinic expiry indicators.** The pharmacy views distinguish expired batches from batches due within 60 days. The signed-in browser journey checked both statuses and the expiry filter. [Clinic inventory](app/(dashboard)/clinic/inventory/page.tsx)
- [x] **Clinic access and directories.** Chromium and the Firestore emulator verified directory persistence, read-only access, and denial for general-business and restricted staff accounts. [Retest steps](TESTING.md#clinic-access-and-directories)
- [x] **Clinic finance.** The signed-in journey verified collection and expense totals, doctor payout estimates, GST and report CSVs, and authenticated audit attribution with synthetic records. [Retest steps](TESTING.md#clinic-finance-and-release-checks)

## Fix before expanding the product

- [ ] **P0 · Enforce sales and purchases permissions on shared transactions.** The shared collection allows reads with either module's view permission, and create and update allow either module's edit permission through broad fallback clauses. Enforce the intended module boundary and test the actual shared collection with sales-only and purchases-only roles. [Firestore rules](firestore.rules)
- [x] **P0 · Protect report snapshots.** Private snapshot reads require reports access for the business. Owners can enable and revoke unlisted public links. Checkpoint 03 verified the policy in the Firestore emulator and in signed-in and anonymous browser sessions. [Firestore rules](firestore.rules) · [Snapshot store](store/useReportStore.ts)
- [x] **P0 · Authenticate server requests.** Team email and all five cloud AI endpoints verify Firebase identity and enforce workspace authorization. Invitation content uses trusted data, and delivery, inference, and uploads have request limits. Checkpoints 05 and 06 verified these controls locally. [Invitation route](app/api/team/invite/route.ts) · [AI authorization suite](tests/ai-routes/authorization.test.mjs)
- [ ] **P0 · Make related financial writes consistent.** Clinic writes frequently update client state before reporting Firestore errors to the console. Make the related writes atomic where possible, surface failures, and cover retries and concurrent submissions. [Clinic store](store/useClinicStore.ts)
- [ ] **P0 · GST Portal filing compatibility.** Verify the official upload schema, GSTIN registration status, HSN/SAC master, and remaining return tables before offering a filing export. [GSTR-1 review format](lib/reports/gstr1.ts)
- [x] **P0 · Keep party balances in sync with the ledger.** Parties, Dashboard, aging, statements, and exports derive amounts from opening balances and posted transactions. Credit checks use the same ledger. [Party ledger](lib/parties/ledger.ts) · [Ledger fixtures](tests/party-balances.test.mjs)
- [x] **P1 · Clarify demo flows and broken entry points.** Checkout, identity verification, and financing are labeled as demos. Banking opens the actual invoice payment screen. Support confirms a stored ticket with a stable reference. [Banking](app/(dashboard)/banking/page.tsx) · [Landing page](app/page.tsx) · [Support](app/(dashboard)/support/page.tsx)
- [x] **P1 · Verify core release checks locally.** Lint, the automated suites, the production build, and the signed-in owner and billing executive journey passed. [Team QA guide](TESTING.md#core-release-browser-checks)
- [x] **P1 · Configure and verify hosted release checks.** Both GitHub Actions jobs passed on `27c5c39`. The checkpoint 30 clinic finance journey uses the existing browser job and passed locally. [Core release workflow](.github/workflows/core-release.yml)

## Future implementation backlog

### P1 · Complete core bookkeeping

- [x] Add Firebase password recovery. Checkpoint 07 verified reset-link use and returning sign-in locally. [Auth integration suite](tests/auth/onboarding.test.mjs)
- [x] Add persistent support tickets and requester history.
- [x] Import bank statements, match movements, and export a reconciliation report. [Retest steps](TESTING.md#bank-statement-reconciliation)
- [ ] Add verified payment links and automatic settlement reconciliation when a payment provider is connected.
- [x] Add private PDF, JPEG, and PNG attachments to expenses. [Retest steps](TESTING.md#expense-receipt-attachments)
- [x] Schedule weekly or monthly invoices and expenses with time-zone support, cancellation, and protection against duplicate posting. [Retest steps](TESTING.md#recurring-invoices-and-expenses)
- [x] Request owner approval for purchase bills and expenses, and review decisions, posting activity, and denied attempts in the business audit history. [Retest steps](TESTING.md#approvals-and-business-audit-history)
- [x] Deliver scheduled in-app reminders for invoices due soon, due today or overdue, and low stock. Keep delivery and failure history. [Retest steps](TESTING.md#scheduled-reminders)
- [ ] Add external reminder channels and delivery tracking when enabled.
- [x] Generate private monthly accountant workbooks and restore signed workspace backups within the in-app limits. [Retest steps](TESTING.md#scheduled-exports-and-workspace-recovery)
- [ ] Validate financial reports using accountant-reviewed fixtures and add external scheduled report delivery when enabled.

### P2 · Expand integrations and clinic operations

- [x] Review GSTR-2B B2B matches, view the standard filing calendar, and prepare single-document e-invoice and road e-way bill requests with manual portal-result tracking. [Retest steps](TESTING.md#gst-integrations)
- [ ] Connect and verify live GST provider submission, additional GST document types, and portal-compatible return filing exports.
- [x] Use unique workspace barcodes, alternate-unit conversion, and separate variant and batch stock items. Round-trip the catalog through XLSX. [Retest steps](TESTING.md#inventory-extensions)
- [ ] Add individual serial-number tracking and extend clinic pharmacy lot tracking where needed.
- [ ] Add clinic payment reconciliation and finer permissions for reception, pharmacy, accounting, and doctors.
- [ ] Add offline PWA workflows with queued writes and sync conflict handling, and integrations for accounting and commerce systems.

### P3 · Replace fintech demos if they become product priorities

- [ ] Connect bank feeds and partner-backed identity verification, lending, invoice financing, or insurance through agreed provider integrations.
- [ ] Add partner status tracking and consent flows. Treat the current financial-health score, offers, and scheme displays as estimates or demo content until backed by the intended data and integrations.

Team roles, purchase-order conversion, partial sales payments, multi-godown stock, contact import, report exports, and global search already have implementation paths. Track their remaining QA here when using the earlier [feature ideas](features.md) or [README roadmap](README.md) for planning.
