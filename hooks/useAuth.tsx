'use client';
import { useState, useEffect, createContext, useContext, useMemo } from 'react';
import { onAuthStateChanged, User, signOut as firebaseSignOut } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';
import { getDocument, setDocument, addDocument, updateDocument } from '@/lib/firebase/firestore';
import { Business } from '@/types';

interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  currentBusinessId: string | null;
  businesses: { businessId: string; role: 'owner' | 'admin' | 'staff' }[];
  plan: 'free' | 'starter' | 'professional';
  trialExpiresAt: number;
}

export interface NewBusinessInput {
  name: string;
  industry: string;
  gstin?: string;
  phone?: string;
  email?: string;
  address?: string;
  upiId?: string;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  business: Business | null;
  loading: boolean;
  businessId: string | null;
  isPremium: boolean;
  isClinic: boolean;
  logout: () => Promise<void>;
  updateCurrentBusiness: (businessId: string) => Promise<void>;
  updateBusinessIndustry: (industry: string) => Promise<void>;
  createNewBusiness: (data: NewBusinessInput) => Promise<string>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  business: null,
  loading: true,
  businessId: null,
  isPremium: false,
  isClinic: false,
  logout: async () => {},
  updateCurrentBusiness: async () => {},
  updateBusinessIndustry: async () => {},
  createNewBusiness: async () => '',
  refreshProfile: async () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfileAndBusiness = async (firebaseUser: User) => {
    try {
      let userProfile = await getDocument<UserProfile>('users', firebaseUser.uid);

      if (!userProfile) {
        // Wait 1 second and retry once to let signup form finish creating the user and business
        await new Promise((r) => setTimeout(r, 1000));
        userProfile = await getDocument<UserProfile>('users', firebaseUser.uid);
      }

      if (!userProfile) {
        // Auto-create a default business only for third-party SSO (e.g. Google Auth)
        const businessId = await addDocument('businesses', {
          name: (firebaseUser.displayName?.split(' ')[0] || 'My') + "'s Business",
          industry: 'other',
          gstin: '',
          phone: firebaseUser.phoneNumber || '',
          email: firebaseUser.email || '',
          address: '',
          upiId: '',
          ownerId: firebaseUser.uid,
          createdAt: new Date().toISOString()
        });

        userProfile = {
          id: firebaseUser.uid,
          name: firebaseUser.displayName || '',
          email: firebaseUser.email || '',
          phone: firebaseUser.phoneNumber || '',
          currentBusinessId: businessId,
          businesses: [{ businessId, role: 'owner' }],
          plan: 'free',
          trialExpiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000
        };
        await setDocument('users', firebaseUser.uid, userProfile);
      } else if (!userProfile.currentBusinessId) {
        const businessId = await addDocument('businesses', {
          name: (userProfile.name?.split(' ')[0] || 'My') + "'s Business",
          industry: 'other',
          gstin: '',
          phone: userProfile.phone || '',
          email: userProfile.email || '',
          address: '',
          upiId: '',
          ownerId: firebaseUser.uid,
          createdAt: new Date().toISOString()
        });
        userProfile.currentBusinessId = businessId;
        if (!userProfile.businesses) userProfile.businesses = [];
        userProfile.businesses.push({ businessId, role: 'owner' });
        await setDocument('users', firebaseUser.uid, userProfile);
      }

      setProfile(userProfile);

      if (userProfile.currentBusinessId) {
        try {
          const biz = await getDocument<Business>('businesses', userProfile.currentBusinessId);
          setBusiness(biz);
        } catch (e) {
          console.error('Error fetching business in AuthProvider', e);
        }
      }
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
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const refreshProfile = async () => {
    if (user) {
      await fetchProfileAndBusiness(user);
    }
  };

  const logout = async () => {
    await firebaseSignOut(auth);
  };

  const updateCurrentBusiness = async (businessId: string) => {
    if (!user) return;
    await updateDocument('users', user.uid, { currentBusinessId: businessId });
    setProfile((prev) => (prev ? { ...prev, currentBusinessId: businessId } : null));
    try {
      const biz = await getDocument<Business>('businesses', businessId);
      setBusiness(biz);
    } catch (e) {
      console.error(e);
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

    // If industry is clinic/hospital, auto provision clinic_settings
    const isClinicIndustry = ['clinic', 'hospital', 'healthcare', 'polyclinic', 'pharmacy'].includes(
      (data.industry || '').toLowerCase().trim()
    );

    if (isClinicIndustry) {
      await setDocument(`businesses/${newBusinessId}/clinic_settings`, 'general', {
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
        activeRole: 'Owner/Admin'
      });
    }

    // Update user profile in Firestore
    const currentBusinesses = profile?.businesses || [];
    const updatedBusinesses = [...currentBusinesses, { businessId: newBusinessId, role: 'owner' as const }];

    await updateDocument('users', user.uid, {
      currentBusinessId: newBusinessId,
      businesses: updatedBusinesses
    });

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            currentBusinessId: newBusinessId,
            businesses: updatedBusinesses
          }
        : null
    );

    setBusiness({ id: newBusinessId, ...newBusinessData } as any);

    return newBusinessId;
  };

  const isClinic = useMemo(() => {
    const ind = (business?.industry || '').toLowerCase().trim();
    return ind === 'clinic' || ind === 'hospital' || ind === 'healthcare' || ind === 'polyclinic';
  }, [business?.industry]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        business,
        loading,
        businessId: profile?.currentBusinessId || null,
        isPremium: profile ? profile.plan !== 'free' || profile.trialExpiresAt > Date.now() : false,
        isClinic,
        logout,
        updateCurrentBusiness,
        updateBusinessIndustry,
        createNewBusiness,
        refreshProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

