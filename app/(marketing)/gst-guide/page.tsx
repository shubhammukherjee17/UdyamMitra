import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

export const metadata = {
  title: 'GST Compliance Guide | UdyamMitra',
  description: 'Review recorded GST and prepare a GSTR-1 draft in UdyamMitra.',
};

export default function GSTGuidePage() {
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
          <h1 className="text-4xl font-extrabold">GST in UdyamMitra</h1>
          <p className="text-zinc-400">Invoices use the tax rates entered in your workspace. Open GST Summary to review recorded tax and prepare a GSTR-1 draft for regular domestic sales.</p>
          <p className="text-zinc-400">The draft is for review. GST filing and e-invoice registration are handled outside UdyamMitra.</p>
          <div className="flex flex-wrap gap-4 text-emerald-300 underline">
            <Link href="/reports">Open Reports</Link>
            <a href="https://tutorial.gst.gov.in/userguide/returns/Creation_of_Outward_Supplies_Return_in_GSTR-1.htm">GST Portal GSTR-1 guide</a>
          </div>
        </div>
      </main>
    </div>
  );
}
