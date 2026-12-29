import Link from 'next/link';
import { ArrowLeft, Shield, EyeOff, Server } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

export const metadata = {
  title: 'Privacy Policy | UdyamMitra',
  description: 'How we protect and manage your financial data.',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-emerald-500/30 selection:text-white font-sans flex flex-col">
      <header className="p-6 border-b border-white/10 flex items-center justify-between z-10 relative bg-[#0a0a0a]">
        <BrandLogo variant="website" size="md" href="/" priority />
        <Link href="/" className="text-sm font-semibold text-slate-400 hover:text-white flex items-center gap-2 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </header>
      
      <main className="flex-1 flex justify-center px-5 py-10 sm:p-12 lg:p-24 relative overflow-hidden">
        <div className="max-w-4xl w-full relative z-10">
          <div className="inline-block px-4 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs font-semibold text-slate-300 mb-6 uppercase tracking-widest">Legal Document</div>
          <h1 className="text-4xl md:text-5xl font-extrabold mb-6">Privacy Policy</h1>
          <p className="text-lg text-slate-400 mb-12 border-b border-white/10 pb-8">Last updated December 28, 2026. This Privacy Policy explains how UdyamMitra Technologies Pvt. Ltd. collects, uses, and protects your financial and personal data.</p>
          
          <div className="prose prose-invert prose-lg max-w-none text-slate-300 space-y-8">
            <div className="flex gap-4">
               <Shield className="w-8 h-8 text-emerald-400 shrink-0" />
               <div>
                 <h2 className="text-2xl font-bold text-white mb-3">1. Information Collection</h2>
                 <p>When you create an account with us, UdyamMitra safely stores your business profiles, GSTIN details, vendor lists, and inventory information to help you manage your business more efficiently.</p>
               </div>
            </div>

            <div className="flex gap-4">
               <EyeOff className="w-8 h-8 text-emerald-400 shrink-0" />
               <div>
                 <h2 className="text-2xl font-bold text-white mb-3">2. How We Use Your Data</h2>
                 <p>Your privacy is our priority. We <strong>never</strong> sell your data to third parties. Your financial information is strictly used to provide you with insights, improve the app experience, and help you manage your accounting seamlessly.</p>
               </div>
            </div>

            <div className="flex gap-4">
               <Server className="w-8 h-8 text-emerald-400 shrink-0" />
               <div>
                 <h2 className="text-2xl font-bold text-white mb-3">3. Data Retention and Deletion</h2>
                 <p>Open <Link href="/account" className="text-emerald-300 underline">Account &amp; privacy</Link> to download your personal profile, disable cloud AI or request account deletion. You can cancel a pending request until review begins. During review we check shared business records and backups separately to protect other users. Your data is securely stored while your account is active. If you choose to delete your account, UdyamMitra will review your request for permanent account removal within 30 days. A request does not erase a shared workspace.</p>
               </div>
            </div>
            
            <section className="space-y-3">
              <h2 className="text-2xl font-bold text-white">4. Cloud services and sharing</h2>
              <p>We use Firebase for sign-in and data storage and Vercel to host the service. When you publish a report, anyone with its link can read the shared snapshot until you revoke the link. Revocation cannot remove copies people have already saved.</p>
              <p>The business assistant answers supported questions locally. For other questions, it sends your message to NVIDIA for processing. If you select the option to include workspace data, it can also send names, balances, inventory and up to four previous messages for that question.</p>
              <p>Financial Insights calculates totals locally. Choosing cloud analysis sends NVIDIA only the month, net sales, net purchases and the two document counts. The chat sharing choice applies only to that question.</p>
              <p>Other AI tools may send the text, financial summaries, images or extracted document content needed for the requested task to NVIDIA. Remove unnecessary personal details before submitting material. Only share information you have permission to use.</p>
            </section>

            <p className="text-sm mt-12 bg-[#111] p-6 rounded-2xl border border-white/5">
              For privacy questions, data exports or account deletion requests, contact our team at <span className="text-emerald-400">privacy@udyammitra.com</span>. Do not include passwords, verification codes or financial documents in your email.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
