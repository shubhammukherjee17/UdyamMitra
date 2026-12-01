# UdyamMitra Permissions & Access Control Matrix

**Security Standard:** Principle of Least Privilege (PoLP)  
**Authoritative Source:** Cloud Firestore Security Rules (`firestore.rules`)  
**Enforcement Boundary:** Database Security Boundary (`service cloud.firestore`)  

---

## 1. Role Definitions

### 1. Owner (`owner`)
- The original creator or legal proprietor of the business tenant.
- Designated in `businesses/{businessId}.ownerId` and `businesses/{businessId}/members/{uid}` with `role: 'owner'`.
- **Privileges:** Unrestricted authority over all financial, operational, and clinical records. Sole role permitted to delete the business tenant or bank accounts. Has exclusive authority to promote members to the `owner` role.

### 2. Admin (`admin`)
- Operations manager, clinical superintendent, senior accountant, or branch manager.
- Designated in `businesses/{businessId}/members/{uid}` with `role: 'admin'`.
- **Privileges:** Full read, create, and update rights across all financial and clinical records. Can invite staff/admin members, configure clinic settings, tariffs, and delete records (except bank accounts and the business itself). Cannot reassign `ownerId` or remove the business owner.

### 3. Staff (`staff`)
- Sales clerk, cashier, receptionist, nurse, or billing staff.
- Designated in `businesses/{businessId}/members/{uid}` with `role: 'staff'`.
- **Privileges:** Operational day-to-day data entry: create and update invoices, bills, inventory items, patient intake, and expenses. **Explicitly DENIED delete permissions** on transactions, clinical records, inventory, and accounts. Cannot modify clinic tariffs, doctor commission settings, or manage team members.

### 4. Other / External User (`other`)
- Authenticated Firebase user with no membership record in `businesses/{businessId}/members/{uid}` and not matching `ownerId`.
- **Privileges:** Zero access. Completely blocked by default-deny Firestore rules.

---

## 2. Granular Permissions Matrix

| Collection / Resource | Owner | Admin | Staff | Other User | Enforcement Mechanism |
|---|:---:|:---:|:---:|:---:|---|
| **Business Root (`businesses/{id}`)** |
| • Read metadata | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Update details | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` + immutable `ownerId` |
| • Delete business | ✅ | ❌ | ❌ | ❌ | `isBusinessOwner()` |
| **Team Management (`members/{uid}`)** |
| • View roster | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Add Staff/Admin | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| • Add Owner | ✅ | ❌ | ❌ | ❌ | `isBusinessOwner()` |
| • Remove Staff/Admin | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| • Remove Owner | ❌ | ❌ | ❌ | ❌ | Blocked in rules (`memberId != ownerId`) |
| **Financial Ledger (`transactions`)** |
| • Read invoices/orders | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Create/Update transactions | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Delete transactions | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| **Master Data (`parties`, `items`, `godowns`)** |
| • Read / Search | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Add / Modify items & parties | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Delete master records | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| **Banking & Cash (`bank_accounts`)** |
| • View accounts & balances | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Add / Edit accounts | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Delete bank account | ✅ | ❌ | ❌ | ❌ | `isBusinessOwner()` |
| **Clinical Records (`clinic_bills`, `clinic_patients`)** |
| • Read patient bills & PHI | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Intake patient / Record bill | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Delete patient or bill | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| **Doctor Directory & Tariffs (`clinic_doctors`, `clinic_services`)** |
| • Read services & tariffs | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Create/Edit doctor payouts | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| • Delete service / doctor | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| **Pharmacy & Clinical Stock (`clinic_inventory`, `clinic_purchases`)** |
| • Read medicines & batches | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Dispense / Receive stock | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Delete inventory item | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| **Clinical Audit Logs (`clinic_audits`)** |
| • Read audit trail | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Append audit event | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Modify / Tamper audit record | ❌ | ❌ | ❌ | ❌ | `allow update: if false;` |
| • Delete audit record | ❌ | ❌ | ❌ | ❌ | `allow delete: if false;` |
| **Clinic Configuration (`clinic_settings`)** |
| • Read clinic header/Rx terms | ✅ | ✅ | ✅ | ❌ | `isBusinessMember()` |
| • Update clinic branding/tax | ✅ | ✅ | ❌ | ❌ | `isBusinessAdmin()` |
| **Report Snapshots (`report_snapshots`)** |
| • Read or list private snapshots | ✅ | With reports access | With reports access | ❌ | `hasPermission(businessId, 'reports', 'view')` |
| • Save a private snapshot | ✅ | With reports access | With reports access | ❌ | Reports access and the caller's own creator ID |
| • Modify saved report content | ❌ | ❌ | ❌ | ❌ | Content is immutable |
| • Publish, revoke, or delete | ✅ | ❌ | ❌ | ❌ | `isBusinessOwner(businessId)` |
| **Public Report Links (`report_share_links`)** |
| • Open an active link | With link | With link | With link | With link | Direct read of the link that the saved snapshot currently references |
| • List public links | ❌ | ❌ | ❌ | ❌ | Collection listing is denied |

Existing snapshots remain available privately. Previous URLs that use a snapshot ID expire under this policy. An owner can open the saved snapshot and enable a fresh public link. Revoking a link or deleting the snapshot clears the public record in the same transaction.

---

## 3. Privilege Escalation Defenses

1. **Staff to Admin Escalation:**
   - Staff cannot write to `businesses/{id}/members/*`. Only admins and owners satisfy `isBusinessAdmin()`.
2. **Admin to Owner Escalation:**
   - Admins can invite staff and admins, but attempting to set `role: 'owner'` requires `isBusinessOwner()`.
3. **Owner Removal Defense:**
   - Deleting a member document checks `memberId != get(...).data.ownerId`. The owner document cannot be deleted by an admin.
4. **Ownership Theft Defense:**
   - Updating `businesses/{businessId}` enforces `request.resource.data.ownerId == resource.data.ownerId`. Even an admin cannot re-point ownership of the business vault to their own UID.
