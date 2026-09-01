# UdyamMitra — Feature Gap Analysis
### What's missing, module by module

---

## How to read this

Based on the current nav (Home, Sales, Purchases, Orders, Expenses, Parties, Items, Reports, AI Insights, Margin Calculator, Tax Assistant), UdyamMitra covers the core recording/billing loop but is missing most of the depth an MSME owner needs around **reporting, compliance exports, multi-user access, and reminders** — the features that turn a bookkeeping app into something an accountant or a bank will actually trust. Each module below lists what exists (inferred from the nav) and what's likely missing.

---

## 0. Fintech-specific capabilities — currently entirely absent

The nav (Home, Sales, Purchases, Orders, Expenses, Parties, Items, Reports, AI Insights, Margin Calculator, Tax Assistant) is a **bookkeeping/billing app**. None of it is actually *fintech* yet — there's no lending, credit, payments infrastructure, or compliance layer, which is what would separate UdyamMitra from a plain accounting tool and justify the "fintech" positioning.

- [ ] **Credit/lending access** — working-capital loan application flow, loan eligibility check based on the sales/expense data already in the app, loan offer comparison, EMI schedule and repayment tracking
- [ ] **Invoice discounting / bill financing** — let an MSME borrow against unpaid receivables shown in Sales, instead of waiting out the payment cycle
- [ ] **Credit score / financial health score** — a single computed score (built from cash flow, GST filing regularity, payment discipline) shown on Home, since this is exactly the kind of signal AI Insights should be producing but isn't yet
- [ ] **Digital KYC/eKYC flow** — Aadhaar/PAN-based onboarding verification, required before any lending or payment feature can exist
- [ ] **Payment collection infrastructure** — UPI/payment-link generation so a customer can pay an invoice directly from it, with automatic reconciliation back into Sales
- [ ] **Digital wallet / current account view** — a real-time balance view if UdyamMitra holds or routes funds, distinct from the manually-entered Expenses ledger
- [ ] **Insurance products** — business/inventory/health insurance offers relevant to MSMEs, a common cross-sell in this space
- [ ] **Fraud & anomaly monitoring** — flagging duplicate invoices, unusual transaction patterns, or KYC mismatches (security layer, not just AI "insights")
- [ ] **Data security & compliance disclosures** — visible RBI/NBFC-partner compliance info, data encryption/privacy statements, and consent management wherever financial data is shared with a lending partner — MSME owners and their banks will look for this before trusting the product with real numbers
- [ ] **Government scheme matching** — surfacing MSME-specific government subsidy/scheme eligibility (a natural fit given the "Udyam" branding, and currently not represented anywhere in the nav)

---

## 1. Reports & Exports — highest priority gap

The nav has a single "Reports" entry with no visible sub-structure. For an MSME/GST product this is the single biggest gap — accountants, banks, and the GST portal all expect specific report types in specific formats.

### 1.1 Missing report types
- [ ] **Profit & Loss statement** (monthly/quarterly/yearly, comparative period-over-period)
- [ ] **Balance Sheet**
- [ ] **Cash Flow statement**
- [ ] **GSTR-1 / GSTR-3B ready summaries** (outward/inward supply summaries formatted for direct GST portal filing)
- [ ] **Sales register** and **Purchase register** (itemized, GST-rate-wise breakup)
- [ ] **Party-wise ledger** (statement of account per customer/supplier, with running balance)
- [ ] **Item-wise stock report** (opening/closing stock, stock valuation, low-stock/reorder report)
- [ ] **Receivables aging report** (0–30 / 30–60 / 60–90 / 90+ days overdue, per party)
- [ ] **Payables aging report** (same, for money you owe)
- [ ] **Day Book** (chronological all-transactions view for a given date/range)
- [ ] **Expense category breakdown report** (with trend over time)
- [ ] **Tax summary report** (GST collected vs. GST paid, input tax credit summary)
- [ ] **Bank/cash reconciliation report**
- [ ] **Sales/purchase return reports**
- [ ] **Discount & margin reports** (tied into the Margin Calculator module — currently isolated as a standalone tool rather than a running report)

