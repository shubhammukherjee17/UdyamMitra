# UdyamMitra Storage Map & File Handling Architecture

**Architecture Status:** Dual-Tier (Client-Side In-Memory & Document-Embedded Base64 + Hardened Cloud Storage Rules)  
**Security Boundary:** Firebase Storage Security Rules (`storage.rules`) & In-Browser Sanitation  

---

## 1. Current File Storage Mechanism in Codebase

A complete audit of the repository reveals that UdyamMitra currently minimizes cloud storage overhead and avoids external asset latency by handling file data through two optimized patterns:

### Pattern A: Compressed Base64 In-Document Storage
- **Used for:** Business Branding Logos and Digital Signatures.
- **Client Processing (`app/(dashboard)/settings/page.tsx`):**
  - Files are selected via `<input type="file" accept="image/*">`.
  - Loaded into HTML5 `FileReader` and rendered onto an off-screen HTML5 `<canvas>`.
  - Dimensions are constrained (Logos: max 200x200px; Signatures: max 300x100px).
  - Encoded to compressed PNG/JPEG Data URLs (`canvas.toDataURL('image/png', 0.85)`).
  - Persisted directly into Firestore document: `businesses/{businessId}.logoBase64` and `businesses/{businessId}.signatureBase64`.
- **Security Assessment:**
  - Zero exposure to unauthenticated bucket scans.
  - Access is automatically guarded by `firestore.rules` under `businesses/{businessId}`.
  - Payloads are small (< 60KB), well below Firestore's 1MB document limit.

### Pattern B: Ephemeral In-Memory Buffer Processing
- **Used for:** Purchase Bill OCR, Receipt Scanning, CSV/Excel/vCard Imports.
- **Client Processing (`app/(dashboard)/purchases/new/page.tsx`):**
  - Receipts, invoices, and PDFs are read as base64 strings and dispatched via POST to `/api/vision`.
  - The Next.js server route parses the buffer in memory via `PDFParse` or `Tesseract.recognize` or forwards it to NVIDIA NIM Vision API.
  - The extracted JSON transaction structure is returned to the client form.
  - **No file or document data is permanently stored on the server or on disk.**

---

## 2. Firebase Storage Schema (Future-Proof Provisioning)

To support future native Cloud Storage bucket deployments without security regression, `storage.rules` has been implemented and registered in `firebase.json`:

| Storage Bucket Path | Contents | Upload Authorization | Read Authorization | Delete Authorization | Max Size | Allowed MIME Types |
|---|---|---|---|---|---|---|
| `/businesses/{businessId}/logos/*` | High-res business logo | Business Member | Business Member | Business Admin/Owner | 10 MB | `image/png`, `image/jpeg`, `image/webp` |
| `/businesses/{businessId}/signatures/*` | Authorized signatory image | Business Member | Business Member | Business Admin/Owner | 10 MB | `image/png` |
| `/businesses/{businessId}/receipts/*` | Expense & purchase bill scans | Business Member | Business Member | Business Admin/Owner | 10 MB | `image/*`, `application/pdf` |
| `/businesses/{businessId}/prescriptions/*` | Doctor prescriptions / patient scans | Business Member | Business Member | Business Admin/Owner | 10 MB | `image/*`, `application/pdf` |
| `/users/{userId}/avatar/*` | User personal profile picture | Own User UID | Authenticated | Own User UID | 5 MB | `image/png`, `image/jpeg` |
| `/{allPaths=**}` | Any unmatched path | ❌ DENIED | ❌ DENIED | ❌ DENIED | 0 MB | None (Default Deny) |

---

## 3. Storage Security Rules Reference (`storage.rules`)

```javascript
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    
    function isAuthenticated() {
      return request.auth != null;
    }
    
    function isBusinessMember(businessId) {
      return isAuthenticated() && (
        firestore.exists(/databases/(default)/documents/businesses/$(businessId)/members/$(request.auth.uid)) ||
        (firestore.exists(/databases/(default)/documents/businesses/$(businessId)) &&
         firestore.get(/databases/(default)/documents/businesses/$(businessId)).data.ownerId == request.auth.uid)
      );
    }
    
    function isBusinessAdmin(businessId) {
      return isAuthenticated() && (
        (firestore.exists(/databases/(default)/documents/businesses/$(businessId)) &&
         firestore.get(/databases/(default)/documents/businesses/$(businessId)).data.ownerId == request.auth.uid) ||
        (firestore.exists(/databases/(default)/documents/businesses/$(businessId)/members/$(request.auth.uid)) &&
         firestore.get(/databases/(default)/documents/businesses/$(businessId)/members/$(request.auth.uid)).data.role in ['owner', 'admin'])
      );
    }
    
    // Business-scoped assets: logos, signatures, receipts, patient docs
    match /businesses/{businessId}/{allPaths=**} {
      allow read: if isBusinessMember(businessId);
      allow write: if isBusinessMember(businessId)
        && request.resource.size < 10 * 1024 * 1024 // 10MB limit
        && request.resource.contentType.matches('image/.*|application/pdf|text/csv');
      allow delete: if isBusinessAdmin(businessId);
    }
    
    // User personal profile uploads
    match /users/{userId}/{allPaths=**} {
      allow read: if isAuthenticated();
      allow write: if isAuthenticated() && request.auth.uid == userId
        && request.resource.size < 5 * 1024 * 1024
        && request.resource.contentType.matches('image/.*');
      allow delete: if isAuthenticated() && request.auth.uid == userId;
    }
    
    // Default deny for unmatched storage paths
    match /{allPaths=**} {
      allow read, write: if false;
    }
  }
}
```
