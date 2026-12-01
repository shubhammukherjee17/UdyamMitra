# UdyamMitra Testing Guide

## 1. Local test workflow

Use Node.js 24, npm, and Java 17. Start from the repository root with port 8080 available. The first emulator run downloads Firebase CLI 14.27.0 and its Firestore emulator.

```bash
npm ci
npm run test:all
```

Run either part separately when diagnosing a failure.

```bash
npm test
npm run test:rules
```

`npm test` runs the top-level contact, clinic, chat, and security simulation suites. `npm run test:rules` uses the repository's Firestore rules via `@firebase/rules-unit-testing`.

The rules suite uses the demo project `demo-udyammitra-rbac-test` and requires a loopback emulator. It needs no Firebase credentials or `.env.local`. Each test resets and seeds only the demo project. The [fixtures](tests/fixtures/firestore.mjs) include an owner and staff permission variants, a separate business, and a clinic with an authorized staff member and synthetic patient data. The runner runs emulator test files sequentially to prevent one file from resetting another file's fixtures.

The emulator suite checks team roster permissions, owner protection, revocation, direct `sales` permissions, and cross-business and clinic isolation. It also tests the application's shared `transactions` collection with owner, sales-only, purchases-only, read-only, and revoked roles. The tests use the same transaction type groups as the app's Firestore queries and cover all six supported types.

### Report snapshot checks

The [report-sharing suite](tests/firestore-rules/report-sharing.test.mjs) checks private document reads and scoped lists, owner-only publishing, anonymous access by active link, and atomic revocation and deletion.

1. Save a snapshot in **Reports**. Open **Saved Reports** and verify the snapshot is private. A user with report access can open it there.
2. As the owner, enable and copy a public link. Open it in a signed-out browser. A legacy URL that uses the private snapshot ID should show **Report Not Found**.
3. Revoke the link and reload it in the signed-out browser. The private snapshot should still open for authorized users. Enable sharing again and check that the old URL stays unavailable.
4. Delete the shared snapshot. Verify that the new public URL and the private snapshot both become unavailable.

### Workspace isolation checks

1. Open a workspace with distinct invoices, contacts, and reports. Hold its reads in the test browser until after switching to a second workspace.
2. Release the first workspace's responses. Verify that the dashboard, lists, and search still show data from the second workspace only.
3. Sign out and sign in as a different test user in the same tab. Check Sales, search, and Clinic for that user's records.
4. In a separate session, revoke a staff member while they have a list open. Verify the list is removed, search omits the old data, and the staff member cannot reopen the restricted route.

### Firestore rules releases

When a checkpoint changes rules, run `npm run test:rules` and review the diff in [firestore.rules](firestore.rules). Publish that file in the Firebase Console under **Firestore Database → Rules**, or deploy it with the Firebase CLI after signing in and confirming the target project and any edits made in the console.

```bash
firebase deploy --only firestore:rules --project PROJECT_ID
```

[Firebase rules deployment guide](https://firebase.google.com/docs/rules/manage-deploy)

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

- [ ] **Step 4. Shared transaction permissions**
  Run `npm run test:rules` to verify the database boundary. For the signed-in check, open **Sales**, **Purchases**, and **Purchase Orders** using an owner, a sales-only member, a purchases-only member, and read-only members. Verify that the permitted lists show their documents, restricted routes display **Permission Denied**, and read-only members cannot open payment recording, bill import, or order creation. Revoke sales access while the sales list is open and confirm that the list is removed.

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