### 1.2 Missing export capabilities
- [ ] **Export to Excel/XLSX** for every report and every list view (transactions, parties, items)
- [ ] **Export to PDF** with a proper letterhead/branding template (for sharing with a bank, CA, or investor)
- [ ] **Export to CSV** for raw data portability (accountant handoff, backup, migration)
- [ ] **Scheduled/automated report delivery** — e.g. auto-email a P&L or GST summary to the owner or their CA on the 1st of every month
- [ ] **Bulk export** ("export all reports for FY 2025–26" as a single zipped package)
- [ ] **Direct GST-portal-compatible file export** (JSON format GSTN accepts for GSTR filing, not just a human-readable PDF)
- [ ] **Custom date-range picker** on every report (currently unclear if reports support anything beyond a default period)
- [ ] **Print-optimized layout** distinct from the on-screen responsive view (see design.md §10.6)
- [ ] **Report comparison/filter builder** (compare this month vs. last month, filter by party/item/category before exporting)

---

## 2. Sales

- [ ] Recurring/subscription invoices (for retainer-style MSME clients)
- [ ] Quotation → invoice conversion flow
- [ ] Partial payment / installment tracking against a single invoice
- [ ] Credit note / sales return handling
- [ ] E-invoicing (IRN/QR code generation for GST e-invoice mandate, required for MSMEs above the applicable turnover threshold)
- [ ] Multi-currency support (for MSMEs with export clients)
- [ ] WhatsApp/SMS invoice sharing directly from the invoice screen
- [ ] Payment reminders auto-triggered on due date

## 3. Purchases

- [ ] Purchase order → bill conversion flow
- [ ] Vendor bill approval workflow (useful once multi-user is added — see §9)
- [ ] Purchase return / debit note handling
- [ ] Recurring purchase entries (rent, subscriptions, utilities)
- [ ] Landed cost tracking (freight/duty added to item cost on import purchases)

## 4. Orders

- [ ] Order status pipeline (Pending → Confirmed → Packed → Shipped → Delivered) with visible stage tracking
- [ ] Partial order fulfillment (ship/bill part of an order)
- [ ] Order-to-invoice linking visible in both directions
- [ ] Delivery challan generation

## 5. Expenses

- [ ] Expense categories with custom tagging (beyond a flat list)
- [ ] Recurring expense scheduling
- [ ] Receipt/bill photo capture and attachment per expense entry
- [ ] Expense approval workflow (for businesses with staff submitting expenses)
- [ ] Mileage/travel expense tracking

## 6. Parties (Customers & Suppliers)

- [ ] Credit limit setting per party, with alerts when exceeded
- [ ] Party-wise outstanding balance visible directly on the party card (not just inside a report)
- [ ] Bulk import of parties (CSV/Excel upload)
- [ ] Party grouping/tagging (e.g. "wholesale," "retail," "high-priority")
- [ ] Communication history log per party (calls, WhatsApp, payment reminders sent)

## 7. Items

- [ ] Barcode scanning / generation
- [ ] Multi-unit conversion (e.g. sell in boxes, track stock in pieces)
- [ ] Batch/serial number tracking (relevant for MSMEs in pharma, electronics, FMCG)
- [ ] Item variants (size/color) under one parent SKU
- [ ] Bulk price update / bulk import via Excel
- [ ] Low-stock alerts and auto-reorder suggestions
- [ ] Item image attachment

## 8. AI Insights

- [ ] Cash-flow forecast (projected inflow/outflow for next 30/60/90 days)
- [ ] Anomaly detection (unusual expense spike, duplicate invoice, missed payment pattern)
- [ ] Natural-language query ("how much did I spend on X last quarter?") rather than only pre-built insight cards
- [ ] Explainability — a visible "why is Claude/AI suggesting this" note per insight, given this touches financial decisions
- [ ] Insight history/log (so a suggestion from last month can be revisited, not just the latest one)

