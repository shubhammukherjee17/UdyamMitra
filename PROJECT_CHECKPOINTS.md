# UdyamMitra Feature Inventory and Checkpoints

Baseline reviewed 30 November 2026. UdyamMitra gives Indian small businesses a workspace for invoicing, buying, stock, expenses, and financial reports. Its clinic workspace adds patient billing, collections, pharmacy stock, and clinic finance. The application uses Next.js, React, Zustand, Firebase Authentication, and Firestore, with optional cloud AI and SMTP services.

## Feature inventory

“Implemented” means the checkout contains an application path for the capability. Signed-in workflows and live integrations still need acceptance testing. The [feature audit](FEATURE_CHECKLIST.md) records the existing test, build, and lint results.

| Area | Implemented in the checkout | Needs implementation or verification |
| --- | --- | --- |
| Public site | Landing page, pricing UI, product and legal pages, and a generic slug page ([landing](app/page.tsx), [marketing pages](app/(marketing)), [slug](app/[slug]/page.tsx)) | Landing checkout is simulated. Review public links, placeholders, and documentation claims against available services. |
| Accounts | Email/password and Google sign-in, signup, onboarding, and logout ([auth pages](app/(auth)), [auth provider](hooks/useAuth.tsx)) | Password recovery, failed-onboarding recovery, and browser verification of both providers. |
| Business settings | Create and switch businesses, set industry and details, and save GSTIN, UPI address, logo, and signature ([settings](app/(dashboard)/settings/page.tsx), [auth provider](hooks/useAuth.tsx)) | Exercise rapid switching, role changes, and branding in generated invoices. Add explicit backup and restore. |
| Team | Membership, invite claim, permission presets, custom permissions, revocation and restoration, SMTP delivery and Gmail fallback ([team settings](app/(dashboard)/settings/team/page.tsx), [invite API](app/api/team/invite/route.ts), [permissions](types/team.ts)) | Verify invitation and session changes with two users. Add server authentication for mail dispatch and enforce module separation in shared records. |
| Navigation and dashboard | Permission-aware navigation, dashboard metrics, global search, notification tray, and browser notification helper ([dashboard](app/(dashboard)/dashboard/page.tsx), [layout](components/layout), [search](components/ui/GlobalSearchModal.tsx), [notifications](hooks/useSystemNotifications.ts)) | Test routing and data after revocation or workspace switches. Fix metric inconsistencies and implement persistent, scheduled alerts. |
| Sales documents | Invoice creation and detail, PDF generation, share and print paths, and configured UPI QR display ([sales](app/(dashboard)/sales), [invoice PDF](lib/pdf/generateInvoice.ts)) | Verify tax, discounts, rounding and branding. Add quotation conversion, recurring billing, credit notes and returns. Replace demo payment details with a truthful setup state. |
| Sales payments | Manual partial and full collections with linked payment entries ([payment form](app/(dashboard)/sales/[id]/payment/new/page.tsx), [transaction store](store/useTransactionStore.ts)) | Make save and retry atomic. Propagate balances correctly. Add provider-confirmed payment collection separately if selected. |
| Purchases | Manual bill entry and editing, receipt OCR/review flow, purchase orders and order-to-bill conversion ([purchases](app/(dashboard)/purchases), [transaction store](store/useTransactionStore.ts)) | Verify edit and conversion stock effects, duplicate prevention, and bill links. Add partial fulfillment, purchase returns and debit notes. |
| Inventory | Items and services, stock and low-stock views, spreadsheet/AI import, adjustments, godowns, and stock transfers ([inventory](app/(dashboard)/inventory), [inventory controls](components/inventory), [master data](store/useMasterDataStore.ts)) | Verify permissions, import previews, stock totals, failed transfers, and retry behavior. Barcodes, unit conversions, variants, and general batch/serial tracking remain enhancements. |
| Parties | Customer and supplier records, balance display, WhatsApp reminder handoff, vCard and spreadsheet import/export, and supported browser contact picking ([parties](app/(dashboard)/parties), [contact dialogs](components/parties), [WhatsApp utility](utils/whatsapp.ts)) | Calculate balances from ledger activity and verify import deduplication, round trips and device support. Automated delivery and delivery history remain future work. |
| Expenses | Expense creation and deletion, category persistence, and inventory-loss entry ([expense screen](app/(dashboard)/expenses/page.tsx), [expense store](store/useExpenseStore.ts)) | Verify stock and expense consistency and permissions for deletion. Add receipts, recurring expenses, and approval workflows. |
| Banking and fintech | Manual bank/cash accounts, financial-health display, and UI for eKYC, loans, invoice financing, payment links, schemes, and insurance ([banking](app/(dashboard)/banking), [bank store](store/useBankStore.ts)) | Manual accounts need ledger verification. Add statement matching and reconciliation. eKYC and loan actions are simulations, and generated payment URLs have no matching checkout route. Real providers and status tracking are future work. |
| Financial reports | P&L, balance sheet, cash flow, GST and registers, party and aging reports, operations and stock views, date filters, PDFs, CSVs, spreadsheets, and JSON downloads ([reports](app/(dashboard)/reports/page.tsx), [export helpers](utils/export.ts)) | Correct cash flow and ledger-derived figures, validate export parity, and replace hardcoded values in the GSTR-1 JSON. Add accountant-reviewed fixtures, scheduled delivery, and portal-specific workflows. |
| Report snapshots | Private saved reports, a private viewer, and owner-controlled publishing, revocation, and deletion ([saved reports](app/(dashboard)/reports/saved/page.tsx), [shared report](app/share/report/[id]/page.tsx), [snapshot store](store/useReportStore.ts)) | Report content and export parity remain part of the financial-output checkpoints. |
| Calculators and AI | Margin calculator, local business chat, cloud chat and tax assistant, transaction extraction, financial insights, and invoice/inventory parsing ([tools](app/(dashboard)/tools), [AI components](components/ai), [API routes](app/api), [AI helpers](lib/ai)) | Require authenticated business context for cloud requests. Verify suggested entries, provider failures, file limits, and malformed outputs. The calculator needs fixture-based verification. |
| Clinic records | Industry-specific workspace, patient directory, doctors, services, and clinic settings ([clinic layout](app/(dashboard)/clinic/layout.tsx), [clinic screens](app/(dashboard)/clinic), [clinic types](types/clinic.ts)) | Verify access at UI and database levels, and add narrower clinic roles if needed. |
| Clinic billing | Bills and receipts, payment collection, outstanding aging, reminders, cancellation, and refunds ([billing](app/(dashboard)/clinic/billing), [clinic forms](components/clinic), [clinic store](store/useClinicStore.ts)) | Verify persistence, validate reversals and refunds, and make bill/payment/balance changes consistent across retries and failures. |
| Clinic pharmacy and finance | Pharmacy stock and expiry indicators, supplier purchases, adjustments, expenses, cash flow, doctor payout summaries, GST/report exports, and audit history ([clinic screens](app/(dashboard)/clinic), [clinic store](store/useClinicStore.ts)) | Check that bill and supplier activity reconciles with stock and cash. Verify failure handling, audit attribution, and finance outputs. Add payment matching if needed. |
| Support and help | FAQ, support form, and help, community, API documentation, and integrations pages ([support](app/(dashboard)/support/page.tsx), [marketing pages](app/(marketing))) | Persist support tickets and show actual submission results. Connect help search and review advertised integrations and API examples. |
| Data, quality, and deployment | Firestore and Storage rules, Firebase config, web manifest, production build, local suites, and a Firestore team suite ([Firebase config](firebase.json), [Firestore rules](firestore.rules), [Storage rules](storage.rules), [manifest](app/manifest.ts), [scripts](package.json), [tests](tests)) | Add repeatable CI and signed-in browser coverage. Verify storage rules when attachment features use them. A manifest exists. Offline writes, sync, and recovery are future work. |

