'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { loginDestination } from '@/lib/loginDestination';
import { Sidebar } from './Sidebar';
import { TopNav } from './TopNav';
import { BottomNav } from './BottomNav';
import { Loader2 } from 'lucide-react';

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const needsSetup = Boolean(user && (!profile?.currentBusinessId || profile.onboardingCompleted === false));

  useEffect(() => {
    if (!loading) {
      if (!user) {
        const next = pathname.slice(1);
        router.replace(loginDestination(next) === pathname && pathname !== '/dashboard'
          ? '/login?next=' + encodeURIComponent(next) : '/login');
      } else if (needsSetup) {
        router.replace('/signup');
      }
    }
  }, [user, needsSetup, loading, router, pathname]);

  if (loading || needsSetup) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-[#111310]">
        <Loader2 className="h-8 w-8 animate-spin text-[#54D68C]" />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="flex h-dvh overflow-hidden bg-[#111310] text-[#EAEAE6] font-sans">
      <Sidebar isOpen={isMobileMenuOpen} setIsOpen={setIsMobileMenuOpen} />
      
      <div className="flex min-w-0 flex-1 flex-col justify-start w-full relative overflow-y-auto overflow-x-hidden">
        <TopNav onMenuClick={() => setIsMobileMenuOpen(true)} menuOpen={isMobileMenuOpen} />
        
        <main className="shrink-0 grow bg-[#111310] p-4 sm:p-6 lg:p-8 max-lg:pb-[calc(9rem+env(safe-area-inset-bottom))] lg:pb-8 max-w-[1536px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (<1024px) */}
      <BottomNav onMenuClick={() => setIsMobileMenuOpen(true)} menuOpen={isMobileMenuOpen} />
    </div>
  );
}