## 9. Tax Assistant

- [ ] Multi-state GST registration support (for MSMEs operating across states)
- [ ] GST rate lookup/HSN code assistant for new items
- [ ] Filing due-date calendar with reminders (GSTR-1, GSTR-3B, TDS, advance tax)
- [ ] Reconciliation between books and GSTR-2A/2B (input tax credit mismatch detection)
- [ ] TDS tracking module (separate from GST — many MSMEs need both)

## 10. Margin Calculator

- [ ] Save/apply calculated margins directly to an item's selling price (currently reads as a standalone calculator, not connected to Items)
- [ ] Bulk margin recalculation across a product category when cost prices change
- [ ] Margin trend over time as a report (ties back to §1.1)

## 11. Dashboard / Home

- [ ] Configurable widgets (owner chooses which metrics show first)
- [ ] Today/This week/This month toggle on the summary cards
- [ ] Quick-glance "what needs attention today" (overdue invoices, low stock, pending approvals) as a single prioritized list

## 12. Notifications & Reminders

- [ ] Payment due/overdue reminders (push + WhatsApp/SMS/email)
- [ ] GST filing deadline reminders
- [ ] Low-stock alerts
- [ ] Multi-user activity notifications ("Priya added an expense of ₹5,000")

## 13. Multi-user, Roles & Permissions

- [ ] Add staff/team members with role-based access (owner, accountant, sales staff, read-only viewer)
- [ ] Action audit log (who created/edited/deleted what, and when — essential once more than one person touches the books)
- [ ] Approval workflows gated by role (e.g. only owner can approve expenses above a threshold)

## 14. Integrations

- [ ] Bank account/statement sync or import (for reconciliation)
- [ ] Payment gateway integration (UPI/Razorpay/etc.) so invoices can be paid directly from the link sent to a customer
- [ ] Accounting software export compatibility (Tally, Zoho Books) for MSMEs who eventually graduate to a bigger system
- [ ] E-commerce/marketplace sync (if the MSME also sells on Amazon/Flipkart/Meesho)

## 15. Settings & Account

- [ ] Business profile completeness (logo, letterhead, signature upload for invoices/reports)
- [ ] Backup & data export (full account data, not just individual reports)
- [ ] Invoice numbering customization (prefix, series reset per financial year)
- [ ] Multiple business/branch support under one login

## 16. Search

- [ ] Global search across parties, items, invoices, and transactions from anywhere in the app (not visible in the current nav)

## 17. Onboarding & Help

- [ ] Guided setup checklist for new users (add first item, first party, first invoice)
- [ ] In-app contextual help beyond a static "Support" link (tooltips, sample data mode)

---

## Suggested priority order

1. **Reports & Exports (§1)** — directly requested, and the biggest trust/credibility gap for a fintech product used with banks and CAs.
2. **Fintech-specific capabilities (§0)** — without at least one of these (payments, credit score, or lending access), the product is bookkeeping software with a fintech name, not a fintech product.
3. **Notifications & Reminders (§12)** and **Tax Assistant deadline tracking (§9)** — MSME owners' most common pain point is missing a due date.
4. **Multi-user & Roles (§13)** — unlocks safe delegation to staff/accountants, a natural growth trigger.
5. **Integrations (§14)** — payment gateway + bank sync compounds the value of everything else already built, and is also a prerequisite for §0's payment collection feature.

---

## Note on research method

I wasn't able to crawl udyammitra.vercel.app directly — the site's robots.txt blocks automated fetching, so this list is built from the nav structure visible in your screenshots plus standard MSME accounting/fintech SaaS feature sets (Vyapar, Khatabook, Zoho Books, and Indian digital-lending platforms). If there are features already built that just aren't visible in the sidebar (e.g. inside Settings or a detail screen), let me know and I'll trim those out.