## How to complete a checkpoint

1. Pick the first open checkpoint whose prerequisite is complete. Record the expected behavior and use synthetic records in an isolated test workspace.
2. Implement that checkpoint. Exercise the normal entry point and add a targeted automated regression check when needed.
3. Run its acceptance checks. Include failure or denied cases where listed. For persisted changes, reload or open a second session to confirm the stored result. Run the relevant tests and type check, plus lint/build or emulator/browser checks when the change touches them.
4. Record the commit or diff, commands and results, and any manual evidence. Mark the checkpoint complete after the acceptance checks pass. Keep it open if a required check is blocked, then resolve that blocker before moving on.

The initial baseline is 42 passing local results, 27 passing Firestore emulator results, a passing type check and production build, and 59 lint errors with 223 warnings. The earlier HTTP smoke check covered responses before sign-in. [Baseline and test limits](FEATURE_CHECKLIST.md)

## A. Test setup and access controls

- [x] **01. Repeatable local tests**
  Provide a single documented workflow for all existing suites and pin an emulator/toolchain combination. Seed isolated owner, staff, second-business, and clinic fixtures for later tests.
  - **Acceptance test.** Run local suites and Firestore rules tests from a clean checkout with the documented commands. Confirm the test project and data are isolated. Record the existing lint baseline.
  - **Verified 30 November 2026.** In a fresh copy without `.env.local`, `npm ci` and `npm run test:all` passed using Node.js 24.22.3, Java 17, and Firebase CLI 14.27.0. The local suites reported 42 passes and the Firestore emulator reported 28, including cross-business and clinic access checks using synthetic records. The rules runner also rejected a non-loopback host.
  - TypeScript and lint for the changed test files passed. Project-wide lint reported 59 errors and 222 warnings. The clean dependency install also reported 40 audit findings, including three rated critical. [Test workflow](TESTING.md) · [Synthetic fixtures](tests/fixtures/firestore.mjs)
