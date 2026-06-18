import Link from 'next/link';
import { ArrowLeft, Shield, Lock, FileKey } from 'lucide-react';

export const metadata = {
  title: 'Security | UdyamMitra',
  description: 'Enterprise Vault Security & End-to-End Encryption specifications.',
};

export default function SecurityPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-[#00ea77]/30 selection:text-white font-sans flex flex-col">
      <header className="p-6 border-b border-white/10 flex items-center justify-between z-10 relative bg-[#0a0a0a]">
        <Link href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
          <div className="w-8 h-8 rounded bg-[#00ea77] flex items-center justify-center">
             <div className="w-2.5 h-2.5 bg-black rounded-sm"></div>
          </div>
          <span className="font-bold text-xl tracking-tight">UdyamMitra</span>
        </Link>
        <Link href="/" className="text-sm font-semibold text-slate-400 hover:text-white flex items-center gap-2 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </header>
      
      <main className="flex-1 flex flex-col items-center p-12 lg:p-24 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-[600px] h-[600px] bg-[#00ea77]/10 rounded-full blur-[150px] pointer-events-none"></div>
        
        <div className="max-w-4xl w-full relative z-10 text-center">
          <Shield className="w-16 h-16 text-[#00ea77] mx-auto mb-6" />
          <h1 className="text-4xl md:text-5xl font-extrabold mb-6">Enterprise-Grade Security</h1>
          <p className="text-xl text-slate-400 mb-12">Built to meet top-tier financial compliance standards. Your data is always protected and secure.</p>
          
          <div className="grid md:grid-cols-2 gap-6 text-left mb-12">
            <div className="bg-[#111] p-8 border border-white/10 rounded-3xl">
              <Lock className="w-8 h-8 text-white mb-4" />
              <h3 className="text-xl font-bold mb-2">Industry-Standard Encryption</h3>
              <p className="text-sm text-slate-400">All your financial data, including invoices and receipts, is encrypted both at rest and in transit using industry-standard protocols to ensure maximum security.</p>
            </div>
            <div className="bg-[#111] p-8 border border-white/10 rounded-3xl">
              <FileKey className="w-8 h-8 text-white mb-4" />
              <h3 className="text-xl font-bold mb-2">Role-Based Access</h3>
              <p className="text-sm text-slate-400">Business owners have full control over what their staff can see and do, ensuring sensitive financial information remains restricted to authorized personnel only.</p>
            </div>
          </div>

          <div className="p-8 border-2 border-[#00ea77]/30 bg-[#00ea77]/5 rounded-3xl text-left">
             <h2 className="text-2xl font-bold text-white mb-4">Reliable Infrastructure</h2>
             <p className="text-slate-300 leading-relaxed max-w-2xl">UdyamMitra is hosted on robust cloud infrastructure, ensuring 99.99% uptime. To comply with data residency requirements, all Indian user data is securely backed up and stored in servers located within India.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
