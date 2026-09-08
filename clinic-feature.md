# Clinic Feature Specification --- UdyamMitra

## Overview

UdyamMitra can be extended to support clinics and small healthcare
practices as a specialized business-management workspace.

The clinic module should use the existing UdyamMitra financial
foundation---billing, invoicing, expense tracking, GST preparation,
analytics, reconciliation, and inventory management---and adapt it to
the day-to-day workflow of a clinic.

The goal is **not** to turn UdyamMitra into a full hospital information
system. The clinic experience should focus on the operational and
financial side of running a clinic:

-   Patient billing and receipts
-   Doctor/service billing
-   Pharmacy and medical-item sales
-   Clinic expenses
-   Inventory and stock
-   GST and financial reporting
-   Cash-flow tracking
-   Payment tracking
-   Staff/vendor-related expenses
-   Business analytics and reconciliation

> **Important:** Clinical diagnosis, treatment decisions, prescriptions,
> medical records, and other regulated clinical workflows should remain
> outside the scope unless a dedicated healthcare module is introduced
> with appropriate privacy, security, and compliance controls.

------------------------------------------------------------------------

# 1. Clinic Dashboard

The clinic dashboard should provide a financial and operational snapshot
of the clinic.

### Key metrics

-   Today's total collections
-   Today's number of bills
-   Pending payments
-   Outstanding patient balances
-   Today's expenses
-   Monthly revenue
-   Monthly expenses
-   Net cash flow
-   Pharmacy/medical-item sales
-   Low-stock items
-   Unpaid vendor bills
-   GST summary

### Dashboard sections

#### Today's Summary

``` text
Today's Revenue       ₹24,500
Bills Generated             18
Pending Payments       ₹6,800
Today's Expenses       ₹4,200
Net Collection        ₹20,300
```

#### Cash Flow

Show:

-   Cash received
-   UPI received
-   Card received
-   Bank transfer
-   Credit/outstanding
-   Refunds

#### Revenue Breakdown

Allow filtering by:

-   Consultation
-   Procedures
-   Diagnostics
-   Pharmacy
-   Medical products
-   Other services

#### Recent Transactions

Display:

-   Bill number
-   Patient/customer
-   Service
-   Amount
-   Payment method
-   Payment status
-   Date/time

------------------------------------------------------------------------

# 2. Patient Billing

Patient billing is the primary clinic-specific feature.

## Create Bill

A bill should support:

-   Auto-generated invoice/bill number
-   Patient name
-   Patient/contact information
-   Date and time
-   Doctor/provider
-   Services
-   Items/products
-   Quantity
-   Unit price
-   Discount
-   Tax/GST
-   Total amount
-   Amount paid
-   Balance due
-   Payment method
-   Notes

### Example

``` text
BILL #CLN-2026-00128

Patient: Rahul Sharma
Doctor: Dr. Ananya Singh

Consultation                 ₹500
Blood Test                   ₹800
Medicines                  ₹1,250
--------------------------------
Subtotal                   ₹2,550
Discount                    ₹100
GST                          ₹245
--------------------------------
Total                      ₹2,695

Paid                        ₹2,000
Balance                       ₹695
```

## Payment methods

Support:

-   Cash
-   UPI
-   Credit card
-   Debit card
-   Bank transfer
-   Other

## Payment status

-   Paid
-   Partially Paid
-   Pending
-   Refunded
-   Cancelled

------------------------------------------------------------------------

# 3. Invoice & Receipt Management

The clinic should be able to:

-   Generate invoices
-   Generate payment receipts
-   Print bills
-   Download bills as PDF
-   Share bills digitally
-   Email bills
-   Reprint previous bills
-   Duplicate/reuse bill templates
-   Cancel invoices
-   Issue refunds/credit notes where supported

Each invoice should have a clear audit trail.

### Invoice history

Filters:

-   Date range
-   Patient
-   Doctor
-   Payment status
-   Payment method
-   Amount range
-   Invoice number

------------------------------------------------------------------------

# 4. Doctor & Service Management

The clinic should maintain a list of doctors/providers and the services
they provide.

## Doctor profile

Fields:

-   Name
-   Specialization
-   Registration/license identifier where applicable
-   Consultation fee
-   Active/inactive status

## Services

Examples:

-   General Consultation
-   Follow-up Consultation
-   Specialist Consultation
-   Health Check-up
-   Blood Test
-   Diagnostic Test
-   Procedure
-   Dressing
-   Injection
-   Other clinic services

Each service can have:

-   Service name
-   Category
-   Default price
-   Applicable tax
-   Doctor/provider association
-   Active/inactive status