- [x] **02. Transaction access**
  Align permission rules and application queries for sales, purchases, payment types, and orders in the collection the application uses.
  - **Acceptance test.** Emulator cases cover owner, sales-only, purchases-only, view-only, denied and revoked users across two businesses. Signed-in lists show the expected records.
  - **Verified 30 November 2026.** `npm run test:all` reported 42 local and 33 Firestore emulator passes. The rules tests covered scoped lists, individual reads, all six transaction types, and access to older records for the owner. TypeScript and the production build passed.
  - Signed-in Edge checks against local Auth and Firestore emulators passed for the owner, sales and purchase editors, and sales and purchase viewers. The checks confirmed the correct lists, restricted edit routes, and removal of the sales list after live revocation. The browser run also verified the owner-scoped business lookup used at sign-in. [Transaction cases](tests/firestore-rules/team-access.test.mjs) · [Retest steps](TESTING.md)
  - Project-wide lint reported 59 errors and 219 warnings. The build retained its existing chart-dimensions warning during prerendering.
- [x] **03. Private reports and explicit sharing**
  Separate private saved snapshots from records explicitly shared by link. Handle existing snapshots under a documented policy.
  - **Acceptance test.** Verify authorized listing, denied public collection access, intended share-link access, and link behavior after revocation or deletion.
  - **Verified 30 November 2026.** `npm run test:all` reported 42 local and 36 Firestore emulator passes. TypeScript and the production build passed. Project-wide lint reported 58 errors and 218 warnings, and the build retained the chart-dimensions warning.
  - Edge checks with local Auth and Firestore confirmed private saving and viewing, cross-business denial, owner-only publishing, copying and opening a link anonymously, and revocation and deletion on reopening a link. Republishing issued a fresh URL. Existing snapshots remained privately accessible through Saved Reports, and legacy public URLs became unavailable under the new rules. [Rules tests](tests/firestore-rules/report-sharing.test.mjs) · [Retest steps](TESTING.md)
