import Link from 'next/link';
import { ArrowLeft, RefreshCw, AlertCircle } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

export const metadata = {
  title: 'Refund Policy | UdyamMitra',
  description: 'Understand the UdyamMitra cancellation and refund policies.',
};

export default function RefundPolicyPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-emerald-500/30 selection:text-white font-sans flex flex-col">
      <header className="p-6 border-b border-white/10 flex items-center justify-between z-10 relative bg-[#0a0a0a]">
        <BrandLogo variant="website" size="md" href="/" priority />
        <Link href="/" className="text-sm font-semibold text-slate-400 hover:text-white flex items-center gap-2 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </header>
      
      <main className="flex-1 flex justify-center p-12 lg:p-24 relative overflow-hidden">
        <div className="max-w-3xl w-full relative z-10">
          <div className="mb-12">
            <h1 className="text-4xl md:text-5xl font-extrabold mb-6">Refund & Cancellation</h1>
            <p className="text-lg text-slate-400">Razorpay subscription checkout is in test mode only.</p>
          </div>
          
          <div className="bg-[#111] border border-white/10 rounded-3xl p-8 md:p-12 space-y-8 text-slate-300 leading-relaxed shadow-sm">
            
            <div className="flex gap-4">
              <RefreshCw className="w-6 h-6 text-emerald-400 shrink-0 mt-1" />
              <div>
                <h3 className="text-xl font-bold text-white mb-2">Plan previews</h3>
                <p>Test mode collects no payment from your bank. Subscription creation, renewals and cancellation are simulations. Return to the selected plan to check or cancel a test subscription. No real refund is needed.</p>
              </div>
            </div>

            <div className="flex gap-4">
              <AlertCircle className="w-6 h-6 text-emerald-400 shrink-0 mt-1" />
              <div>
                <h3 className="text-xl font-bold text-white mb-2">Unexpected charge?</h3>
                <p>Check the merchant on your statement and contact your payment provider. You can also <Link className="underline" href="/support">open a support ticket</Link>. Never include card details, PINs or one-time codes.</p>
              </div>
            </div>

            <div className="pt-8 border-t border-white/10 mt-8">
              <p>Closing an account is separate from billing. View <Link className="underline" href="/account">Account &amp; privacy</Link> for export and deletion options. For an existing agreement, refer to its original terms.</p>
            </div>
            
          </div>
        </div>
      </main>
    </div>
  );
}
