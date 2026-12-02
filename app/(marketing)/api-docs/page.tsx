import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

export const metadata = {
  title: 'API Documentation | UdyamMitra',
  description: 'See the current options for exporting data from UdyamMitra.',
};

export default function ApiDocsPage() {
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
          <h1 className="text-4xl font-extrabold">Developer access</h1>
          <p className="text-zinc-400">A public developer API is not available. You can download reports from your workspace or submit an integration request.</p>
          <div className="flex flex-wrap gap-4 text-emerald-300 underline">
            <Link href="/reports">Open Reports</Link>
            <Link href="/support">Request an integration</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