- [x] **04. Workspace switch and session isolation**
  Clear prior workspace data and discard stale responses when switching, signing out, or losing a role.
  - **Acceptance test.** Delay business A's requests, switch to B, then complete the delayed requests. Verify dashboards, searches, and lists stay scoped. Check revocation in a second session.
  - **Verified 1 December 2026.** Edge with local Auth and Firestore emulators held six workspace A responses until after switching to B. After release, B's sales, dashboard, search, saved reports, and clinic directory stayed scoped. Signing out and signing into a different account in the same tab showed only the new account's records. Revoking a staff member in a separate session cleared their open sales view and search results and denied the clinic route.
  - `npm run test:all` reported 43 local and 36 Firestore emulator passes. TypeScript and the production build passed. Project-wide lint reported 57 errors and 214 warnings, and the existing prerendered chart-dimensions warning remains. This checkpoint did not change Firestore rules. [Delayed-response regression](tests/workspace-revision.test.mjs) · [Retest and deployment steps](TESTING.md)
- [ ] **05. Secure invitation delivery and claim**
  Verify caller identity and owner authority, use trusted invite data and origin, and review eligibility and expiry in the claim flow.
  - **Acceptance test.** Test valid invite, expired or revoked invite, wrong account, denied caller, duplicate delivery and SMTP failure. Exercise the owner and employee UI using test delivery.
- [ ] **06. Authorize cloud AI requests**
  Reuse server-side business access checks for chat, tax, extracts, insights and vision. Enforce request size and rate limits appropriate to each route.
  - **Acceptance test.** Verify approved calls and denials for anonymous users, unrelated businesses, insufficient permissions, and oversized or excessive requests using test providers.
- [ ] **07. Account recovery and onboarding**
  Add password reset and make interrupted account/business setup recoverable.
  - **Acceptance test.** Verify email and Google signup, returning login, recovery in the test mail flow, retry after a failed save, and logout.

## B. Core bookkeeping

- [ ] **08. Inventory adjustments and transfers**
  Make an adjustment or godown transfer update stock and its movement records consistently.
  - **Acceptance test.** Verify available stock, source/destination totals, concurrent changes, failed writes, retries, and state after reload.
- [ ] **09. Invoice creation and stock**
  Complete sales invoice validation and coordinate stock deduction with saving.
  - **Acceptance test.** Test a taxed invoice with discounts and rounding, product versus service lines, insufficient stock, billing staff permissions, a failed save, and a retry.
- [ ] **10. Record invoice payments**
  Save the invoice payment update and its linked payment entry together.
  - **Acceptance test.** Test initial, partial, and final settlement, overpayment rejection, a failed write, repeated submission, and concurrent payments. Check remaining dues after reload.
- [ ] **11. Party balances**
  Derive or maintain balances from opening balances, invoices, bills, and payments, including existing records.
  - **Acceptance test.** Use known customer and supplier fixtures. Check the same expected balance in party cards, aging, dashboard, and exported data after create, payment, and reload.
- [ ] **12. Purchase bill and stock receipt**
  Make manual purchase save and supported edits apply the correct stock and ledger effects.
  - **Acceptance test.** Test mixed items, an edited quantity, initial payment, rejected writes and retry. Review the saved bill and stock from a second session.
- [ ] **13. Purchase order conversion**
  Make order conversion reconcile its bill link and state without duplicate bills or receipts.
  - **Acceptance test.** Convert an order, check linkage and quantities after reload, retry after a simulated interruption, and verify no duplicate bill.
- [ ] **14. Expense posting**
  Align ordinary and inventory-loss expenses with stock effects, category permissions, and deletion behavior.
  - **Acceptance test.** Verify an ordinary expense, an inventory-loss expense, a denied removal, and a failed inventory update across expense and stock views.
