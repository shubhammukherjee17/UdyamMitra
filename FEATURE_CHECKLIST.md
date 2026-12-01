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

- [ ] **Sign-in and setup.** Test email/password and Google sign-in, signup and business setup, logout, and switching between businesses. Switch while a data load is in progress and confirm the current workspace only shows its own data. [Auth provider](hooks/useAuth.tsx)
- [ ] **Team access.** Test an owner inviting an employee, invite acceptance, role changes, read-only screens, revocation and restoration, and automated SMTP or manual Gmail delivery. Check permissions across modules and verify that billing staff can complete the invoice and stock workflow with their assigned role. [Team management](app/(dashboard)/settings/team/page.tsx) · [Team QA guide](TESTING.md)
- [ ] **Dashboard, search, and alerts.** Check dashboard totals and recent activity, search results and navigation for invoices, parties, and items, and the in-app notification tray. Include empty and loading states. [Dashboard](app/(dashboard)/dashboard/page.tsx) · [Global search](components/ui/GlobalSearchModal.tsx) · [Notification store](store/useNotificationStore.ts)
- [ ] **Sales and collections.** Create a GST invoice, verify line totals and stock deduction, download a branded PDF, try the invoice share action, and record a partial payment followed by final settlement. Confirm the linked payment records and balance after reload. Use a configured test UPI ID for the invoice QR. [Sales](app/(dashboard)/sales/page.tsx) · [Payment entry](app/(dashboard)/sales/[id]/payment/new/page.tsx) · [Invoice PDF](lib/pdf/generateInvoice.ts)
- [ ] **Purchases and purchase orders.** Create a vendor bill and a purchase order, convert the order to a bill, and confirm linkage, stock receipt, and supplier dues. Check whether a retry can create a duplicate bill. Test the bill import preview before saving. [Purchase bill form](app/(dashboard)/purchases/new/page.tsx) · [Purchase orders](app/(dashboard)/purchases/orders/page.tsx) · [Import](app/(dashboard)/purchases/import/page.tsx)
- [ ] **Inventory.** Create and edit items, import a sample file, adjust stock, create godowns, transfer stock between them, and verify low-stock indicators. Confirm quantities per godown and overall after reload. [Inventory](app/(dashboard)/inventory/page.tsx) · [Import](app/(dashboard)/inventory/import/page.tsx) · [Stock transfer](components/inventory/StockTransferForm.tsx)
- [ ] **Parties and ledgers.** Create a customer and supplier, verify their balances, preview and deduplicate contact imports, and check vCard and spreadsheet exports. Verify contact picking on a supported device. [Parties](app/(dashboard)/parties/page.tsx) · [Import dialog](components/parties/ContactImportModal.tsx) · [Export dialog](components/parties/ContactExportModal.tsx)
- [ ] **Expenses and banking.** Record and remove an expense, check the inventory-loss path, and create, edit, and remove a manual bank or cash account. Reconcile the displayed totals with sample transaction data. [Expenses](app/(dashboard)/expenses/page.tsx) · [Banking](app/(dashboard)/banking/page.tsx)
- [ ] **Reports and exports.** Compare P&L, balance sheet, cash flow, GST, sales and purchase registers, aging, and stock views with a known ledger. Check date filters, PDF/CSV/XLSX exports and the available JSON export, saved snapshots, and the intended access policy for report links. [Reports](app/(dashboard)/reports/page.tsx) · [Saved reports](app/(dashboard)/reports/saved/page.tsx) · [Snapshot store](store/useReportStore.ts)
- [ ] **Business settings and calculator.** Save business details, invoice branding and UPI settings, then confirm the invoice reflects them. Verify the standalone margin calculator against known inputs. [Settings](app/(dashboard)/settings/page.tsx) · [Margin calculator](app/(dashboard)/tools/margin-calculator/page.tsx)
- [ ] **Cloud AI and OCR.** Verify chat fallback, transaction suggestions, financial insights, tax chat, and invoice parsing with synthetic documents. Cover PDFs, scans, unreadable files, invalid responses, provider failures, and the review step before saving extracted data. [AI routes](app/api/ai) · [Chat route](app/api/chat/route.ts) · [Tax route](app/api/tax-assistant/route.ts) · [Vision route](app/api/vision/route.ts)
- [ ] **Clinic billing and stock.** Test patient registration, doctor and service setup, billing and receipts, partial payment and outstanding aging, stock deduction and expiry indicators, supplier purchases, and stock adjustments. Confirm balances and quantities from a second session. [Clinic workspace](app/(dashboard)/clinic) · [Clinic store](store/useClinicStore.ts)
- [ ] **Clinic finance and access.** Verify expenses, cash flow, doctor payout summaries, GST CSV, reports, audit entries, and clinic settings against known records. Confirm that general-business accounts and staff without clinic access cannot view patient records. [Clinic reports](app/(dashboard)/clinic/reports/page.tsx) · [Clinic cash flow](app/(dashboard)/clinic/cashflow/page.tsx) · [Clinic GST](app/(dashboard)/clinic/gst/page.tsx) · [Firestore rules](firestore.rules)

## Fix before expanding the product

