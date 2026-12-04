<div align="center">

# UdyamMitra (उद्यम मित्र)
### Enterprise-Grade Financial, Invoicing & Operational OS for Indian MSMEs & Healthcare Practices

[![Next.js](https://img.shields.io/badge/Next.js-16.1-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.2-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4.0-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Firebase](https://img.shields.io/badge/Firebase-12.9-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![NVIDIA NIM](https://img.shields.io/badge/AI-NVIDIA_NIM-76B900?style=for-the-badge&logo=nvidia&logoColor=white)](https://build.nvidia.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)

**[Live Platform Demo](https://udyammitra.vercel.app/)** · **[Features Documentation](features.md)** · **[Clinic Financial Suite](clinic-feature.md)**

</div>

---

## 🌟 Executive Summary

**UdyamMitra** is a unified, high-performance financial management platform designed specifically for the unique operational workflows of Indian micro, small, and medium enterprises (MSMEs), distributors, retailers, and specialized healthcare practices (clinics, polyclinics, hospitals, and pharmacies).

Built on Next.js 16 (App Router), React 19, and Firebase, UdyamMitra integrates **Google OAuth 2.0 onboarding**, **multi-vault business management**, **GST-compliant invoicing**, **multi-godown inventory control**, **clinical tariff accounting**, and **NVIDIA NIM-driven financial AI** into a responsive dark-mode workspace.

---

## 🚀 Key Modules & Capabilities

### 1. 🔐 Frictionless Auth & Smart Onboarding
* **Google OAuth 2.0 Integration**: Fast, one-click sign-up and login with Google.
* **Guided Business Setup**: Upon signing up with Google, users are smoothly guided through essential business configuration:
  * Business Name & GSTIN (with auto-tax reconciliation).
  * Industry Specialization (Healthcare, Retail, Software, Services, Manufacturing, Wholesale).
  * Administrator full name (pre-filled from Google profile) and verified phone number.
* **Zero-Dummy Data Architecture**: Prevents placeholder default businesses from cluttering workspaces; ensures every profile is fully configured before activating the dashboard.
* **Robust Firestore Security Rules**: Granular role-based access control protecting business vaults, immutable audit logs, and owner-restricted documents.

### 2. 🏥 Clinic, Hospital & Healthcare Financial OS
Specialized clinical ERP module purpose-built for medical practices, doctors, and polyclinics:
* **Patient Master Directory**: Complete patient demographic tracking, unique MRN records, and visit histories.
* **Clinical Invoicing & OPD/IPD Billing**: Multi-service itemization, doctor consultation fees, pathology charges, and procedure billing with zero-GST or customized GST rates.
* **Doctor Tariff & Commission Tracking**: Auto-calculates doctor fee splits, visiting consultant shares, and hospital payout ledgers.
* **Clinical Stock & Pharmacy Inventory**: Expiry date alerts, batch tracking, schedule drug records, and reorder triggers.
* **Medical Supplier Sourcing**: Distributor purchase orders, batch receipt validations, and vendor payment tracking.
* **Tamper-Proof Audit Trail**: Strict append-only financial and clinical activity logs (`clinic_audits`) preventing record tampering.

### 3. 💼 Core MSME Billing & GST Invoicing
* **Speed Invoicing**: Generate professional tax invoices, estimates, delivery challans, and proforma bills in seconds.
* **Intelligent Indian Tax Calculation**: Real-time automatic split between **CGST + SGST** (intra-state) and **IGST** (inter-state) with support for 0%, 5%, 12%, 18%, and 28% brackets.
* **Dynamic PDF & Thermal Printing**: High-resolution branded invoice generation (`jsPDF`) with custom signatures, UPI QR payment codes, and business logos.
* **One-Click WhatsApp Dispatch**: Instantly send bill summaries, payment links, and PDFs to clients via WhatsApp Web and API.

### 4. 📦 Multi-Godown Inventory & Warehouse Control
* **Multi-Warehouse Allocation**: Manage stock across central warehouses, storefronts, and transit godowns.
* **Stock Adjustments & Transfers**: Inter-godown transfers with reason tracking (breakage, expiry, shrinkage, audit corrections).
* **Low-Stock Triggers**: Real-time stock status, safety limits, and automated replenishment warnings.
* **Weighted Average Costing**: Accurate valuation of available stock using FIFO / weighted purchase rates.

### 5. 🤝 Parties & Ledger (Khata) Management
* **Customer & Vendor Ledgers**: Full double-entry credit ledger with running balance, payment receipts, and debit/credit notes.
* **Credit Limit & Overdue Control**: Enforce credit periods (7, 15, 30 days) and automated overdue alerts.
* **WhatsApp Payment Reminders**: Gentle, pre-formatted payment reminder messages with balance amounts and due dates.

### 6. 🧠 NVIDIA NIM & Vision AI Business Intelligence
* **Conversational AI Financial Analyst**: Integrated chat assistant capable of answering complex financial queries, calculating margins, and auditing cash flow.
* **Receipt & Bill Optical OCR**: Upload physical paper receipts, bills, or handwritten memos (`tesseract.js` + Vision AI) to automatically parse vendor names, invoice numbers, line items, and taxes.
* **Natural-Language Transaction Entry**: Voice and text command parsing to draft invoices and record expenses conversationally.
* **Predictive Inventory & Revenue Insights**: Predictive stock depletion schedules and revenue forecasts.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework** | [Next.js 16](https://nextjs.org/) (App Router, Turbopack, Server Actions) |
| **Frontend UI** | [React 19](https://react.org/), [TypeScript 5](https://www.typescriptlang.org/), [Lucide Icons](https://lucide.dev/) |
| **Styling & Design** | [Tailwind CSS 4](https://tailwindcss.com/), Custom Emerald Dark Design Tokens |
| **State Management** | [Zustand 5](https://github.com/pmndrs/zustand) with persistent storage |
| **Backend & Database**| [Google Firebase 12.9](https://firebase.google.com/) (Auth, Firestore, Cloud Storage) |
| **Artificial Intelligence**| [NVIDIA NIM Microservices](https://build.nvidia.com/) — chat, tax Q&A, vision OCR & transaction extraction |
| **OCR & Vision** | [Tesseract.js](https://tesseract.projectnaptha.com/) for client-side text extraction |
| **Document Generation**| [jsPDF](https://github.com/parallax/jsPDF), [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable), [XLSX](https://sheetjs.com/), [PapaParse](https://www.papaparse.com/) |
| **Animations & Charts**| [Recharts](https://recharts.org/), [Framer Motion](https://www.framer.com/motion/), [GSAP](https://greensock.com/), [Lenis](https://lenis.darkroom.engineering/) |

---

## 🏗️ Architecture Overview

```mermaid
graph TD
    subgraph Client Layer [Next.js 16 + React 19]
        UI[Responsive Dark-Mode Workspace]
        Zustand[Zustand Stores: MasterData / Transaction / Clinic]
        AuthContext[useAuth Provider: SSO & Profile State]
    end

    subgraph Authentication & Security
        GAuth[Google OAuth 2.0]
        EmailAuth[Firebase Email/Password]
        FSRules[Firestore Security Rules: Role & Owner Enforcement]
    end

    subgraph Database Layer [Cloud Firestore]
        Users[(Users Collection)]
        Biz[(Businesses Vaults)]
        Tx[(Transactions & Invoices)]
        Clinic[(Clinic Operations & Audits)]
        Inventory[(Godowns & Inventory Items)]
    end

    subgraph AI & Processing Pipeline
        NvidiaNIM[NVIDIA NIM Intelligence]
        OCR[Tesseract.js OCR Engine]
        PDFGen[Client-side PDF & Invoice Engine]
    end

    UI --> AuthContext
    AuthContext --> GAuth
    AuthContext --> EmailAuth
    AuthContext --> FSRules
    FSRules --> Users
    FSRules --> Biz

    UI --> Zustand
    Zustand --> Biz
    Zustand --> Tx
    Zustand --> Clinic
    Zustand --> Inventory

    UI --> NvidiaNIM
    UI --> OCR
    UI --> PDFGen
```

---

## 📁 Repository Structure

```text
UdyamMitra/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx             # Login with Google SSO & Email
│   │   └── signup/page.tsx            # Google Sign-Up + 2-Step Business Onboarding
│   ├── (dashboard)/
│   │   ├── dashboard/page.tsx         # Executive KPI & Sales Overview
│   │   ├── sales/                     # Invoices, Quotations, Payments & Sales Entry
│   │   ├── purchases/                 # Vendor Bills, Purchase Orders & Imports
│   │   ├── inventory/                 # Multi-Godown Stock, Transfers & Imports
│   │   ├── parties/                   # Customers & Vendors Ledgers
│   │   ├── banking/                   # Bank Accounts & Cash In Hand
│   │   ├── expenses/                  # Operating & Clinical Expenses
│   │   ├── clinic/                    # Clinic & Hospital Financial System (billing, doctors, patients, GST, audit)
│   │   ├── reports/                   # P&L, GST Liability, Stock Valuation & Saved Reports
│   │   ├── settings/                  # Multi-Business Switching & Profiles
│   │   ├── support/                   # In-App Support
│   │   ├── tools/                     # AI Insights, Tax Assistant & Margin Calculator
│   │   └── layout.tsx                 # Protected Workspace Shell
│   ├── (marketing)/                   # Public Pages: GST Guide, Help, Security, Legal
│   ├── api/                           # Serverless Route Handlers (NVIDIA NIM AI + Vision)
│   │   ├── chat/                      # Conversational AI Financial Analyst
│   │   ├── tax-assistant/             # GST & Tax Q&A
│   │   ├── vision/                    # Receipt/Bill OCR + Vision Parsing
│   │   └── ai/                        # Transaction Extraction & Financial Intelligence
│   ├── share/report/[id]/             # Public Shareable Report Links
│   ├── globals.css                    # Tailwind CSS 4 Design Tokens
│   └── page.tsx                       # Modern Marketing & Landing Page
├── components/
│   ├── ai/                            # ChatAssistant, OCR Receipt Scanner
│   ├── clinic/                        # Clinical Invoicing & Doctor Modals
│   ├── inventory/                     # Stock & Godown UI
│   ├── parties/                       # Customer & Vendor UI
│   ├── layout/                        # Sidebar, TopNav, BottomNav (Mobile)
│   └── ui/                            # BrandLogo, StatCards, Input Primitives & skiper-ui
├── hooks/
│   ├── useAuth.tsx                    # Authentication & Active Business Context
│   └── useSystemNotifications.ts      # Web Notification Hooks
├── lib/
│   ├── ai/                            # NIM Config, Prompts, Local Chat Engine
│   ├── firebase/                      # Client Config & Firestore Helpers
│   ├── import/                        # vCard & Contact Spreadsheet Parsers
│   ├── export/                        # vCard & Contact Spreadsheet Export
│   └── pdf/                           # High-Resolution Invoice PDF Generator
├── store/                             # Zustand Stores (persisted)
│   ├── useMasterDataStore.ts          # Inventory, Parties & Godown State
│   ├── useTransactionStore.ts         # Transactions, Drafts & Ledger State
│   ├── useBankStore.ts                # Bank Accounts & Cash Balances
│   ├── useExpenseStore.ts             # Operating & Clinical Expenses
│   ├── useClinicStore.ts              # Clinic Patients, Doctors & Billing
│   ├── useReportStore.ts              # Saved & Shared Reports
│   └── useNotificationStore.ts        # In-App Notifications
├── types/
│   ├── index.ts                       # Shared TypeScript Interfaces
│   └── clinic.ts                      # Clinic Domain Types
├── utils/                             # WhatsApp, Number-to-Words & Export Helpers
├── firestore.rules                    # Enterprise Security Rules & Audit Guards
├── clinic-feature.md                  # Detailed Healthcare OS Documentation
└── README.md                          # Project Documentation
```

---

## ⚡ Getting Started

### Prerequisites
* **Node.js**: Version 18.18+ or 20+
* **Package Manager**: `npm` (v9+), `pnpm`, or `bun` (v1.2+)
* **Firebase Account**: Configured project with **Authentication** (Google & Email enabled) and **Cloud Firestore**.

### 1. Clone & Install

```bash
# Clone the repository
git clone https://github.com/shubhammukherjee17/UdyamMitra.git
cd UdyamMitra

# Install dependencies (using npm or bun)
npm install
# or
bun install
```

### 2. Environment Configuration

Create a `.env.local` file in the root directory:

```env
# Firebase Client SDK Configuration
NEXT_PUBLIC_FIREBASE_API_KEY="your_firebase_api_key"
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN="your_project_id.firebaseapp.com"
NEXT_PUBLIC_FIREBASE_DATABASE_URL="https://your_project_id.firebaseio.com"
NEXT_PUBLIC_FIREBASE_PROJECT_ID="your_project_id"
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET="your_project_id.appspot.com"
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID="your_messaging_sender_id"
NEXT_PUBLIC_FIREBASE_APP_ID="your_app_id"
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID="G-XXXXXXXXXX"

# AI Services — powers Chat Analyst, Tax Assistant, Vision OCR & transaction extraction
# Server-side only; never exposed to the client bundle.
NVIDIA_API_KEY="nvapi-your_nvidia_nim_api_key"
```

Team invitation delivery and the cloud AI routes use Firebase Admin on the server. Use Application Default Credentials where available, or set `FIREBASE_ADMIN_SERVICE_ACCOUNT` to a service-account JSON value in the server environment. Use the same Firebase project as the client. [Firebase Admin setup](https://firebase.google.com/docs/admin/setup)

Expense receipts use a private Cloud Storage bucket. Set `FIREBASE_STORAGE_BUCKET` on the server to the provisioned bucket name, or use the provisioned `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` value. The server credential needs permission to create, read, and delete objects in that bucket. Deploy [Storage rules](storage.rules) with the app. [Cloud Storage setup](https://firebase.google.com/docs/storage/web/start)

Recurring schedules can run manually from Sales and Expenses. The daily Vercel job in [vercel.json](vercel.json) also checks due periods. Set a random Production-only `CRON_SECRET` of at least 16 characters and deploy the updated [Firestore rules](firestore.rules) and [indexes](firestore.indexes.json) before enabling the hosted job. [Vercel cron configuration](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)

Approvals uses the existing Firebase Admin configuration. Deploy the updated Firestore rules and the `business_approvals` index before releasing it. Owners can enable mandatory review for staff's manual purchase and expense postings from **Approvals**. [Approval testing and deployment](TESTING.md#approvals-and-business-audit-history)

Scheduled reminders share the Production `CRON_SECRET` with recurring invoices. Deploy the updated [Firestore rules](firestore.rules) and [indexes](firestore.indexes.json) for invoice lookup, scoped inbox reads, and the reminder queue. Owners enable daily in-app alerts from **Notifications → Scheduled reminders**. [Reminder testing and deployment](TESTING.md#scheduled-reminders)

For invitations, set `APP_URL` to the canonical HTTPS app origin and configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, and `SMTP_PASS` for automated delivery. Owners with verified email can send automatically. The Team page offers a Gmail draft when SMTP is unavailable.

Cloud AI uses the signed-in user's permissions for the selected workspace. Chat, tax, transaction extraction, and financial insights require AI Tools access. Purchase receipt scanning requires Purchases edit access. Inventory scanning requires Inventory edit access. The chat widget still answers supported ledger questions locally.

Password recovery uses Firebase Authentication email actions. Keep Email/Password and Google enabled for their respective sign-in flows, and add the app domain under **Authentication → Settings → Authorized domains** so the reset flow can return to sign-in. [Firebase email action settings](https://firebase.google.com/docs/auth/web/passing-state-in-email-actions)

Sales invoice posting also uses Firebase Admin on the server. Deploy the app and its Firestore rules together when releasing this workflow. [Sales invoice testing and deployment](TESTING.md#sales-invoice-posting)

### 3. Deploy Firestore Security Rules

Deploy the included security rules to safeguard user profiles and business vaults:

```bash
firebase deploy --only firestore:rules
```

### 4. Launch Development Server

```bash
# Start Next.js development server
npm run dev
# or
bun run dev
```

Visit **`http://localhost:3000`** in your browser.

---

## 🔒 Security & Privacy Architecture

* **Google SSO & Verified Identity**: Validates authenticated Google tokens before provisioning user documents in Firestore.
* **Tenant Isolation**: Every business vault (`businesses/{businessId}`) isolates transactions, inventories, and patient health information to authorized members and owners.
* **Immutable Audit Trail**: Clinical and financial audit records (`clinic_audits`) allow only `create` and `read` operations for authenticated personnel, strictly forbidding `update` or `delete` operations.
* **Client-Side Secret Shield**: No sensitive external API keys (NVIDIA NIM or Gemini) are exposed to client-side bundles; all AI requests route through secured Next.js serverless route handlers.

---

## 🗺️ Product Roadmap

- [x] Google OAuth 2.0 Integration with frictionless details onboarding.
- [x] Specialized Clinic, Hospital & Healthcare Financial Operating Suite.
- [x] Multi-Godown inventory tracking & stock adjustment workflows.
- [x] AI-assisted natural language transaction parsing & OCR scanning.
- [ ] Direct GSTN Portal e-Invoice & E-Way Bill JSON generation.
- [ ] Direct bank account aggregation via Account Aggregator (AA) framework.
- [ ] Native Android & iOS progressive web application (PWA) offline sync.
- [ ] Multi-staff role hierarchy (Receptionist, Accountant, Billing Executive, Storekeeper).

---

## 🤝 Contributing

Contributions make the open-source community an incredible place to learn, inspire, and create:

1. **Fork** the repository.
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`).
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`).
4. Push to the branch (`git push origin feature/AmazingFeature`).
5. Open a **Pull Request**.

---

## 📄 License

Distributed under the **MIT License**. See `LICENSE` for more information.

<div align="center">
  <sub>Built with ❤️ for Indian MSMEs, Doctors & Entrepreneurs.</sub>
 <div>
  <sub>by Shubham Mukherjee</sub>
 </div>
</div>