- [ ] **15. Contact and item imports**
  Tighten preview, duplicate/invalid-row handling, partial failures, and retry behavior.
  - **Acceptance test.** Round-trip contact files, test supported contact picking, and import an inventory sample containing both valid and invalid rows. Confirm accepted records and clear errors.
- [ ] **16. Invoice PDF and sharing**
  Verify branded invoice outputs and handle missing UPI settings explicitly.
  - **Acceptance test.** Compare screen, PDF and print totals and branding. Check share fallback and configured QR payload with a test address.

## C. Financial output and release workflows

- [ ] **17. Cash flow and dashboard totals**
  Count linked payments once and recognize receipts in the appropriate period. Align dashboard and report figures where they describe the same measure.
  - **Acceptance test.** An invoice with initial and later payments contributes the expected amount once when payments land within or across reporting periods.
- [ ] **18. Financial statement and export parity**
  Validate statements, registers, aging, and stock reports against a fixed ledger. Fix discrepancies in filters and exported figures.
  - **Acceptance test.** Compare P&L, balance sheet, cash flow and selected reports against expected totals. Compare screen, PDF, CSV, and spreadsheet data for the same filters.
- [ ] **19. GST export data**
  Replace fixed identifiers, filing year, place of supply and HSN with validated data. Label incomplete output as draft until the supported filing format is verified.
  - **Acceptance test.** Test different business profiles and periods, intra-state/inter-state fixtures, missing required fields, and the supported schema.
- [ ] **20. Cloud AI and OCR behavior**
  Validate responses, preserve user review before saving extracted records, and handle provider or file failures.
  - **Acceptance test.** Test purchase and inventory previews with supported and unreadable inputs. Cover malformed responses, timeouts, local chat fallback, and a test-provider smoke check.
- [ ] **21. Support and public links**
  Persist support submissions, connect real links, and label simulated checkout and banking flows.
  - **Acceptance test.** Verify a support ticket can be retrieved, failures show an error, and public links and demo messages match available functionality.
- [ ] **22. Manual bank and cash accounts**
  Verify and fix account creation, editing, deletion, and displayed manual balances.
  - **Acceptance test.** Create and edit a bank and a cash account, check reload and displayed totals, and verify denied users cannot modify them.
- [ ] **23. Workspace navigation and search**
  Verify permission-aware desktop/mobile routes, global search and the in-app notification tray.
  - **Acceptance test.** Check permitted and restricted routes, invoice/item/party search, no-results behavior, and tray actions on desktop and mobile.
- [ ] **24. Margin calculator**
  Verify the standalone calculator and correct invalid-input handling and rounding if needed.
  - **Acceptance test.** Compare margin and markup modes against known inputs, including zero cost, decimal values, and invalid values.
- [ ] **25. Core release checks**
  Clear lint errors, add CI for the documented commands, and add browser checks for the signed-in owner and staff journeys.
  - **Acceptance test.** CI passes. A test business completes onboarding, team access, invoice to payment, purchase to stock, and export using the app's normal screens.

## D. Clinic workspace

- [ ] **26. Clinic access and directories**
  Verify and repair industry gating, clinical access and the patient, doctor, service and settings workflows.
  - **Acceptance test.** Authorized staff can save and reload synthetic records. General-business users and staff without clinic access are denied.
- [ ] **27. Clinic bill and stock posting**
  Save the bill and pharmacy stock changes consistently and surface persistence failures.
  - **Acceptance test.** Test a service-only bill, a mixed pharmacy bill, a failed stock write, and a retry. Confirm the receipt and exact stock from a second session.
- [ ] **28. Clinic payment, refund and cancellation**
  Reconcile collection and reversal records with the bill and patient balance.
  - **Acceptance test.** Test partial/full payment, refund, cancellation, invalid and repeated actions, failed writes, aging and audit record consistency.
- [ ] **29. Clinic supplier stock and expenses**
  Coordinate supplier purchases, stock receipts, adjustments and expense recording.
  - **Acceptance test.** Verify a purchase, adjustment and expense against the expected stock, vendor totals and saved records. Confirm failed writes surface clearly.
