import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

export const metadata = {
  title: 'Integrations | UdyamMitra',
  description: 'Explore spreadsheet imports, manual account tracking, and WhatsApp reminders.',
};

export default function IntegrationsPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-emerald-500/30 selection:text-white font-sans flex flex-col">
      <header className="p-6 border-b border-white/10 flex items-center justify-between z-10 relative bg-[#0a0a0a]">
        <BrandLogo variant="website" size="md" href="/" priority />
        <Link href="/" className="text-sm font-semibold text-slate-400 hover:text-white flex items-center gap-2 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </header>
      
      <main className="flex flex-1 justify-center px-5 py-12 sm:px-12">
        <div className="w-full max-w-4xl space-y-6">
          <h1 className="text-4xl font-extrabold">Integrations</h1>
          <div className="grid gap-4 md:grid-cols-3">
            <section className="space-y-2 rounded-2xl border border-white/10 bg-[#111] p-5">
              <h2 className="text-lg font-bold">Spreadsheet imports</h2>
              <p className="text-sm text-zinc-400">Import items from CSV or Excel after reviewing the preview.</p>
              <Link href="/inventory/import" className="inline-block text-emerald-300 underline">Open item imports</Link>
            </section>
            <section className="space-y-2 rounded-2xl border border-white/10 bg-[#111] p-5">
              <h2 className="text-lg font-bold">Bank and cash balances</h2>
              <p className="text-sm text-zinc-400">Record and manage account balances in your workspace.</p>
              <Link href="/banking" className="inline-block text-emerald-300 underline">Open Banking</Link>
            </section>
            <section className="space-y-2 rounded-2xl border border-white/10 bg-[#111] p-5">
              <h2 className="text-lg font-bold">WhatsApp reminders</h2>
              <p className="text-sm text-zinc-400">Prepare a customer reminder in Reports and send it from WhatsApp.</p>
              <Link href="/reports" className="inline-block text-emerald-300 underline">Open Reports</Link>
            </section>
          </div>
          <Link href="/support" className="inline-block text-emerald-300 underline">Request an integration</Link>
        </div>
      </main>
    </div>
  );
}
