import type { User } from 'firebase/auth';
import { collection, doc, getDocsFromServer, query, runTransaction, where, type Firestore } from 'firebase/firestore';
import type { Business, BusinessMember, UserProfile } from '@/types';
import type { ClinicSettings } from '@/types/clinic';
import { OWNER_PERMISSIONS } from '@/types/team';

export interface InitialWorkspaceInput {
  businessName: string;
  industry: string;
  gstin: string;
  adminName: string;
  phone: string;
}

type SetupAccount = Pick<User, 'uid' | 'email'>;
const clinicIndustries = new Set(['clinic', 'hospital', 'healthcare', 'polyclinic', 'pharmacy']);

export async function completeInitialWorkspace(
  db: Firestore,
  user: SetupAccount,
  input: InitialWorkspaceInput,
) {
  const name = input.adminName.trim();
  const phone = input.phone.trim();
  const businessName = input.businessName.trim();
  const industry = input.industry.trim().toLowerCase();
  const email = user.email;
  if (!email || !name || !phone || !businessName || !industry) {
    throw new Error('Provide your business and contact details to complete setup.');
  }

  const businesses = collection(db, 'businesses');
  const profileRef = doc(db, 'users', user.uid);
  const owned = await getDocsFromServer(query(businesses, where('ownerId', '==', user.uid)));
  const newBusinessRef = doc(businesses);
  const now = new Date();
  const createdAt = now.toISOString();

  return runTransaction(db, async (transaction) => {
    const profile = (await transaction.get(profileRef)).data() as UserProfile | undefined;
    // The profile read serializes setup across tabs, including retries after a lost response.
    if (profile?.currentBusinessId && profile.onboardingCompleted !== false) {
      return { businessId: profile.currentBusinessId, completedNow: false };
    }

    const recovery = owned.docs.find(({ id }) => id === profile?.currentBusinessId) ?? owned.docs[0];
    const businessRef = recovery?.ref ?? newBusinessRef;
    const memberRef = doc(businessRef, 'members', user.uid);
    const clinicRef = doc(businessRef, 'clinic_settings', 'general');
    const savedBusiness = recovery
      ? (await transaction.get(businessRef)).data() as Business | undefined
      : undefined;
    if (recovery && savedBusiness?.ownerId !== user.uid) {
      throw new Error('The existing workspace could not be recovered. Refresh and try again.');
    }
    const business: Omit<Business, 'id'> = savedBusiness ?? {
      name: businessName, industry, gstin: input.gstin.trim().toUpperCase(),
      phone, email, address: '', upiId: '', ownerId: user.uid, createdAt,
    };
    const isClinic = clinicIndustries.has(business.industry?.trim().toLowerCase() ?? '');
    const existingMember = recovery ? await transaction.get(memberRef) : null;
    const existingClinic = recovery && isClinic ? await transaction.get(clinicRef) : null;

    if (!recovery) transaction.set(businessRef, business);
    if (!existingMember?.exists()) {
      const member: BusinessMember = {
        uid: user.uid, email: email.trim().toLowerCase(), displayName: name,
        role: 'owner', permissions: OWNER_PERMISSIONS, status: 'active',
        invitedBy: 'system', createdAt, updatedAt: createdAt,
      };
      transaction.set(memberRef, member);
    }
    if (isClinic && !existingClinic?.exists()) {
      const settings: ClinicSettings = {
        clinicName: business.name, doctorInCharge: name,
        tagline: '', regNumber: '', address: business.address ?? '',
        phone: business.phone || phone, email: business.email || email,
        gstin: business.gstin ?? '', billPrefix: 'CLN', defaultTaxRate: 0, upiId: business.upiId ?? '',
        termsAndConditions: '1. Please retain this bill for all insurance and tax purposes.\n2. Consultations valid for 7 days for review without extra fees.\n3. Pharmacy goods once sold cannot be returned without original batch seal.',
        activeRole: 'Owner/Admin',
      };
      transaction.set(clinicRef, settings);
    }
    const linked = new Map((profile?.businesses ?? []).map((entry) => [entry.businessId, entry]));
    for (const ownedBusiness of [...owned.docs, businessRef]) {
      linked.set(ownedBusiness.id, { businessId: ownedBusiness.id, role: 'owner' });
    }
    const completed: UserProfile = {
      id: user.uid, name, email, phone, currentBusinessId: businessRef.id,
      businesses: [...linked.values()], plan: profile?.plan ?? 'free',
      trialExpiresAt: profile?.trialExpiresAt ?? now.getTime() + 30 * 86_400_000,
      onboardingCompleted: true,
    };
    transaction.set(profileRef, completed, { merge: true });
    return { businessId: businessRef.id, completedNow: true };
  });
}
