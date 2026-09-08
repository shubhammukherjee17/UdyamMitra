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
  currentBusinessId: string | null;
  businesses: { businessId: string; role: 'owner' | 'admin' | 'staff' }[];
  plan: 'free' | 'starter' | 'professional';
  trialExpiresAt: number;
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
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      
      if (firebaseUser) {
        // Fetch or create user profile
        let userProfile = await getDocument<UserProfile>('users', firebaseUser.uid);
        
        if (!userProfile) {
          // Auto-create a default business for users skipping the setup flow (e.g. Google Auth)
          const businessId = await addDocument('businesses', {
            name: (firebaseUser.displayName?.split(' ')[0] || 'My') + "'s Business",
            industry: 'other',
            gstin: null,
            phone: firebaseUser.phoneNumber || null,
            ownerId: firebaseUser.uid,
            createdAt: new Date().toISOString()
          });

          userProfile = {
            id: firebaseUser.uid,
            name: firebaseUser.displayName || '',
            email: firebaseUser.email || '',
            currentBusinessId: businessId,
            businesses: [{ businessId, role: 'owner' }],
            plan: 'free',
            trialExpiresAt: Date.now() + (3 * 24 * 60 * 60 * 1000) // 3 days from now
          };
          await setDocument('users', firebaseUser.uid, userProfile);
        } else if (!userProfile.currentBusinessId) {
          // Fix for existing users who already slipped through without a business
          const businessId = await addDocument('businesses', {
            name: (userProfile.name?.split(' ')[0] || 'My') + "'s Business",
            industry: 'other',
            ownerId: firebaseUser.uid,
            createdAt: new Date().toISOString()
          });
          userProfile.currentBusinessId = businessId;
          if (!userProfile.businesses) userProfile.businesses = [];
          userProfile.businesses.push({ businessId, role: 'owner' });
          await setDocument('users', firebaseUser.uid, userProfile);
        }
        
        setProfile(userProfile);

        // Fetch Business Data
        if (userProfile.currentBusinessId) {
          try {
            const biz = await getDocument<Business>('businesses', userProfile.currentBusinessId);
            setBusiness(biz);
          } catch (e) {
            console.error('Error fetching business in AuthProvider', e);
          }
        }
      } else {
        setProfile(null);
        setBusiness(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const logout = async () => {
    await firebaseSignOut(auth);
  };

  const updateCurrentBusiness = async (businessId: string) => {
    if (!user) return;
    await setDocument('users', user.uid, { currentBusinessId: businessId });
    setProfile(prev => prev ? { ...prev, currentBusinessId: businessId } : null);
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
    setBusiness(prev => prev ? { ...prev, industry } : null);
  };

  const isClinic = useMemo(() => {
    const ind = (business?.industry || '').toLowerCase().trim();
    return ind === 'clinic' || ind === 'hospital' || ind === 'healthcare' || ind === 'polyclinic';
  }, [business?.industry]);

  return (
    <AuthContext.Provider value={{ 
      user, 
      profile, 
      business,
      loading, 
      businessId: profile?.currentBusinessId || null,
      isPremium: profile ? (profile.plan !== 'free' || profile.trialExpiresAt > Date.now()) : false,
      isClinic,
      logout,
      updateCurrentBusiness,
      updateBusinessIndustry
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