- [ ] **30. Clinic finance and release checks**
  Verify clinical cash flow, doctor payout summaries, GST and reports, and audit attribution. Add a signed-in clinic journey to CI.
  - **Acceptance test.** Compare exports and summaries with a known clinic day. Run the full journey from patient registration and billing through payment and reporting.

## E. Future implementation

These checkpoints extend the core and clinic release. Confirm the product scope for each item before starting it, particularly those involving external service providers. Split any item into smaller checkpoints if it needs more than one independently testable change.

- [ ] **31. Sales quotations**
  Add a quotation and convert an accepted quotation into an invoice.
  - **Acceptance test.** Verify state, linkage, and stock effects only at the appropriate step.
- [ ] **32. Sales and purchase returns**
  Add linked credit and debit notes with explicit stock and tax treatment.
  - **Acceptance test.** Verify a partial and full return in each direction against the original transaction and reports.
- [ ] **33. Partial purchase fulfillment**
  Track quantities received and outstanding across multiple purchase bills.
  - **Acceptance test.** Convert one order into two receipts and verify cumulative quantity, remaining quantity, and duplicate protection.
- [ ] **34. Bank statement reconciliation**
  Import statements and support transaction matching and reconciliation.
  - **Acceptance test.** Test duplicate import, exact and manual matches, unmatched items, and reconciled balances.
- [ ] **35. Receipt attachments**
  Add tenant-scoped storage for expense receipts with file and access validation.
  - **Acceptance test.** Verify upload, access after reload, denied cross-business access, and failed upload behavior.
- [ ] **36. Recurring invoices and expenses**
  Add schedules and generate records for the relevant periods.
  - **Acceptance test.** Run a scheduled period twice and verify one generated record. Test cancellation and time zone behavior.
- [ ] **37. Approvals and business audit history**
  Add role-based business approvals and a persistent audit trail.
  - **Acceptance test.** Test requester and approver roles and verify actor, action and timestamp for accepted, rejected and denied operations.
- [ ] **38. Scheduled reminders**
  Add scheduled due, overdue and low-stock alerts with delivery history.
  - **Acceptance test.** Verify due-date scheduling, deduplication, permission and preference handling, and failed delivery.
- [ ] **39. Scheduled exports and workspace recovery**
  Add scheduled accountant exports and a documented backup/restore workflow.
  - **Acceptance test.** Validate an export schedule and restore a test workspace with balances, records and relationships intact.
- [ ] **40. GST integrations**
  Add input tax credit reconciliation, e-invoice and e-way bill workflows, and filing calendar as separately testable provider changes.
  - **Acceptance test.** Validate each supported workflow against current official schemas or sandbox responses. Verify rejection and retry behavior.
- [ ] **41. Inventory extensions**
  Add selected barcode, unit, variant, and batch/serial capabilities.
  - **Acceptance test.** Test round-trip import, stock movement, and invoice effects for each selected capability.
- [ ] **42. Clinic reconciliation and finer roles**
  Add clinic payment matching and narrower roles for clinic operations.
  - **Acceptance test.** Match test payments and verify role-specific access for reception, pharmacy, doctors and finance.
- [ ] **43. Offline and external integrations**
  Implement offline write/sync and any selected accounting or commerce integrations as separate changes.
  - **Acceptance test.** Verify reconnect and conflict recovery, and round-trip test data with each selected integration.
- [ ] **44. Provider-backed payments and fintech**
  Implement verified invoice payments and selected bank feeds, identity, lending, invoice financing or insurance after provider selection.
  - **Acceptance test.** Exercise each approved provider in its sandbox with test data. Verify consent, signed payment events, deduplication, and settlement where applicable.

**Next checkpoint.** Checkpoint 05 covers secure invitation delivery and claim. Checkpoint 30 closes the initial release. Checkpoints 31–44 cover subsequent releases as selected.