- [ ] **P0 · Enforce sales and purchases permissions on shared transactions.** The shared collection allows reads with either module's view permission, and create and update allow either module's edit permission through broad fallback clauses. Enforce the intended module boundary and test the actual shared collection with sales-only and purchases-only roles. [Firestore rules](firestore.rules)
- [x] **P0 · Protect report snapshots.** Private snapshot reads require reports access for the business. Owners can enable and revoke unlisted public links. Checkpoint 03 verified the policy in the Firestore emulator and in signed-in and anonymous browser sessions. [Firestore rules](firestore.rules) · [Snapshot store](store/useReportStore.ts)
- [ ] **P0 · Authenticate server requests.** Add Firebase identity and tenant authorization to team email and cloud AI endpoints. Derive invite details and URLs from trusted server data, and add request limits for email, inference, and uploads. The reviewed handlers lack server-side identity verification. [Invitation route](app/api/team/invite/route.ts) · [AI routes](app/api/ai) · [Vision route](app/api/vision/route.ts)
- [ ] **P0 · Make related financial writes consistent.** Sales payment recording updates the invoice and writes its payment record separately. Invoice stock adjustments can fail after the invoice saves. Clinic writes frequently update client state before reporting Firestore errors to the console. Make the related writes atomic where possible, surface failures, and cover retries and concurrent submissions. [Payment entry](app/(dashboard)/sales/[id]/payment/new/page.tsx) · [Transaction store](store/useTransactionStore.ts) · [Clinic store](store/useClinicStore.ts)
- [ ] **P0 · Correct financial and GST output.** Cash flow adds recorded sales payments and invoice paid totals, which counts a linked payment twice when both entries fall in the reporting period. The GSTR-1 JSON builder uses a fixed GSTIN, filing year, place of supply, and HSN. Correct the cash-flow calculation and label the GST export as a draft until it uses the business's actual data and passes schema validation. [Reports](app/(dashboard)/reports/page.tsx) · [Payment entry](app/(dashboard)/sales/[id]/payment/new/page.tsx)
- [ ] **P0 · Keep party balances in sync with the ledger.** The party store initializes the balance from the opening balance. The invoice and payment paths write transactions without updating that field, while party cards and aging reports read it. Derive balances from the ledger or maintain them with the related writes. Verify that a new invoice and its payments update the amounts shown across the app. [Party store](store/useMasterDataStore.ts) · [Transaction store](store/useTransactionStore.ts) · [Reports](app/(dashboard)/reports/page.tsx)
- [ ] **P1 · Clarify demo flows and broken entry points.** Banking eKYC uses a timer and loan submission generates a local reference. Banking generates a `/pay/` URL with no matching route in the checkout. The landing checkout and support ticket submission are simulations. The login password reset link is a placeholder. Label demos, correct the links and success states, and connect genuine workflows as they are delivered. [Banking](app/(dashboard)/banking/page.tsx) · [Landing page](app/page.tsx) · [Support](app/(dashboard)/support/page.tsx) · [Login](app/(auth)/login/page.tsx)
- [ ] **P1 · Make release checks repeatable.** Clear lint errors, run all local suites through a standard command, and run the Firestore emulator and production build in CI. Add browser coverage for the most important owner, employee, and clinic workflows. [Package scripts](package.json) · [Team QA guide](TESTING.md)

## Future implementation backlog

### P1 · Complete core bookkeeping

- [ ] Add account recovery and persistent support tickets.
- [ ] Add quotations with invoice conversion, credit notes and sales returns, debit notes and purchase returns, and partial purchase-order fulfillment.
- [ ] Add bank statement import, transaction matching, and a reconciliation report. Add verified payment links and automatic settlement reconciliation when a payment provider is connected.
- [ ] Add receipt attachments, recurring invoices and expenses, and approvals for bills and expenses. Extend the clinic audit trail pattern to general business activity.
- [ ] Add scheduled due-date and low-stock notifications. Keep a delivery history for email, SMS, or WhatsApp reminders.
- [ ] Validate financial reports using accountant-reviewed fixtures. Add accountant exports, scheduled report delivery, and full workspace backup and restore.

### P2 · Expand integrations and clinic operations

- [ ] Complete GST portal-compatible filing exports, add input tax credit reconciliation, and implement e-invoice and e-way bill workflows and a filing calendar. Verify current portal requirements when implementing.
- [ ] Add inventory barcodes, unit conversions, item variants, and batch or serial tracking for general inventory. Extend clinic pharmacy lot tracking where needed.
- [ ] Add clinic payment reconciliation and finer permissions for reception, pharmacy, accounting, and doctors.
- [ ] Add offline PWA workflows with queued writes and sync conflict handling, and integrations for accounting and commerce systems.

### P3 · Replace fintech demos if they become product priorities

- [ ] Connect bank feeds and partner-backed identity verification, lending, invoice financing, or insurance through agreed provider integrations.
- [ ] Add partner status tracking and consent flows. Treat the current financial-health score, offers, and scheme displays as estimates or demo content until backed by the intended data and integrations.

Team roles, purchase-order conversion, partial sales payments, multi-godown stock, contact import, report exports, and global search already have implementation paths. Track their remaining QA here when using the earlier [feature ideas](features.md) or [README roadmap](README.md) for planning.
