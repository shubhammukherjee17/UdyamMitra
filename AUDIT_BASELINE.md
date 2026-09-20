# UdyamMitra Production-Readiness Audit Baseline

**Document Version:** 1.0.0  
**Repository:** Local Private Repository (`UdyamMitra`)  
**Audit Date:** September 2026  
**Auditor Role:** Senior Staff Software Engineer, AppSec Engineer, Firebase & Next.js Architect  

---

## 1. Architecture Overview
UdyamMitra is a cloud-native, multi-tenant enterprise resource planning (ERP), financial ledger, and healthcare management system designed specifically for Indian Micro, Small, and Medium Enterprises (MSMEs), shopkeepers, distributors, and private outpatient/inpatient clinics.

### Technology Stack
- **Frontend Framework:** Next.js 16.1.6 (App Router, Turbopack, React 19.2.3, TypeScript 5)
- **Styling & Components:** Tailwind CSS v4, Lucide React, Framer Motion, GSAP, NumberFlow
- **State Management:** Zustand v5 (lightweight modular stores) + React Context for Session Management
- **Persistence & Cloud Backend:** Firebase v12.9.0 (Cloud Firestore, Firebase Authentication)
- **Document & Media Processing:** `pdf-parse`, `tesseract.js`, `jspdf`, `jspdf-autotable`, `xlsx`, `papaparse`
- **AI Intelligence:** NVIDIA NIM REST APIs (`meta/llama-3.2-11b-vision-instruct`, `nvidia/nemotron-3.5-lightning-30b-a3b`, `nvidia/neva-22b`) + Deterministic Local Chat Rule Engine

---

## 2. Authentication Architecture
- **Provider Layer:** Firebase Authentication (`getAuth()`). Supports Email/Password registration & Google SSO (`GoogleAuthProvider`, `signInWithPopup`).
- **Profile Synchronization:**
  - Upon signup, a user record is generated at `users/{userId}` containing `id`, `name`, `email`, `phone`, `currentBusinessId`, `businesses[]`, `plan`, `trialExpiresAt`, and `onboardingCompleted`.
  - The frontend auth lifecycle is governed by `hooks/useAuth.tsx` via `onAuthStateChanged()`.
  - Self-healing bootstrap: When a user authenticates, if they are the designated `ownerId` of the business, a member record `businesses/{businessId}/members/{uid}` is automatically verified and maintained.

---

## 3. Authorization Architecture
- **Tenant Vault Model:** All operational, financial, and clinical sub-resources are anchored under a business vault: `businesses/{businessId}/*`.
- **Authoritative Membership Source:**
  - `businesses/{businessId}/members/{memberId}` where fields include `role: 'owner' | 'admin' | 'staff'` and `joinedAt`.
  - Secondary verification: `businesses/{businessId}.ownerId` guarantees root ownership authority.
- **Client Cache:** `users/{userId}.businesses[]` provides fast, low-latency UI business switching without extra collection queries.

---

## 4. Business & Tenant Architecture
- Multi-business support allows a single user account (`users/{uid}`) to belong to multiple businesses with different roles.
- The active business is stored in `profile.currentBusinessId` and broadcast to all Zustand stores (`useTransactionStore`, `useMasterDataStore`, `useExpenseStore`, `useBankStore`, `useClinicStore`, `useReportStore`).
- Switching businesses triggers state purge and re-hydration of stores for the target `businessId`.

---

## 5. Firestore Collection Map