This allows bills to be generated quickly without manually entering
prices each time.

------------------------------------------------------------------------

# 5. Patient/Customer Directory

For billing purposes, maintain a lightweight patient/customer directory.

### Information

-   Patient/customer ID
-   Name
-   Phone number
-   Email
-   Address
-   GSTIN, if applicable for business customers
-   Billing history
-   Outstanding balance
-   Total lifetime spending
-   Last transaction date

### Important scope boundary

The billing directory should **not automatically become a medical-record
system**.

Do not store detailed diagnoses, clinical notes, prescriptions, lab
reports, or sensitive medical information unless the product explicitly
adds the required healthcare-data architecture and compliance controls.

------------------------------------------------------------------------

# 6. Pharmacy & Medical Inventory

UdyamMitra already positions inventory management as part of its
business toolkit. For clinics, inventory should support medicines,
consumables, and other saleable medical products.

## Inventory item

Fields:

-   Item name
-   SKU/item code
-   Category
-   Batch number
-   Expiry date
-   Purchase price
-   Selling price
-   Quantity
-   Reorder level
-   Supplier
-   GST/tax rate

### Inventory actions

-   Add stock
-   Reduce stock
-   Adjust stock
-   Transfer stock
-   Record damaged/expired stock
-   Record purchase
-   Record sale
-   View stock history

## Low-stock alerts

Notify the clinic when:

``` text
Paracetamol 500mg
Current Stock: 18
Reorder Level: 25
Status: Low Stock
```

## Expiry alerts

Provide warnings for products approaching expiry.

> Inventory controls should respect applicable laws and clinic/pharmacy
> requirements. The system should not assume that every medicine can be
> sold or managed under the same rules.

------------------------------------------------------------------------

# 7. Purchase & Vendor Management

Clinics have recurring expenses and suppliers.

Support:

-   Supplier directory
-   Purchase invoices
-   Vendor bills
-   Medical supply purchases
-   Equipment purchases
-   Office expenses
-   Utility expenses
-   Rent
-   Software subscriptions
-   Staff-related expenses
-   Pending vendor payments

### Vendor bill

``` text
Vendor: ABC Medical Suppliers
Invoice: AMS-45821

Medical Supplies       ₹18,500
GST                     ₹3,330
------------------------------
Total                   ₹21,830

Paid                    ₹10,000
Outstanding             ₹11,830
```

------------------------------------------------------------------------

# 8. Expense Tracking

The existing UdyamMitra expense-tracking capability should be adapted to
clinic-specific categories.

### Expense categories

-   Medicines
-   Medical supplies
-   Equipment
-   Rent
-   Electricity
-   Internet
-   Staff salaries
-   Doctor payouts
-   Maintenance
-   Cleaning
-   Marketing
-   Software
-   Professional fees
-   Transportation
-   Miscellaneous

### Expense workflow

``` text
Record Expense
      ↓
Categorize Expense
      ↓
Attach Receipt/Bill
      ↓
Mark Payment Status
      ↓
Include in Reports
```

------------------------------------------------------------------------

# 9. GST & Tax Management

The existing UdyamMitra GST preparation capability can be adapted for
clinic transactions.

Support:

-   GST-enabled invoices
-   Tax breakdown
-   Taxable amount
-   CGST
-   SGST
-   IGST
-   GSTIN management
-   Tax reports
-   Purchase tax tracking
-   Sales tax tracking
-   Exportable GST reports

The application should **not claim that a particular healthcare service
or medicine is taxable/exempt without validating the applicable Indian
GST rules**. Tax treatment can vary by service and transaction.

------------------------------------------------------------------------

# 10. Payment Management

The clinic should have a dedicated payment view.

### Payment tracking

Track:

-   Invoice amount
-   Amount paid
-   Balance
-   Payment date
-   Payment method
-   Transaction/reference ID
-   Refund amount
-   Refund status

### Payment filters

-   Today
-   This week
-   This month
-   Custom range
-   Paid
-   Pending
-   Partially paid
-   Refunded

------------------------------------------------------------------------

# 11. Outstanding Payments

Create an accounts-receivable view for unpaid clinic bills.

### Example

  Bill        Patient           Total     Paid      Due      Age
  ----------- -------------- -------- -------- -------- --------
  CLN-00128   Rahul Sharma     ₹2,695   ₹2,000     ₹695   2 days
  CLN-00131   Priya Verma      ₹1,850     ₹850   ₹1,000   5 days

Actions:

-   Record payment
-   Send reminder
-   View invoice
-   View transaction history
-   Mark as disputed
-   Record adjustment/refund where appropriate

------------------------------------------------------------------------

# 12. Cash Flow

The existing UdyamMitra cash-flow functionality should remain central to
the clinic module.

Track:

### Cash In

-   Consultation fees
-   Procedures
-   Diagnostics
-   Pharmacy
-   Other services
-   Other income

### Cash Out

-   Supplier payments
-   Rent
-   Salaries
-   Utilities
-   Equipment
-   Maintenance
-   Other expenses

Provide:

-   Daily cash flow
-   Weekly cash flow
-   Monthly cash flow
-   Cash-flow forecast
-   Inflow/outflow comparison

------------------------------------------------------------------------

# 13. Automated Reconciliation

The existing automated reconciliation capability can be used to match:

-   Bank transactions
-   UPI settlements
-   Card settlements
-   Invoices
-   Payments
-   Vendor bills

Example:

``` text
Bank Transaction
₹2,695 received
        ↓
Possible Match
CLN-2026-00128
₹2,695
        ↓
Match confirmed
```

The system should allow manual confirmation when confidence is low.

------------------------------------------------------------------------

# 14. Clinic Analytics

Provide clinic-focused financial analytics without exposing unnecessary
clinical data.

## Revenue analytics

Show:

-   Daily revenue
-   Monthly revenue
-   Revenue by service
-   Revenue by doctor/provider
-   Pharmacy revenue
-   Revenue growth

## Expense analytics

Show:

-   Expense by category
-   Supplier spending
-   Monthly expense trend
-   Fixed vs variable expenses

## Profitability

Show:

``` text
Revenue
- Expenses
----------------
Operating Surplus
```

## Operational metrics

Optional metrics:

-   Bills per day
-   Average bill value
-   Collection rate
-   Outstanding amount
-   Payment-method distribution
-   Inventory turnover

------------------------------------------------------------------------

# 15. Reports

The clinic should be able to generate/export:

### Financial reports

-   Sales report
-   Expense report
-   Profit/loss summary
-   Cash-flow report
-   Outstanding payments
-   Payment collection report
-   Vendor payable report

### Tax reports

-   GST summary
-   Sales tax summary
-   Purchase tax summary
-   Taxable vs non-taxable transaction summary

### Inventory reports

-   Stock report
-   Low-stock report
-   Expiry report
-   Purchase report
-   Inventory valuation

### Clinic reports

-   Doctor-wise revenue
-   Service-wise revenue
-   Daily collection report
-   Monthly clinic performance

Exports:

-   PDF
-   CSV
-   Excel-compatible format

------------------------------------------------------------------------

# 16. Staff & Access Control

A clinic may have multiple users.

Suggested roles:

### Owner/Admin

Full access.

### Accountant

-   Billing
-   Payments
-   Expenses
-   Reports
-   GST

### Receptionist

-   Create bills
-   Collect payments
-   View customers/patients
-   Print receipts

### Inventory Manager

-   Inventory
-   Purchases
-   Suppliers
-   Stock adjustments

### Doctor/Provider

Only access the features explicitly assigned to them.

Role-based permissions should prevent users from accessing financial or
administrative data they do not need.

------------------------------------------------------------------------

# 17. Audit Trail

Financial actions should be auditable.

Record:

-   Who created a bill
-   Who edited a bill
-   Who cancelled a bill
-   Who recorded a payment
-   Who changed an inventory quantity
-   Who modified an expense
-   Who issued a refund
-   Timestamp of each action

Example:

``` text
CLN-00128

Created by: Receptionist
Created: 08 Sep 2026, 10:42 AM

Payment updated by: Admin
Updated: 08 Sep 2026, 11:15 AM
```

------------------------------------------------------------------------

# 18. Notifications & Alerts

Useful notifications include:

### Financial

-   Payment overdue
-   Vendor payment due
-   Unusual expense
-   Cash-flow warning

### Inventory

-   Low stock
-   Expiring stock
-   Stock discrepancy

### Tax

-   GST reporting reminder
-   Missing tax information

### System

-   Failed payment
-   Failed reconciliation
-   Integration failure

------------------------------------------------------------------------

# 19. Clinic Settings

Clinic administrators should be able to configure:

-   Clinic name
-   Logo
-   Address
-   Contact information
-   GSTIN
-   Invoice prefix
-   Invoice numbering
-   Default tax settings
-   Payment methods
-   Doctors/providers
-   Services
-   Expense categories
-   Inventory categories
-   Suppliers
-   Staff roles

