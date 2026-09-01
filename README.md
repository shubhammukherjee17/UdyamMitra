<div align="center">
  <h1>UdyamMitra Pro</h1>
  <p><b>Enterprise-Grade Financial SaaS MVP for Credit Ledger Management, Multi-Godown Inventory & AI-Driven Business Intelligence</b></p>

  [![Next.js](https://img.shields.io/badge/Next.js-16.1-black?style=for-the-badge&logo=nextdotjs)](https://nextjs.org/)
  [![React](https://img.shields.io/badge/React-19.0-61DAFB?style=for-the-badge&logo=react)](https://reactjs.org/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178C6?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
  [![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-38B2AC?style=for-the-badge&logo=tailwind-css)](https://tailwindcss.com/)
  [![Zustand](https://img.shields.io/badge/Zustand-5.0-764ABC?style=for-the-badge)](https://zustand-demo.pmnd.rs/)
  [![Firebase](https://img.shields.io/badge/Firebase-12.0-FFCA28?style=for-the-badge&logo=firebase)](https://firebase.google.com/)
  [![NVIDIA NIM](https://img.shields.io/badge/NVIDIA_NIM-Gemma-76B900?style=for-the-badge&logo=nvidia)](https://build.nvidia.com/)
  [![License](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)
</div>

<br />

---

## 📌 Table of Contents
- [✨ Overview](#-overview)
- [🌟 Key Features](#-key-features)
  - [1. Smart Credit Ledger & Collections](#1-smart-credit-ledger--collections)
  - [2. Inventory & Purchase Order Workflows](#2-inventory--purchase-order-workflows)
  - [3. Enterprise Financial Reporting & Analytics](#3-enterprise-financial-reporting--analytics)
  - [4. AI Suite & Vision Intelligence (Powered by NVIDIA NIM)](#4-ai-suite--vision-intelligence-powered-by-nvidia-nim)
  - [5. Ultra-Fast Sales & Automated Invoicing](#5-ultra-fast-sales--automated-invoicing)
  - [6. Real-Time Interactive Dashboards](#6-real-time-interactive-dashboards)
- [🛠️ Tech Stack & Architecture](#️-tech-stack--architecture)
- [📁 Project Structure](#-project-structure)
- [⚙️ Quick Start & Installation](#️-quick-start--installation)
- [🔑 Environment Variables](#-environment-variables)
- [🎨 Design Philosophy & UI Architecture](#-design-philosophy--ui-architecture)
- [🗺️ Future Roadmap](#️-future-roadmap)
- [🤝 Contributing](#-contributing)
- [📄 License](#-license)

---

## ✨ Overview

**UdyamMitra Pro** is an enterprise-grade financial management platform tailored specifically for Indian MSMEs, distributors, wholesalers, and retail business owners. Traditional ERP software is often clunky, outdated, and overly complex for small-to-medium businesses. UdyamMitra Pro eliminates friction by delivering a **modern, action-oriented, dark-themed SaaS interface** powered by AI intelligence, automated credit ledger flows, real-time analytics, and instant reporting.

> **Why UdyamMitra?**  
> MSMEs lose millions annually in uncollected credit, lost stock, and unrecorded operational expenses. UdyamMitra provides dynamic credit blocking, 1-click WhatsApp payment reminders, multi-godown stock auditing, dynamic P&L reports, and NVIDIA NIM-driven AI receipt scanning & business health diagnostic agents.

---

## 🌟 Key Features

### 1. Smart Credit Ledger & Collections 💳
* **Automated Credit Guardrails:** Track outstanding balances for 50–300+ retailers. System dynamically blocks new sales invoice creation if a customer exceeds their designated credit limit or maximum overdue days.
* **Risk Tagging Matrix:** Real-time classification of accounts (`Safe`, `Warning`, `Overdue`) based on repayment timelines and risk thresholds.
* **1-Click WhatsApp Reminders:** Deep-linked direct action buttons to dispatch personalized payment reminders and invoice summaries straight to customers via WhatsApp.

### 2. Inventory & Purchase Order Workflows 📦
* **Purchase Orders (POs):** Draft, issue, and manage PO lifecycle with suppliers.
* **Automated PO → Invoice Conversion:** One-click conversion from Purchase Orders to Purchase Invoices, automatically updating master godown stock counts and logging vendor payables.
* **Inventory Loss & Damage Audit:** Dedicated audit module to capture stock expiry, damage, or shrinkage, adjusting inventory valuation while logging capital loss accurately.

### 3. Enterprise Financial Reporting & Analytics 📊
* **Comprehensive Financial Statements:** Live P&L Statement, GST Liability Calculator, Outstanding Balances Matrix, Stock Valuation Engine, and Dead Stock Analyzer.
* **Granular Capital Bleed Breakdown:** Intelligently separates *Operating Expenses* from *Inventory Losses* for crystal-clear financial health auditing.
* **Global Multi-Dimensional Filters:** Filter any report dynamically by custom date ranges, specific parties (customers/vendors), or item categories.
* **Cloud Snapshot Sharing:** Freeze any filtered report state into a shareable snapshot link for CAs, accountants, or investors.
* **Multi-Format Data Exports:** High-resolution PDF generation with branded letterheads (`jspdf` + `jspdf-autotable`), along with Excel/CSV data exports (`papaparse` & `xlsx`).

### 4. AI Suite & Vision Intelligence (Powered by NVIDIA NIM) 🧠
UdyamMitra embeds cutting-edge LLMs and Vision AI via server-side `/api` routes powered by **NVIDIA NIM API** (Gemma 4-31B-IT):
* **Context-Aware AI Chatbot:** Reads real-time client state from `Zustand` store to instantly answer complex queries (e.g., *"Who owes me money older than 30 days?"* or *"Summarize my top 3 expenses this month"*).
* **Natural Language Ledger Parsing:** Type or speak natural inputs like *"Paid ₹1,200 for office stationery to Supplies Co"*, and the AI converts it into structured accounting entities.
* **Financial Intelligence Room:** Evaluates business velocity, health score metrics, cash flow patterns, and outputs actionable growth strategies with visual breakdowns.
* **Vision OCR Receipt Scanner:** Upload or snap photos of paper receipts; server-side OCR parses vendor details, transaction dates, tax components, and line items automatically.

### 5. Ultra-Fast Sales & Automated Invoicing ⚡
* **Multi-Rate GST Engine:** Auto-calculates CGST, SGST, and IGST rates (5%, 12%, 18%, 28%) with real-time tax validation.
* **Instant Stock Deductions:** Linked directly to Godown inventory; prevents overselling with instant stock checks.
* **Paginated Client Architecture:** High-speed virtualized data grids to render thousands of transaction rows smoothly.

### 6. Real-Time Interactive Dashboards 📈
* **Cash Flow Trailing Area Charts:** Interactive 7-day, 30-day, and quarterly revenue vs. expense trendlines powered by `Recharts`.
* **Leaderboards & Analytics:** Ranked lists of top-performing items, highest-margin products, and top credit clients.
* **Dynamic Date Range Controls:** Seamless global date range switching across all dashboard widgets.

---

## 🛠️ Tech Stack & Architecture

### **Core Stack**
| Layer | Technology | Description |
| :--- | :--- | :--- |
| **Framework** | Next.js 16 (App Router) | Server-side rendering, API routes, layout streaming |
| **Frontend UI** | React 19, TypeScript | Strict typed component architecture |
| **Styling** | Tailwind CSS v4 | Custom design system & dark mode aesthetics |
| **State Management** | Zustand 5 | Client-side persistent reactive state store |
| **Cloud & Database** | Firebase 12 (Firestore / Auth) | Real-time cloud database and auth integration |
| **AI Infrastructure** | NVIDIA NIM REST API | Serverless LLM inference (Gemma 4-31B-IT) |
| **Data Visualization** | Recharts, NumberFlow | Responsive dark-theme interactive charts & animated numbers |
| **Animations** | Framer Motion, GSAP, Lenis | Micro-interactions, smooth scrolling, transitions |
| **Document Processing**| jsPDF, PapaParse, XLSX, Tesseract.js | Client & server PDF generation, CSV, Excel, OCR |

### **System Architecture Flow**
```mermaid
graph TD
    A[Client UI - Next.js / React 19] -->|State Management| B[Zustand Local Store]
    A -->|Authentication & Data Sync| C[Firebase Firestore / Auth]
    A -->|API Calls / OCR / AI| D[Next.js Server API Routes]
    D -->|Inference API| E[NVIDIA NIM - Gemma Model]
    D -->|Receipt Parsing| F[Tesseract OCR & Vision API]
    A -->|Export Engine| G[jsPDF / PapaParse / XLSX]
```

---

## 📁 Project Structure

```
UdyamMitra/
├── app/                      # Next.js App Router pages and API endpoints
│   ├── (dashboard)/          # Authenticated dashboard views (Sales, POs, Reports, etc.)
│   ├── api/                  # Server-side API handlers (/api/chat, /api/vision, etc.)
│   ├── layout.tsx            # Root layout with providers
│   └── page.tsx              # Landing / Main entry point
├── components/               # Reusable UI component library
│   ├── ui/                   # Core design system primitives (Buttons, Modals, Cards)
│   ├── dashboard/            # Dashboard-specific chart widgets and metrics
│   ├── reports/              # Financial reporting tables and export tools
│   └── ai/                   # AI Chatbot & Receipt scanner modal interfaces
├── lib/                      # Helper libraries, Firebase config, & API clients
│   ├── firebase.ts           # Firebase client initialization
│   ├── nvidia.ts             # NVIDIA NIM API integration client
│   └── utils.ts              # Formatting, calculations, and utility functions
├── store/                    # Zustand global state slices (Ledger, Sales, Inventory)
├── types/                    # Shared TypeScript interfaces and data models
├── public/                   # Static assets, icons, and media
└── features.md               # Detailed feature gap analysis & roadmap notes
```

---

## ⚙️ Quick Start & Installation

### Prerequisites
- **Node.js**: `v18.x` or higher
- **npm** or **bun**: `v9.x` or higher

### Step-by-Step Setup

1. **Clone the Repository**
   ```bash
   git clone https://github.com/your-username/UdyamMitra.git
   cd UdyamMitra
   ```

2. **Install Dependencies**
   ```bash
   npm install
   ```

3. **Configure Environment Variables**
   Create a `.env.local` file in the root directory (refer to [Environment Variables](#-environment-variables)).
   ```bash
   cp .env.example .env.local
   ```

4. **Launch Development Server**
   ```bash
   npm run dev
   ```
   Open your browser and navigate to `http://localhost:3000`.

5. **Build for Production**
   ```bash
   npm run build
   npm run start
   ```

---

## 🔑 Environment Variables

The application requires the following environment variables. Store these securely in `.env.local`:

| Variable Name | Required | Description |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Yes | Firebase Web API Key |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Yes | Firebase Auth Domain URL |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Yes | Firebase Project ID |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Yes | Firebase Cloud Storage Bucket |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Yes | Firebase Messaging Sender ID |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Yes | Firebase Application ID |
| `NVIDIA_API_KEY` | Yes | NVIDIA NIM API Secret Key for server-side AI endpoints |

---

## 🎨 Design Philosophy & UI Architecture

UdyamMitra abandons the outdated, monotonous design patterns of legacy accounting software in favor of a modern, aesthetic, and accessible design system:

* **Dark Mode First:** Deep slate backdrops (`#0a0d14`, `#121722`) combined with high-contrast typography to reduce eye strain during extended work hours.
* **Neon Green Accents (`#00ea77`):** Vibrant accent colors used purposefully for positive cash flow metrics, actionable buttons, and live indicator lights.
* **Glassmorphism & Depth:** Soft frosted glass cards with subtle borders (`rgba(255,255,255,0.08)`), micro-shadows, and smooth transitions powered by Framer Motion.
* **Action-Oriented UX:** Key tasks (like recording a sale, creating a PO, or scanning a receipt) are accessible within 1-2 clicks from anywhere in the application.

---

## 🗺️ Future Roadmap

- [ ] **Fintech Credit Integration:** Working-capital loan application flow and automated eligibility assessments based on cash flow data.
- [ ] **E-Invoicing & E-Way Bill:** Direct GSTN integration for generating IRN and QR codes.
- [ ] **Automated GSTR Filing Exports:** Export standardized JSON payloads for direct submission on the GSTR portal.
- [ ] **UPI Payment Links & Reconciliation:** Generate embedded QR codes/payment links on invoices with instant auto-reconciliation.
- [ ] **Multi-User Access & Role Permissions:** Admin, Accountant, and Billing Staff roles with granular access controls.

---

## 🤝 Contributing

Contributions are welcome! If you'd like to improve UdyamMitra, please follow these steps:

1. Fork the Repository.
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`).
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`).
4. Push to the Branch (`git push origin feature/AmazingFeature`).
5. Open a Pull Request.

---

## 📄 License

Distributed under the **MIT License**. See `LICENSE` for more information.

---

<div align="center">
  <sub>Built with ❤️ for Indian MSMEs & Small Businesses</sub>
</div>
