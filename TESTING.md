# UdyamMitra Team Access & RBAC Testing Guide

This document details both the automated Firestore Security Rules test suite and the manual QA verification checklist for team access, invitations, and role-based permissions in UdyamMitra.

---

## 1. Automated Security Rules Testing

### 1.1 Live Firebase Emulator Test Suite
The security rules test suite runs against the official Firebase Firestore emulator using `@firebase/rules-unit-testing` and Node's native test runner (`node:test`).

```bash
# Run all emulator-based Firestore rules unit tests
npm run test:rules
```

Or run directly via `npx`:
```bash
npx firebase-tools emulators:exec --only firestore "node --test tests/firestore-rules/team-access.test.mjs"
```

#### What is covered in `tests/firestore-rules/team-access.test.mjs`:
- ✅ **Owner Privileges**: Owner can create, update, and delete member documents; non-owner manager or staff cannot.
- ✅ **Read-Only Enforcement**: A member with `sales: 'view'` can read invoices but write attempts are rejected with `PERMISSION_DENIED`.
- ✅ **Default-Deny**: A member with `sales: 'none'` gets `PERMISSION_DENIED` on both read and write attempts.
- ✅ **Settings Boundary**: A `manager` role cannot edit settings (cannot invite, modify, or remove other members).
- ✅ **Owner Immutability Defense**: An owner cannot be removed or demoted via their own `members` doc, nor can any other member demote them.
- ✅ **Revocation Immediacy**: When a member document has `status: 'revoked'`, all read and write permissions across all business subcollections are immediately denied.

### 1.2 Fast In-Memory CI Test Suite
An in-memory simulation engine executes in milliseconds without requiring the Firebase emulator to start:

```bash
# Run fast in-memory security rules test suite
npm test
```

---

## 2. Manual QA Verification Checklist

Follow this checklist using two different browser sessions (e.g., standard browser window for the **Owner** and an incognito / secondary profile for the **Employee**).

### Pre-requisites:
- Business vault created with an authenticated owner user.
- A secondary Google or email account for the employee.

---

### Verification Steps

- [ ] **Step 1: Owner Invites an Employee**
  1. Log in as the Business Owner.
  2. Navigate to **Settings** → click **Manage Team & Roles** (or direct URL: `/settings/team`).
  3. Click **Add Employee**.
  4. Enter the employee's email (e.g. `employee@example.com`).
  5. Select role: **Billing Executive**.
  6. Verify the permission matrix preview shows:
     - Sales: `EDIT`
     - Inventory: `VIEW`
     - Parties: `EDIT`
     - Purchases, Banking, Expenses, Clinic, Reports, Settings: `NONE`
  7. Click **Send Invitation**.
  8. Verify the email appears in the **Pending Invitations** section with status `Pending Sign-In`.

- [ ] **Step 2: Employee Signs In & Auto-Claims Membership**
  1. In a separate / incognito browser window, navigate to `/login` or `/signup`.
  2. Sign in with the invited email address (`employee@example.com`).
  3. Notice that `useAuth` automatically discovers the pending invite in `collectionGroup('invites')`, creates their active `members` record, and switches their active vault to the owner's business.
  4. Confirm that only permitted navigation items are visible:
     - **Visible**: Home, Sales, Parties, Items (Inventory in read-only).
     - **Hidden**: Purchases, Orders, Expenses, Clinic Workspace, Reports, Banking, Settings.

- [ ] **Step 3: Route-Level Access Guard Enforcement**
  1. In the employee's browser, manually paste restricted URLs into the address bar:
     - Direct visit to `/purchases`
     - Direct visit to `/banking`
     - Direct visit to `/settings/team`
  2. Confirm that each restricted route displays the **Access Restricted / Permission Denied** screen with:
     - "Your current role (Billing Executive) does not have view permissions to access this module."
     - "Return to Dashboard" action button.
  3. Confirm the page does not crash, flash blank, or expose raw data.

- [ ] **Step 4: Database-Level Rule Enforcement (Devtools Test)**
  1. In the employee's browser, open Developer Tools Console (`F12`).
  2. Attempt a raw Firestore write to a restricted collection:
     ```js
     // Paste in browser console
     const { getFirestore, doc, setDoc } = await import('firebase/firestore');
     const db = getFirestore();
     await setDoc(doc(db, 'businesses/YOUR_BUSINESS_ID/purchases/hack1'), { amount: 10000 });
     ```
  3. Confirm that Firestore rejects the write with:
     `FirebaseError: Missing or insufficient permissions.`
  4. This proves that security is enforced by database rules, not just by hiding UI elements.

- [ ] **Step 5: Real-Time Role Elevation**
  1. Return to the Owner's browser window at `/settings/team`.
  2. In the team roster, find the employee and click **Edit Role**.
  3. Change the role from **Billing Executive** to **Manager**.
  4. Click **Save Role Changes**.
  5. Look at the employee's browser window:
     - The real-time snapshot listener propagates the change immediately without requiring a full page refresh.
     - Nav items (Purchases, Expenses, Banking) become visible.

- [ ] **Step 6: Real-Time Access Revocation**
  1. In the Owner's browser at `/settings/team`, click the **Revoke** button next to the employee.
  2. Notice the employee's badge changes to `Access Revoked`.
  3. In the employee's browser, observe that their active permissions are cleared in real time.
  4. Any subsequent read or write request from the employee is rejected by Firestore security rules.
  5. In the Owner's browser, click **Restore** to reactivate their access.

- [ ] **Step 7: Owner Protection & Immutability**
  1. In `/settings/team`, verify the Owner's row:
     - Badge says `Vault Owner` and `Protected Root Account`.
     - "Edit Role", "Revoke", and "Delete" buttons are disabled/absent for the owner.
  2. Even if a malicious request attempts to update or delete `businesses/{id}/members/{ownerUid}`, Firestore Security Rules enforce `memberId != request.auth.uid` and `memberId != ownerId`, blocking any owner demotion or deletion.

- [ ] **Step 8: Single-Owner Business Backward Compatibility**
  1. Log into an older or newly created business account with no `members` subcollection.
  2. Confirm the owner retains 100% full access to Sales, Purchases, Inventory, Banking, and Settings without errors.
