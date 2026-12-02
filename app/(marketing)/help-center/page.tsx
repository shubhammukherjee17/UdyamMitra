import Link from 'next/link';
import { HelpTopics } from '@/components/support/HelpTopics';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

export const metadata = {
  title: 'Help Center | UdyamMitra',
  description: 'Find help topics and submit a workspace support ticket.',
};

export default function HelpCenterPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-emerald-500/30 selection:text-white font-sans flex flex-col">
      <header className="p-6 border-b border-white/10 flex items-center justify-between z-10 relative bg-[#0a0a0a]">
        <BrandLogo variant="website" size="md" href="/" priority />
        <Link href="/" className="text-sm font-semibold text-slate-400 hover:text-white flex items-center gap-2 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </header>
      
      <main className="flex flex-1 justify-center px-5 py-12 sm:px-12">
        <div className="w-full max-w-3xl space-y-8">
          <h1 className="text-4xl font-extrabold">Help Center</h1>
          <HelpTopics searchable />
          <section id="contact-support" className="space-y-3 rounded-2xl border border-white/10 bg-[#111] p-6">
            <h2 className="text-xl font-bold">Contact support</h2>
            <p className="text-zinc-400">Sign in to open a support ticket and check its reference and status.</p>
            <Link href="/support" className="inline-block text-emerald-300 underline">Open workspace support</Link>
          </section>
        </div>
      </main>
    </div>
  );
}
