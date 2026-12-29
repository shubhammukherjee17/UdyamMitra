'use client';
import { useState, useEffect, createContext, useContext, useMemo, useCallback, useRef } from 'react';
import { clearDraft } from '@/lib/sales/invoiceDraft';
import { onAuthStateChanged, User, signOut as firebaseSignOut } from 'firebase/auth';
import { isClinicIndustry } from '@/lib/workspace/clinicIndustry';
import { 
  collection, 
  collectionGroup, 
  query, 
  where, 
  getDocsFromServer,
  doc, 
  onSnapshot, 
  setDoc, 
  getDocFromServer,
  serverTimestamp,
  Timestamp,
  writeBatch
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/config';
import { getDocument, addDocument, updateDocument } from '@/lib/firebase/firestore';
import { 
  Business, 
  UserProfile, 
  BusinessRole, 
  ModulePermissions, 
  BusinessMember, 
  BusinessInvite, 
  OWNER_PERMISSIONS, 
  getDefaultPermissionsForRole, 
  hasPermissionLevel 
} from '@/types';
import { createRevision } from '@/lib/workspace/revision';

export interface NewBusinessInput {
  name: string;
  industry: string;
  gstin?: string;
  phone?: string;
  email?: string;
  address?: string;
  upiId?: string;
}

export interface UserBusinessItem {
  business: Business;
  role: BusinessRole;
  permissions: ModulePermissions;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  business: Business | null;
  loading: boolean;
  businessId: string | null;
  activeBusinessRole: BusinessRole | null;
  activePermissions: ModulePermissions | null;
  isOwner: boolean;
  canManageTeam: boolean;
  userBusinesses: UserBusinessItem[];
  memberships: BusinessMember[];
  isPremium: boolean;
  isClinic: boolean;
  logout: () => Promise<void>;
  updateCurrentBusiness: (businessId: string) => Promise<void>;
  updateBusinessIndustry: (industry: string) => Promise<void>;
  createNewBusiness: (data: NewBusinessInput) => Promise<string>;
  refreshProfile: () => Promise<void>;
  checkPermission: (module: keyof ModulePermissions, level?: 'view' | 'edit') => boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  business: null,
  loading: true,
  businessId: null,
  activeBusinessRole: null,
  activePermissions: null,
  isOwner: false,
  canManageTeam: false,
  userBusinesses: [],
  memberships: [],
  isPremium: false,
  isClinic: false,
  logout: async () => {},
  updateCurrentBusiness: async () => {},
  updateBusinessIndustry: async () => {},
  createNewBusiness: async () => '',
  refreshProfile: async () => {},
  checkPermission: () => false,
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);

  // RBAC states
  const [activeBusinessRole, setActiveBusinessRole] = useState<BusinessRole | null>(null);
  const [activePermissions, setActivePermissions] = useState<ModulePermissions | null>(null);
  const [userBusinesses, setUserBusinesses] = useState<UserBusinessItem[]>([]);
  const [memberships, setMemberships] = useState<BusinessMember[]>([]);
  const [requests] = useState(createRevision);
  const switching = useRef(false);
  const selectedBusinessId = useRef<string | null>(null);

  const selectBusiness = (next: Business | null) => {
    selectedBusinessId.current = next?.id ?? null;
    setBusiness(next);
  };

  const getActiveMember = async (businessId: string, uid: string) => {
    const member = await getDocument<BusinessMember>(`businesses/${businessId}/members`, uid);
    return member && (!member.status || member.status === 'active') ? member : null;
  };

  /**
   * Automatically process pending invites matching user's verified email.
   * Promotes invite to active member doc in businesses/{businessId}/members/{user.uid}
   */
  const processPendingInvites = async (firebaseUser: User, isCurrent: () => boolean) => {
    if (!firebaseUser.email || !firebaseUser.emailVerified) return;
    const normalizedEmail = firebaseUser.email.toLowerCase().trim();

    try {
      const invitesQuery = query(
        collectionGroup(db, 'invites'),
        where('email', '==', normalizedEmail),
        where('status', '==', 'pending')
      );
      const inviteSnaps = await getDocsFromServer(invitesQuery);
      for (const inviteDoc of inviteSnaps.docs) {
        if (!isCurrent()) return;
        const invite = inviteDoc.data() as BusinessInvite;
        const businessRef = inviteDoc.ref.parent.parent;
        if (!businessRef || inviteDoc.id !== normalizedEmail ||
          !(invite.expiresAtUtc instanceof Timestamp) || invite.expiresAtUtc.toMillis() <= Date.now()) continue;

        const memberRef = doc(businessRef, 'members', firebaseUser.uid);
        try {
          if ((await getDocFromServer(memberRef)).exists() || !isCurrent()) continue;
          const now = new Date().toISOString();
          const batch = writeBatch(db);
          batch.set(memberRef, {
            uid: firebaseUser.uid,
            email: normalizedEmail,
            displayName: firebaseUser.displayName || normalizedEmail.split('@')[0],
            role: invite.role,
            permissions: invite.permissions,
            status: 'active',
            invitedBy: invite.invitedBy,
            createdAt: now,
            updatedAt: now,
          });
          batch.update(inviteDoc.ref, {
            status: 'accepted',
            acceptedByUid: firebaseUser.uid,
            acceptedAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (error) {
          if (process.env.NODE_ENV !== 'production') console.warn('An invitation could not be accepted.', (error as { code?: string })?.code);
        }
      }
    } catch (error) {
      if (process.env.NODE_ENV !== 'production') console.warn('Invitation lookup was unavailable.', (error as { code?: string })?.code);
    }
  };

  /**
   * Fetch all accessible businesses (owned + member vaults)
   */
  const fetchAllBusinessesAndActiveVault = async (
    firebaseUser: User, userProfile: UserProfile | null, isCurrent: () => boolean,
  ) => {
    const items: UserBusinessItem[] = [];
    const activeMembers: BusinessMember[] = [];
    const seenBusinessIds = new Set<string>();

    try {
      // 1. Query businesses owned directly
      const ownedQuery = query(
        collection(db, 'businesses'),
        where('ownerId', '==', firebaseUser.uid)
      );
      const ownedSnaps = await getDocsFromServer(ownedQuery);

      for (const bDoc of ownedSnaps.docs) {
        if (!isCurrent()) return;
        const bData = { id: bDoc.id, ...bDoc.data() } as Business;
        seenBusinessIds.add(bData.id);
        items.push({
          business: bData,
          role: 'owner',
          permissions: OWNER_PERMISSIONS
        });

        // Ensure owner has an active member doc in their own members collection for consistency
        try {
          const ownerMemberRef = doc(db, `businesses/${bData.id}/members`, firebaseUser.uid);
          await setDoc(ownerMemberRef, {
            uid: firebaseUser.uid,
            email: firebaseUser.email?.toLowerCase().trim() || '',
            displayName: firebaseUser.displayName || userProfile?.name || 'Owner',
            role: 'owner',
            permissions: OWNER_PERMISSIONS,
            status: 'active',
            invitedBy: 'system',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }, { merge: true });
        } catch {
          // If already exists or permission denied, ignore
        }
      }

      // 2. Query memberships across business subcollections
      try {
        const memberQuery = query(
          collectionGroup(db, 'members'),
          where('uid', '==', firebaseUser.uid),
          where('status', '==', 'active')
        );
        const memberSnaps = await getDocsFromServer(memberQuery);

        for (const mDoc of memberSnaps.docs) {
          if (!isCurrent()) return;
          const mData = mDoc.data() as BusinessMember;
          const bizRef = mDoc.ref.parent.parent;
          if (!bizRef) continue;
          const bizId = bizRef.id;

          if (!seenBusinessIds.has(bizId)) {
            const b = await getDocument<Business>('businesses', bizId);
            if (!b) continue;
            seenBusinessIds.add(bizId);
            const role = mData.role && mData.role !== 'owner' ? mData.role : 'custom';
            const permissions = mData.permissions || getDefaultPermissionsForRole(role);
            items.push({ business: b, role, permissions });
          }
          activeMembers.push(mData);
        }
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') console.warn('Membership query skipped or returned:', err);
      }

      // Recover known workspaces using document reads when membership discovery is unavailable.
      const knownBusinessIds = new Set(userProfile?.businesses?.map(({ businessId }) => businessId));
      if (userProfile?.currentBusinessId) knownBusinessIds.add(userProfile.currentBusinessId);
      for (const id of knownBusinessIds) {
        if (!isCurrent()) return;
        if (seenBusinessIds.has(id)) continue;
        try {
          const b = await getDocument<Business>('businesses', id);
          if (!b || !isCurrent()) continue;
          const isActualOwner = b.ownerId === firebaseUser.uid;
          const member = isActualOwner ? null : await getActiveMember(id, firebaseUser.uid);
          if (!isCurrent()) return;
          if (!isActualOwner && !member) continue;
          const role = isActualOwner ? 'owner'
            : member?.role && member.role !== 'owner' ? member.role : 'custom';
          const permissions = isActualOwner ? OWNER_PERMISSIONS : member?.permissions || getDefaultPermissionsForRole(role);
          seenBusinessIds.add(id);
          if (member) activeMembers.push(member);
          items.push({ business: b, role, permissions });
        } catch {
          // A revoked workspace can still be listed in the user's older profile.
        }
      }

      if (!isCurrent()) return;
      setUserBusinesses(items);
      setMemberships(activeMembers);

      // 4. Determine active business
      let selectedBizItem: UserBusinessItem | null = null;
      const targetBizId = userProfile?.currentBusinessId;

      if (targetBizId) {
        selectedBizItem = items.find((i) => i.business.id === targetBizId) || null;
      }

      if (!selectedBizItem && items.length > 0) {
        selectedBizItem = items[0];
        // Sync profile currentBusinessId
        if (userProfile && selectedBizItem.business.id !== userProfile.currentBusinessId) {
          try {
            await updateDocument('users', firebaseUser.uid, { currentBusinessId: selectedBizItem.business.id });
            const selectedId = selectedBizItem.business.id;
            if (isCurrent()) setProfile((prev) => (prev ? { ...prev, currentBusinessId: selectedId } : null));
          } catch {
            // Ignore
          }
        }
      }

      if (!isCurrent()) return;
      if (selectedBizItem) {
        if (!userProfile && selectedBizItem.role !== 'owner') {
          const memberProfile: UserProfile = {
            id: firebaseUser.uid,
            name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Team member',
            email: firebaseUser.email || '',
            currentBusinessId: selectedBizItem.business.id,
            businesses: items.map(({ business, role }) => ({ businessId: business.id, role })),
            plan: 'free',
            trialExpiresAt: 0,
            onboardingCompleted: true,
          };
          await setDoc(doc(db, 'users', firebaseUser.uid), memberProfile, { merge: true });
          if (!isCurrent()) return;
          setProfile(memberProfile);
        }
        selectBusiness(selectedBizItem.business);
        setActiveBusinessRole(selectedBizItem.role === 'owner' ? 'owner' : null);
        setActivePermissions(selectedBizItem.role === 'owner' ? OWNER_PERMISSIONS : null);
      } else {
        selectBusiness(null);
        setActiveBusinessRole(null);
        setActivePermissions(null);
      }
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error('Error in fetchAllBusinessesAndActiveVault:', err);
    }
  };

  const fetchProfileAndBusiness = async (firebaseUser: User, isCurrent: () => boolean) => {
    try {
      // 1. Process any pending invites first
      await processPendingInvites(firebaseUser, isCurrent);
      if (!isCurrent()) return;

      // 2. Fetch the profile. Signup refreshes it after the workspace transaction commits.
      const userProfile = await getDocument<UserProfile>('users', firebaseUser.uid);

      if (!isCurrent()) return;
      if (userProfile) {
        setProfile(userProfile);
      }

      // 3. Load all accessible businesses and active vault
      await fetchAllBusinessesAndActiveVault(firebaseUser, userProfile, isCurrent);
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error('Error in AuthProvider fetchProfileAndBusiness:', err);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) clearDraft();
      requests.invalidate();
      const stillCurrent = requests.capture();
      const isCurrent = () => stillCurrent() && auth.currentUser === firebaseUser;
      switching.current = false;
      setLoading(Boolean(firebaseUser));
      setUser(firebaseUser);
      setProfile(null);
      selectBusiness(null);
      setActiveBusinessRole(null);
      setActivePermissions(null);
      setUserBusinesses([]);
      setMemberships([]);
      if (firebaseUser) {
        await fetchProfileAndBusiness(firebaseUser, isCurrent);
      }
      if (isCurrent()) setLoading(false);
    });

    return () => {
      requests.invalidate();
      unsubscribe();
    };
  }, []);

  // Real-time listener on active member document for instantaneous role / permission sync
  useEffect(() => {
    if (!user || !business) return;

    // Owners have fixed owner permissions, no member listener needed
    if (business.ownerId === user.uid) {
      setActiveBusinessRole('owner');
      setActivePermissions(OWNER_PERMISSIONS);
      return;
    }

    let subscribed = true;
    const isCurrentMembership = () => subscribed && auth.currentUser === user
      && selectedBusinessId.current === business.id;
    const memberDocRef = doc(db, `businesses/${business.id}/members`, user.uid);
    const clearPermissions = () => {
      if (isCurrentMembership()) {
        setActiveBusinessRole(null);
        setActivePermissions(null);
      }
    };
    const unsubMember = onSnapshot(memberDocRef, { includeMetadataChanges: true }, (snap) => {
      if (!isCurrentMembership()) return;
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
        clearPermissions();
        return;
      }

      const member = snap.data() as BusinessMember | undefined;
      if (!member || (member.status && member.status !== 'active')) {
        clearPermissions();
        setUserBusinesses((items) => items.filter((item) => item.business.id !== business.id));
      } else {
        const role = member.role && member.role !== 'owner' ? member.role : 'custom';
        const perms = member.permissions || getDefaultPermissionsForRole(role);
        setActiveBusinessRole(role);
        setActivePermissions(perms);
        setUserBusinesses((items) => items.some((item) => item.business.id === business.id)
          ? items.map((item) => item.business.id === business.id ? { business, role, permissions: perms } : item)
          : [...items, { business, role, permissions: perms }]);
      }
    }, (error) => {
      clearPermissions();
      if (process.env.NODE_ENV !== 'production') console.warn('Realtime member listener error:', error);
    });

    return () => {
      subscribed = false;
      unsubMember();
    };
  }, [user, business]);

  const refreshProfile = async () => {
    const activeUser = auth.currentUser;
    if (!activeUser || switching.current) return;
    requests.invalidate();
    const stillCurrent = requests.capture();
    const isCurrent = () => stillCurrent() && auth.currentUser === activeUser;
    setLoading(true);
    await fetchProfileAndBusiness(activeUser, isCurrent);
    if (isCurrent()) setLoading(false);
  };

  const logout = async () => {
    setLoading(true);
    requests.invalidate();
    switching.current = false;
    try {
      await firebaseSignOut(auth);
    } catch (error) {
      setLoading(false);
      throw error;
    }
  };

  const updateCurrentBusiness = async (newBizId: string) => {
    if (!user || switching.current || newBizId === business?.id ||
      !userBusinesses.some((item) => item.business.id === newBizId)) return;
    switching.current = true;
    requests.invalidate();
    const stillCurrent = requests.capture();
    const isCurrent = () => stillCurrent() && auth.currentUser === user;
    setLoading(true);
    try {
      const freshBiz = await getDocument<Business>('businesses', newBizId);
      if (!isCurrent() || !freshBiz) return;
      const owned = freshBiz.ownerId === user.uid;
      const member = owned ? null : await getActiveMember(newBizId, user.uid);
      if (!isCurrent() || (!owned && !member)) return;

      await updateDocument('users', user.uid, { currentBusinessId: newBizId });
      if (!isCurrent()) return;
      setProfile((prev) => (prev ? { ...prev, currentBusinessId: newBizId } : null));
      selectBusiness(freshBiz);
      setActiveBusinessRole(owned ? 'owner' : null);
      setActivePermissions(owned ? OWNER_PERMISSIONS : null);
    } catch (e) {
      if (process.env.NODE_ENV !== 'production') console.error('Error switching active business:', e);
    } finally {
      if (isCurrent()) {
        switching.current = false;
        setLoading(false);
      }
    }
  };

  const updateBusinessIndustry = async (industry: string) => {
    if (!business || !activeBusinessRole) return;
    const isCurrent = requests.capture();
    await updateDocument('businesses', business.id, { industry });
    if (isCurrent()) setBusiness((prev) => (prev?.id === business.id ? { ...prev, industry } : prev));
  };

  const createNewBusiness = async (data: NewBusinessInput): Promise<string> => {
    if (!user) throw new Error('Not authenticated');
    const isCurrent = requests.capture();

    const newBusinessData = {
      name: data.name,
      industry: data.industry || 'other',
      gstin: data.gstin || '',
      phone: data.phone || profile?.phone || '',
      email: data.email || user.email || '',
      address: data.address || '',
      upiId: data.upiId || '',
      ownerId: user.uid,
      createdAt: new Date().toISOString()
    };

    const newBusinessId = await addDocument('businesses', newBusinessData);
    if (!isCurrent()) throw new Error('Workspace session changed.');

    // 1. Provision owner member document
    await setDoc(doc(db, `businesses/${newBusinessId}/members`, user.uid), {
      uid: user.uid,
      email: user.email?.toLowerCase().trim() || '',
      displayName: user.displayName || profile?.name || 'Owner',
      role: 'owner',
      permissions: OWNER_PERMISSIONS,
      status: 'active',
      invitedBy: 'system',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    // 2. If industry is clinic/hospital, auto provision clinic_settings
    if (isClinicIndustry(data.industry)) {
      if (!isCurrent()) throw new Error('Workspace session changed.');
      await setDoc(doc(db, `businesses/${newBusinessId}/clinic_settings`, 'general'), {
        clinicName: data.name,
        doctorInCharge: profile?.name || user.displayName || '',
        tagline: '',
        regNumber: '',
        address: data.address || '',
        phone: data.phone || profile?.phone || '',
        email: data.email || user.email || '',
        gstin: data.gstin || '',
        billPrefix: 'CLN',
        defaultTaxRate: 0,
        upiId: data.upiId || '',
        termsAndConditions: '1. Please retain this bill for all insurance and tax purposes.\n2. Consultations valid for 7 days for review without extra fees.\n3. Pharmacy goods once sold cannot be returned without original batch seal.',
        activeRole: 'Owner'
      });
    }

    // 3. Update user profile
    const currentBusinesses = profile?.businesses || [];
    const updatedBusinesses = [...currentBusinesses, { businessId: newBusinessId, role: 'owner' as const }];

    if (!isCurrent()) throw new Error('Workspace session changed.');
    await updateDocument('users', user.uid, {
      currentBusinessId: newBusinessId,
      businesses: updatedBusinesses
    });

    if (!isCurrent()) throw new Error('Workspace session changed.');
    const createdBiz = { id: newBusinessId, ...newBusinessData } as Business;

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            currentBusinessId: newBusinessId,
            businesses: updatedBusinesses
          }
        : null
    );

    selectBusiness(createdBiz);
    setActiveBusinessRole('owner');
    setActivePermissions(OWNER_PERMISSIONS);
    setUserBusinesses((prev) => [
      ...prev,
      { business: createdBiz, role: 'owner', permissions: OWNER_PERMISSIONS }
    ]);

    return newBusinessId;
  };

  const isClinic = useMemo(() => {
    if (!activeBusinessRole) return false;
    return isClinicIndustry(business?.industry);
  }, [activeBusinessRole, business?.industry]);

  const isPremium = useMemo(() => {
    if (!profile) return false;
    return profile.plan !== 'free' || (typeof profile.trialExpiresAt === 'number' && profile.trialExpiresAt > Date.now());
  }, [profile?.plan, profile?.trialExpiresAt]);

  const isOwner = useMemo(() => {
    return business?.ownerId != null && business.ownerId === user?.uid;
  }, [business?.ownerId, user?.uid]);

  const canManageTeam = useMemo(() => {
    return isOwner; // Only owner can manage team
  }, [isOwner]);

  const checkPermission = useCallback(
    (module: keyof ModulePermissions, level: 'view' | 'edit' = 'view'): boolean => {
      return hasPermissionLevel(activePermissions, activeBusinessRole, module, level);
    },
    [activePermissions, activeBusinessRole]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        business: activeBusinessRole ? business : null,
        loading,
        businessId: activeBusinessRole ? business?.id ?? null : null,
        activeBusinessRole,
        activePermissions,
        isOwner,
        canManageTeam,
        userBusinesses,
        memberships,
        isPremium,
        isClinic,
        logout,
        updateCurrentBusiness,
        updateBusinessIndustry,
        createNewBusiness,
        refreshProfile,
        checkPermission
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

export const usePermission = (
  module: keyof ModulePermissions,
  level: 'view' | 'edit' = 'view'
): boolean => {
  const { checkPermission } = useAuth();
  return checkPermission(module, level);
};
