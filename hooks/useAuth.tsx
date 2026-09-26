'use client';
import { useState, useEffect, createContext, useContext, useMemo, useCallback } from 'react';
import { onAuthStateChanged, User, signOut as firebaseSignOut } from 'firebase/auth';
import { 
  collection, 
  collectionGroup, 
  query, 
  where, 
  getDocs, 
  doc, 
  onSnapshot, 
  setDoc, 
  updateDoc 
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
  ROLE_PRESETS, 
  getDefaultPermissionsForRole, 
  hasPermissionLevel 
} from '@/types';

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

  /**
   * Automatically process pending invites matching user's verified email.
   * Promotes invite to active member doc in businesses/{businessId}/members/{user.uid}
   */
  const processPendingInvites = async (firebaseUser: User) => {
    if (!firebaseUser.email) return;
    const normalizedEmail = firebaseUser.email.toLowerCase().trim();

    try {
      const invitesQuery = query(
        collectionGroup(db, 'invites'),
        where('email', '==', normalizedEmail),
        where('status', '==', 'pending')
      );
      const inviteSnaps = await getDocs(invitesQuery);

      for (const inviteDoc of inviteSnaps.docs) {
        const inviteData = inviteDoc.data() as BusinessInvite;

        // Check expiration
        const isExpired = inviteData.expiresAt && new Date(inviteData.expiresAt).getTime() < Date.now();
        if (isExpired) {
          try {
            await updateDoc(inviteDoc.ref, { status: 'expired' });
          } catch (e) {
            console.warn('Could not mark invite expired:', e);
          }
          continue;
        }

        const businessDocRef = inviteDoc.ref.parent.parent;
        if (!businessDocRef) continue;
        const businessId = businessDocRef.id;

        const role = inviteData.role || 'billing_executive';
        const permissions = inviteData.permissions || getDefaultPermissionsForRole(role);

        // 1. Create active member document
        const memberRef = doc(db, `businesses/${businessId}/members`, firebaseUser.uid);
        await setDoc(memberRef, {
          uid: firebaseUser.uid,
          email: normalizedEmail,
          displayName: firebaseUser.displayName || normalizedEmail.split('@')[0],
          role,
          permissions,
          status: 'active',
          invitedBy: inviteData.invitedBy || 'owner',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }, { merge: true });

        // 2. Mark invite accepted
        await updateDoc(inviteDoc.ref, {
          status: 'accepted',
          acceptedByUid: firebaseUser.uid,
          acceptedAt: new Date().toISOString()
        });
      }
    } catch (err) {
      console.warn('Notice: Non-critical check for pending invites completed or skipped:', err);
    }
  };

  /**
   * Fetch all accessible businesses (owned + member vaults)
   */
  const fetchAllBusinessesAndActiveVault = async (firebaseUser: User, userProfile: UserProfile | null) => {
    const items: UserBusinessItem[] = [];
    const activeMembers: BusinessMember[] = [];
    const seenBusinessIds = new Set<string>();

    try {
      // 1. Query businesses owned directly
      const ownedQuery = query(
        collection(db, 'businesses'),
        where('ownerId', '==', firebaseUser.uid)
      );
      const ownedSnaps = await getDocs(ownedQuery);

      for (const bDoc of ownedSnaps.docs) {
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
        const memberSnaps = await getDocs(memberQuery);

        for (const mDoc of memberSnaps.docs) {
          const mData = mDoc.data() as BusinessMember;
          activeMembers.push(mData);

          const bizRef = mDoc.ref.parent.parent;
          if (!bizRef) continue;
          const bizId = bizRef.id;

          if (!seenBusinessIds.has(bizId)) {
            seenBusinessIds.add(bizId);
            const b = await getDocument<Business>('businesses', bizId);
            if (b) {
              const role = mData.role || 'custom';
              const permissions = mData.permissions || getDefaultPermissionsForRole(role);
              items.push({
                business: b,
                role,
                permissions
              });
            }
          }
        }
      } catch (err) {
        console.warn('Membership query skipped or returned:', err);
      }

      // 3. Fallback: check profile.businesses array for any existing records
      if (userProfile?.businesses && userProfile.businesses.length > 0) {
        for (const pb of userProfile.businesses) {
          if (!seenBusinessIds.has(pb.businessId)) {
            seenBusinessIds.add(pb.businessId);
            const b = await getDocument<Business>('businesses', pb.businessId);
            if (b) {
              const isActualOwner = b.ownerId === firebaseUser.uid;
              const role: BusinessRole = isActualOwner ? 'owner' : (pb.role as BusinessRole) || 'billing_executive';
              const permissions = isActualOwner ? OWNER_PERMISSIONS : getDefaultPermissionsForRole(role);
              items.push({
                business: b,
                role,
                permissions
              });
            }
          }
        }
      }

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
            setProfile((prev) => (prev ? { ...prev, currentBusinessId: selectedBizItem!.business.id } : null));
          } catch {
            // Ignore
          }
        }
      }

      if (selectedBizItem) {
        setBusiness(selectedBizItem.business);
        setActiveBusinessRole(selectedBizItem.role);
        setActivePermissions(selectedBizItem.permissions);
      } else {
        setBusiness(null);
        setActiveBusinessRole(null);
        setActivePermissions(null);
      }
    } catch (err) {
      console.error('Error in fetchAllBusinessesAndActiveVault:', err);
    }
  };

  const fetchProfileAndBusiness = async (firebaseUser: User) => {
    try {
      // 1. Process any pending invites first
      await processPendingInvites(firebaseUser);

      // 2. Fetch or create user profile
      let userProfile = await getDocument<UserProfile>('users', firebaseUser.uid);

      if (!userProfile) {
        await new Promise((r) => setTimeout(r, 600));
        userProfile = await getDocument<UserProfile>('users', firebaseUser.uid);
      }

      if (userProfile) {
        setProfile(userProfile);
      }

      // 3. Load all accessible businesses and active vault
      await fetchAllBusinessesAndActiveVault(firebaseUser, userProfile);
    } catch (err) {
      console.error('Error in AuthProvider fetchProfileAndBusiness:', err);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await fetchProfileAndBusiness(firebaseUser);
      } else {
        setProfile(null);
        setBusiness(null);
        setActiveBusinessRole(null);
        setActivePermissions(null);
        setUserBusinesses([]);
        setMemberships([]);
      }
      setLoading(false);
    });

    return () => unsubscribe();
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

    const memberDocRef = doc(db, `businesses/${business.id}/members`, user.uid);
    const unsubMember = onSnapshot(memberDocRef, (snap) => {
      if (!snap.exists()) {
        // Access was removed
        setActiveBusinessRole(null);
        setActivePermissions(null);
        return;
      }

      const mData = snap.data() as BusinessMember;
      if (mData.status === 'revoked') {
        // Immediate access cut-off
        setActiveBusinessRole(null);
        setActivePermissions(null);
      } else {
        const role = mData.role || 'custom';
        const perms = mData.permissions || getDefaultPermissionsForRole(role);
        setActiveBusinessRole(role);
        setActivePermissions(perms);
      }
    }, (error) => {
      console.warn('Realtime member listener error:', error);
    });

    return () => unsubMember();
  }, [user, business]);

  const refreshProfile = async () => {
    const activeUser = user || auth.currentUser;
    if (activeUser) {
      await fetchProfileAndBusiness(activeUser);
    }
  };

  const logout = async () => {
    await firebaseSignOut(auth);
  };

  const updateCurrentBusiness = async (newBizId: string) => {
    if (!user) return;
    try {
      await updateDocument('users', user.uid, { currentBusinessId: newBizId });
      setProfile((prev) => (prev ? { ...prev, currentBusinessId: newBizId } : null));

      // Find in local loaded businesses
      const item = userBusinesses.find((b) => b.business.id === newBizId);
      if (item) {
        setBusiness(item.business);
        setActiveBusinessRole(item.role);
        setActivePermissions(item.permissions);
      } else {
        const freshBiz = await getDocument<Business>('businesses', newBizId);
        if (freshBiz) {
          const isOwned = freshBiz.ownerId === user.uid;
          const role: BusinessRole = isOwned ? 'owner' : 'custom';
          const perms = isOwned ? OWNER_PERMISSIONS : getDefaultPermissionsForRole(role);
          setBusiness(freshBiz);
          setActiveBusinessRole(role);
          setActivePermissions(perms);
        }
      }
    } catch (e) {
      console.error('Error switching active business:', e);
    }
  };

  const updateBusinessIndustry = async (industry: string) => {
    if (!profile?.currentBusinessId) return;
    await updateDocument('businesses', profile.currentBusinessId, { industry });
    setBusiness((prev) => (prev ? { ...prev, industry } : null));
  };

  const createNewBusiness = async (data: NewBusinessInput): Promise<string> => {
    if (!user) throw new Error('Not authenticated');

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
    const isClinicIndustry = ['clinic', 'hospital', 'healthcare', 'polyclinic', 'pharmacy'].includes(
      (data.industry || '').toLowerCase().trim()
    );

    if (isClinicIndustry) {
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

    await updateDocument('users', user.uid, {
      currentBusinessId: newBusinessId,
      businesses: updatedBusinesses
    });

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

    setBusiness(createdBiz);
    setActiveBusinessRole('owner');
    setActivePermissions(OWNER_PERMISSIONS);
    setUserBusinesses((prev) => [
      ...prev,
      { business: createdBiz, role: 'owner', permissions: OWNER_PERMISSIONS }
    ]);

    return newBusinessId;
  };

  const isClinic = useMemo(() => {
    const ind = (business?.industry || '').toLowerCase().trim();
    return ind === 'clinic' || ind === 'hospital' || ind === 'healthcare' || ind === 'polyclinic';
  }, [business?.industry]);

  const isPremium = useMemo(() => {
    if (!profile) return false;
    return profile.plan !== 'free' || (typeof profile.trialExpiresAt === 'number' && profile.trialExpiresAt > Date.now());
  }, [profile?.plan, profile?.trialExpiresAt]);

  const isOwner = useMemo(() => {
    return activeBusinessRole === 'owner' || (business?.ownerId != null && business.ownerId === user?.uid);
  }, [activeBusinessRole, business?.ownerId, user?.uid]);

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
        business,
        loading,
        businessId: business?.id || profile?.currentBusinessId || null,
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