------------------------------------------------------------------------

# 20. Billing Workflow

The ideal workflow should be fast enough for reception-desk use.

``` text
Select Patient
      ↓
Select Doctor
      ↓
Select Services / Products
      ↓
Apply Discount
      ↓
Calculate Tax
      ↓
Generate Bill
      ↓
Collect Payment
      ↓
Generate Receipt
      ↓
Update Ledger
      ↓
Update Inventory
      ↓
Update Analytics
```

------------------------------------------------------------------------

# 21. Example Clinic Day

``` text
09:00 AM
Clinic opens

09:15 AM
Consultation bill created
₹500

09:40 AM
Consultation + medicine bill
₹1,850

10:20 AM
Supplier purchase recorded
₹12,500

11:00 AM
UPI payment received
₹1,850

01:30 PM
Daily collections updated

03:00 PM
Low-stock alert generated

06:00 PM
Day-end report generated
```

At the end of the day, the owner should be able to immediately see:

``` text
Total Bills:              42
Total Revenue:       ₹38,450
Total Collected:     ₹34,200
Outstanding:          ₹4,250
Expenses:             ₹8,700
Net Cash Flow:       ₹25,500
```

------------------------------------------------------------------------

# 22. Existing UdyamMitra Features → Clinic Adaptation

  Existing UdyamMitra Capability   Clinic Use
  -------------------------------- -------------------------------------
  Invoicing                        Patient/service billing
  Expense Tracking                 Clinic expenses and supplier bills
  GST Preparation                  Clinic tax reporting
  Live Analytics                   Clinic financial dashboard
  Inventory Management             Medicines, consumables and products
  Automated Reconciliation         Bank/UPI/payment matching
  Predictive Alerts                Cash-flow and payment alerts
  API Integrations                 Payment and business integrations
  Financial Ledger                 Clinic income/expense ledger
  Cash Flow                        Daily/monthly clinic collections
  Vendor Bills                     Medical and operational suppliers

The current UdyamMitra site already describes invoicing, expense
tracking, GST preparation, analytics, inventory management, automated
reconciliation, predictive alerts, API integrations, and financial
ledgers as core business capabilities. citeturn0view0

------------------------------------------------------------------------

# 23. Suggested Clinic Navigation

``` text
Clinic
├── Dashboard
├── Billing
│   ├── New Bill
│   ├── All Bills
│   ├── Payments
│   └── Outstanding
├── Patients / Customers
├── Doctors
├── Services
├── Inventory
│   ├── Stock
│   ├── Purchases
│   ├── Low Stock
│   └── Expiry
├── Vendors
├── Expenses
├── GST & Taxes
├── Cash Flow
├── Reports
│   ├── Sales
│   ├── Expenses
│   ├── Collections
│   ├── Inventory
│   └── GST
├── Reconciliation
├── Staff & Roles
└── Settings
```

------------------------------------------------------------------------

# 24. MVP Scope

Do **not** build every feature at once.

The first clinic release should focus on:

1.  Clinic dashboard
2.  Patient/customer directory
3.  Doctor management
4.  Service management
5.  Bill generation
6.  Payment collection
7.  Receipt generation
8.  Expense tracking
9.  Inventory
10. Vendor management
11. Outstanding payments
12. Basic GST support
13. Cash-flow reporting
14. Basic analytics
15. User roles
16. Audit logs

These features are enough to make UdyamMitra useful as a
financial/operations system for a small clinic without unnecessarily
turning the product into a full electronic medical-record platform.

------------------------------------------------------------------------

# 25. Future Enhancements

Potential later additions:

-   Appointment management
-   Queue/token management
-   WhatsApp bill sharing
-   Online payment links
-   SMS/email receipts
-   Patient self-service portal
-   Lab integration
-   Pharmacy integration
-   Accounting software integrations
-   Advanced financial forecasting
-   Multi-branch clinic management
-   Franchise management
-   Subscription/package billing
-   Insurance billing workflows
-   Corporate billing
-   Advanced healthcare compliance controls

These should be treated as separate modules rather than being mixed into
the initial financial core.

------------------------------------------------------------------------

# 26. Product Principle

**UdyamMitra for Clinics = Clinic Financial & Operations Management**

The product should help a clinic answer five questions quickly:

1.  **How much did we earn?**
2.  **How much did we spend?**
3.  **Who still owes us money?**
4.  **What stock do we have and what needs to be reordered?**
5.  **What is the financial health of the clinic?**

The clinic module should remain fast, billing-first, financially
focused, and easy for receptionists, accountants, and clinic owners to
operate.