| Collection Path | Scope | Purpose | Read Access | Write Access |
|---|---|---|---|---|
| `/users/{userId}` | Root (User) | Account profile, trial, business list | Own UID | Own UID (deletion denied) |
| `/businesses/{businessId}` | Root (Tenant) | Business metadata, GSTIN, branding | Members | Admin/Owner (ownerId immutable) |
| `/businesses/{id}/members/{uid}` | Tenant Sub | Authoritative access control list & roles | Members | Admin/Owner |
| `/businesses/{id}/transactions/{txId}` | Tenant Sub | Invoices, sales, purchases, estimates | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/parties/{partyId}` | Tenant Sub | Customers, suppliers, vendors | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/items/{itemId}` | Tenant Sub | Inventory items, SKUs, pricing | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/godowns/{godownId}` | Tenant Sub | Warehouses and storage locations | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/stock_transfers/{id}` | Tenant Sub | Warehouse inventory transfers | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/stock_adjustments/{id}`| Tenant Sub | Physical audit adjustments & write-offs | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/expenses/{expId}` | Tenant Sub | Operational expenses | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/expenseCategories/{id}`| Tenant Sub | Custom expense categories | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/bank_accounts/{accId}` | Tenant Sub | Bank and cash balance accounts | Members | Create/Update: Members; Delete: Owner Only |
| `/businesses/{id}/clinic_bills/{billId}` | Tenant Sub | Patient billing invoices, OPD/IPD | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/clinic_patients/{id}` | Tenant Sub | Sensitive Patient Health Information (PHI)| Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/clinic_doctors/{docId}` | Tenant Sub | Doctor directory & commission tariffs | Members | Admin/Owner |
| `/businesses/{id}/clinic_services/{svcId}`| Tenant Sub | Service tariff book (consultations, lab) | Members | Admin/Owner |
| `/businesses/{id}/clinic_inventory/{id}` | Tenant Sub | Clinical pharmacy batches & expiry | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/clinic_suppliers/{id}` | Tenant Sub | Medical pharmaceutical vendors | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/clinic_expenses/{id}` | Tenant Sub | Clinical overhead expenses | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/clinic_purchases/{id}`| Tenant Sub | Medical purchase bills & stock receipts | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/clinic_payments/{id}` | Tenant Sub | Patient payments & settlements | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/clinic_stock_adjustments/{id}`| Tenant Sub | Expired/damaged medicine adjustments | Members | Create/Update: Members; Delete: Admin/Owner |
| `/businesses/{id}/clinic_audits/{auditId}`| Tenant Sub | Immutable clinical audit trail | Members | Create: Members; Update/Delete: DENIED |
| `/businesses/{id}/clinic_settings/{id}` | Tenant Sub | Clinic header, Rx terms, branding | Members | Admin/Owner |
| `/report_snapshots/{snapshotId}` | Root (Public/Tenant) | Immutable exported financial reports | Public Read | Create: Members; Update: DENIED; Delete: Admin/Owner |

---

## 6. Storage Path Map
- **Current Runtime Implementation:** Firebase Storage SDK is **not** imported at runtime in the frontend code.
- **Image & Document Storage:**
  - Company Logos & Signatures: Downscaled using HTML5 `<canvas>` (max 300x100px) and stored as base64 strings directly in `businesses/{businessId}` document (`logoBase64`, `signatureBase64`).
  - Invoice OCR & Receipts: Uploaded via file inputs, read into memory buffers via `FileReader`, and posted ephemerally to `/api/vision` without cloud persistence.
  - Exported Reports / Contact Sync: Generated client-side into `.pdf`, `.csv`, `.xlsx`, and `.vcf` formats via `jspdf`, `xlsx`, and custom vCard formatters.
- **Future Storage Provisioning:** Standardized `storage.rules` has been created and registered in `firebase.json` with tenant isolation: `/businesses/{businessId}/**` and `/users/{userId}/**` with 10MB limits and MIME type enforcement.

---

## 7. API Route Map

| Route | Methods | Input Parameters | Security & Guards | Upstream Service |
|---|---|---|---|---|
| `/api/ai/extract-transaction` | POST | `{ text, businessId }` | Validates `businessId`, checks `apiKey`, structured schema | NVIDIA NIM (`meta/llama-3.2-11b-vision-instruct`) |
| `/api/ai/financial-intelligence` | POST | `{ transactions, businessId }` | Validates `businessId`, checks array type & `apiKey` | NVIDIA NIM (`nvidia/nemotron-3.5-lightning-30b-a3b`) |
| `/api/chat` | POST | `{ message, context, history, businessId }` | 1st: Local engine (<5ms), 2nd: Remote NIM with timeout | NVIDIA NIM or Local Rule Engine |
| `/api/tax-assistant` | POST | `{ message, context, history, businessId }` | Validates `businessId`, checks `apiKey` | NVIDIA NIM (`nvidia/nemotron-3.5-lightning-30b-a3b`) |
| `/api/vision` | POST | `{ fileBase64, imageBase64, mode }` | Checks `apiKey`, validates dataUrl, handles PDF/CSV/OCR | NVIDIA NIM Multimodal + Tesseract.js fallback |

---

## 8. AI Integration Map
- **Dual-Engine Design:**
  - **Tier 1 (Deterministic Local Engine):** `lib/ai/localChatEngine.ts` processes financial queries (receivables, payables, stock alerts, payment reminders, GST rates) directly from in-memory structured context in < 5ms with zero token cost and 100% accuracy.
  - **Tier 2 (NVIDIA NIM Cloud Engine):** Remote multimodal vision and LLM parsing for unstructured document OCR and open-ended business reasoning.
- **Secret Hygiene:** `lib/ai/config.ts` securely resolves `process.env.NVIDIA_API_KEY` on the server. Hardcoded fallback keys have been completely removed.

---

## 9. Baseline Vulnerability Assessment

### CONFIRMED Vulnerabilities
1. **Critical:** Hardcoded NVIDIA API key secret was present in `lib/ai/config.ts` and test scripts (`test_vision.js`, `test_nvidia_models.js`, etc.). *(STATUS: FIXED)*
2. **Critical:** Insecure `firestore.rules` contained wildcard open rule `allow read, write: if request.auth != null;` allowing any logged-in user to read/modify any other business's data. *(STATUS: FIXED)*
3. **Critical:** Missing Firestore rule for root `/report_snapshots/{snapshotId}`, which caused report sharing to break under strict rules. *(STATUS: FIXED)*
4. **High:** Unrestricted deletion in subcollections permitted staff members to delete transactions, patient records, and bank accounts. *(STATUS: FIXED)*
5. **High:** Potential ownership hijacking: `businesses/{businessId}` update rules did not enforce `request.resource.data.ownerId == resource.data.ownerId`. *(STATUS: FIXED)*
6. **Medium:** React compiler impurity error in `hooks/useAuth.tsx` due to `Date.now()` evaluation during component render. *(STATUS: FIXED)*
7. **Medium:** Missing HTTP security headers in `next.config.ts` (Clickjacking, MIME sniffing, HSTS). *(STATUS: FIXED)*

### POTENTIAL / REQUIRES VERIFICATION
1. **Firebase Admin SDK Server Verification:** Next.js API routes currently inspect `businessId` in the body but do not verify Firebase ID tokens via `firebase-admin` (since Firebase Admin is not yet configured with a service account in the local environment).
2. **Rate Limiting:** Remote AI routes do not have a Redis/Upstash token bucket rate limiter; excessive client requests could exhaust NVIDIA API quotas.
