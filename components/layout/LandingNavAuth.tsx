'use client';

import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { LogOut } from 'lucide-react';

export function LandingNavAuth({ isMobile }: { isMobile?: boolean }) {
  const { user, profile, loading, logout } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center gap-4 w-32 justify-end">
        <div className="w-5 h-5 border-2 border-zinc-700 border-t-emerald-500 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (user) {
    return (
      <div className={`flex items-center gap-4 ${isMobile ? 'w-full flex-col items-start gap-4' : ''}`}>
        <Link href="/dashboard" className={`text-sm font-medium hover:text-white text-zinc-300 transition ${!isMobile ? 'hidden sm:block' : 'text-xl'}`}>
          Dashboard
        </Link>
        <Link href="/dashboard" className={`flex items-center gap-2 text-sm font-semibold bg-[#141414] border border-zinc-800 text-white px-3 py-1.5 rounded-full hover:bg-zinc-800 transition group ${isMobile ? 'w-full justify-center py-3' : ''}`}>
          <div className="w-7 h-7 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center overflow-hidden shrink-0">
             {user?.photoURL ? (
               // eslint-disable-next-line @next/next/no-img-element
               <img src={user.photoURL} alt="Profile" className="w-full h-full object-cover group-hover:scale-110 transition-transform" />
             ) : (
               <span className="text-white font-bold text-xs uppercase">
                 {(profile?.name || user?.displayName || user?.email || 'U').charAt(0)}
               </span>
             )}
          </div>
          <span className="pr-1 truncate max-w-32 text-zinc-200">{profile?.name || 'Account'}</span>
        </Link>
        <button onClick={logout} className={`flex items-center gap-1.5 text-sm font-medium text-zinc-400 hover:text-red-400 transition ${!isMobile ? 'hidden sm:flex' : 'text-xl'}`}>
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-4 ${isMobile ? 'w-full flex-col gap-4' : ''}`}>
      <Link href="/login" className={`text-sm font-medium hover:text-white text-zinc-300 transition ${!isMobile ? 'hidden sm:block' : 'text-xl mb-2'}`}>Log in</Link>
      <Link href="/signup" className={`text-sm font-semibold bg-emerald-500 text-zinc-950 px-5 py-2.5 rounded-full hover:bg-emerald-400 transition-all active:scale-[0.98] shadow-sm ${isMobile ? 'w-full text-center text-lg py-4' : ''}`}>
        Get Started
      </Link>
    </div>
  );
}
