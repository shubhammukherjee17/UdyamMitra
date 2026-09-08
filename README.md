# UdyamMitra

> A modern financial management platform for Indian MSMEs, distributors, wholesalers, and retailers.

UdyamMitra brings sales, credit management, inventory, purchasing, financial reporting, invoicing, and AI-powered business intelligence into one platform.

**Live:** https://udyammitra.vercel.app/

---

## Features

### Credit & Collections

* Credit ledger with customer outstanding balances
* Configurable credit limits and overdue controls
* Customer risk classification
* One-click WhatsApp payment reminders
* Invoice and payment history

### Inventory & Purchasing

* Multi-godown inventory management
* Purchase order lifecycle management
* Purchase order to invoice conversion
* Automatic stock updates
* Inventory damage, expiry, and loss tracking

### Sales & Invoicing

* Fast sales entry and invoice generation
* CGST, SGST, and IGST calculations
* Multiple GST rate support
* Real-time stock validation
* Automatic inventory deductions

### Financial Reporting

* Profit & Loss reporting
* GST liability calculations
* Customer and vendor outstanding reports
* Stock valuation
* Dead stock analysis
* Operating expense and inventory loss tracking
* PDF, Excel, and CSV exports
* Shareable report snapshots

### AI Intelligence

Powered by NVIDIA NIM, UdyamMitra includes:

* Context-aware business assistant
* Natural-language transaction entry
* Financial health analysis
* Business insights and recommendations
* Receipt scanning and OCR
* Automated extraction of vendor, tax, date, and line-item information

### Dashboard

* Revenue and expense trends
* Business performance metrics
* Product and margin analysis
* Credit customer insights
* Flexible date-range filtering

---

## Tech Stack

| Area            | Technology                   |
| --------------- | ---------------------------- |
| Framework       | Next.js 16 · App Router      |
| Frontend        | React 19 · TypeScript        |
| Styling         | Tailwind CSS 4               |
| State           | Zustand 5                    |
| Database & Auth | Firebase · Firestore         |
| AI              | NVIDIA NIM                   |
| Charts          | Recharts                     |
| Animation       | Framer Motion · GSAP · Lenis |
| Documents       | jsPDF · XLSX · PapaParse     |
| OCR             | Tesseract.js                 |

---

## Architecture

```mermaid
graph TD
    A[Next.js / React] --> B[Zustand]
    A --> C[Firebase]
    A --> D[Next.js API Routes]
    D --> E[NVIDIA NIM]
    D --> F[Tesseract OCR]
    A --> G[Export Engine]
```

---

## Project Structure

```text
UdyamMitra/
├── app/
│   ├── (dashboard)/
│   ├── api/
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── ui/
│   ├── dashboard/
│   ├── reports/
│   └── ai/
├── lib/
├── store/
├── types/
├── public/
└── features.md
```

---

## Getting Started

### Requirements

* Node.js 18+
* npm 9+ or Bun

### Installation

```bash
git clone https://github.com/your-username/UdyamMitra.git
cd UdyamMitra

npm install
```

Create `.env.local`:

```bash
cp .env.example .env.local
```

Start the development server:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

### Production

```bash
npm run build
npm run start
```

---

## Environment Variables

Add the following variables to `.env.local`:

| Variable                                   | Required | Purpose                        |
| ------------------------------------------ | :------: | ------------------------------ |
| `NEXT_PUBLIC_FIREBASE_API_KEY`             |    Yes   | Firebase API key               |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`         |    Yes   | Firebase authentication domain |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID`          |    Yes   | Firebase project ID            |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`      |    Yes   | Firebase storage bucket        |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` |    Yes   | Firebase messaging sender ID   |
| `NEXT_PUBLIC_FIREBASE_APP_ID`              |    Yes   | Firebase application ID        |
| `NVIDIA_API_KEY`                           |    Yes   | NVIDIA NIM API key             |

Never commit `.env.local` or expose server-side API keys.

---

## Design

UdyamMitra uses a dark, information-focused interface designed for frequent business operations.

The UI emphasizes:

* Clear financial hierarchy
* High-density but readable data views
* Consistent spacing and typography
* Fast access to common actions
* Subtle motion and interaction feedback
* Accessible contrast and visual states

---

## Roadmap

* [ ] Working-capital and credit integrations
* [ ] GST e-Invoicing and E-Way Bill integration
* [ ] GSTR filing exports
* [ ] UPI payment links and reconciliation
* [ ] Multi-user accounts and role-based permissions

---

## Contributing

Contributions are welcome.

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push the branch
5. Open a pull request

---

## License

UdyamMitra is distributed under the MIT License.

See `LICENSE` for details.

---

<p align="center">
  Built for Indian MSMEs and small businesses.
</p>
