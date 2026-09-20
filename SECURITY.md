# UdyamMitra Security Policy & Architecture

## Security Philosophy
UdyamMitra is built on the principle of **Defense-in-Depth**. Because it handles proprietary financial ledgers, tax obligations (GST), and sensitive Patient Health Information (PHI), security controls are applied at multiple independent layers:
1. **Network & Transport Layer:** Strict Transport Security (HSTS), MIME Sniffing protection, Clickjacking denial (`DENY`), and Content Security policies.
2. **Identity & Authentication Layer:** Firebase Authentication with Google SSO & Email/Password, profile initialization validation, and session auto-recovery.
3. **Database & Authorization Layer:** Cloud Firestore Security Rules v2 enforcing multi-tenant isolation, immutable audit trails, and Role-Based Access Control (RBAC).
4. **Application Logic Layer:** Zero trust in client parameters, ephemeral in-memory processing of OCR uploads, and dual-layer AI query execution.

---

## 1. Multi-Tenant Isolation Model

Tenant isolation is strictly maintained at the security rules boundary. Even if an authenticated user manipulates:
- The URL path (e.g. `/sales/[id]`, `/clinic/billing`)
- Zustand store state (`currentBusinessId`)
- LocalStorage or cookies
- Raw Firestore queries via browser console / Firebase SDK

The Firestore rules enforce that all reads and writes to `businesses/{businessId}/*` are permitted **only if**:
```javascript
exists(/databases/$(database)/documents/businesses/$(businessId)/members/$(request.auth.uid))
```
OR the caller is the verified creator:
```javascript
get(/databases/$(database)/documents/businesses/$(businessId)).data.ownerId == request.auth.uid
```
Cross-business data leakage is structurally impossible at the database engine level.

---

## 2. Environment Variables & Secret Hygiene

Secrets must never be committed to source code or bundled into client-side JavaScript.

### Variable Classification

| Environment Variable | Target | Visibility | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Client & Server | Public | Firebase Project Identification |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Client & Server | Public | Firebase Auth Redirection Domain |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Client & Server | Public | Google Cloud Project ID |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Client & Server | Public | Storage Bucket Reference |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Client & Server | Public | Client Web App ID |
| `NVIDIA_API_KEY` | Server-Only | Confidential | NVIDIA NIM Multi-Modal AI API Token |
| `GEMINI_API_KEY` | Server-Only | Confidential | Google Gemini Multi-Modal Fallback |

### Secret Management Rules
- All `NEXT_PUBLIC_` prefixes on confidential AI keys (such as `NEXT_PUBLIC_NVIDIA_API_KEY`) are **strictly prohibited**.
- API routes on the server (`app/api/*`) read secrets via `getAIApiKey()`, which retrieves server-side environment variables and refuses to fall back to hardcoded strings.

---

## 3. Production Security Headers

Configured via `next.config.ts`:
- `X-Frame-Options: DENY`: Prevents Clickjacking attacks by forbidding iframe embedding.
- `X-Content-Type-Options: nosniff`: Prevents MIME-confusion attacks on user-uploaded assets.
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`: Enforces modern TLS/HTTPS.
- `Referrer-Policy: origin-when-cross-origin`: Prevents leakage of full URL paths containing internal business IDs.
- `X-XSS-Protection: 1; mode=block`: Legacy filter protection for legacy browser agents.

---

## 4. Reporting a Security Vulnerability

If you discover a potential vulnerability in UdyamMitra:
1. Please do **not** open a public issue.
2. Email the development team at `security@udyammitra.in` with detailed replication steps, proof-of-concept, and expected vs actual behavior.
3. Vulnerabilities will be acknowledged within 24 hours, and patched in production within 72 hours.
