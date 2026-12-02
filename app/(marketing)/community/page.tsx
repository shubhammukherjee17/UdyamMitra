import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

export const metadata = {
  title: 'Community | UdyamMitra',
  description: 'Share feedback with UdyamMitra through workspace support.',
};

export default function CommunityPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-emerald-500/30 selection:text-white font-sans flex flex-col">
      <header className="p-6 border-b border-white/10 flex items-center justify-between z-10 relative bg-[#0a0a0a]">
        <BrandLogo variant="website" size="md" href="/" priority />
        <Link href="/" className="text-sm font-semibold text-slate-400 hover:text-white flex items-center gap-2 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </header>
      
      <main className="flex flex-1 justify-center px-5 py-12 sm:px-12">
        <div className="w-full max-w-3xl space-y-4">
          <h1 className="text-4xl font-extrabold">Community</h1>
          <p className="text-zinc-400">Community forums are not available yet. Share ideas and feature requests through workspace support.</p>
          <Link href="/support" className="inline-block text-emerald-300 underline">Open workspace support</Link>
        </div>
      </main>
    </div>
  );
}
