'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import { ArrowLeft, UploadCloud, FileText, Zap, Camera, Loader2, Image as ImageIcon } from 'lucide-react';
import Link from 'next/link';

interface ScannedInvoiceItem {
  name?: string;
  quantity?: number;
  rate?: number;
  taxRate?: number;
}

interface ScannedInvoice {
  vendorName?: string;
  number?: string;
  date?: string;
  items?: ScannedInvoiceItem[];
}

export default function AIImportPurchasesPage() {
  const router = useRouter();
  const { businessId } = useAuth();
  const { addTransaction } = useTransactionStore();
  const { parties } = useMasterDataStore();
  const { addNotification } = useNotificationStore();
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [fileType, setFileType] = useState<'image' | 'pdf' | 'csv' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      addNotification("File size must be less than 5MB", "error");
      return;
    }

    const isPdf = file.type === 'application/pdf';
    const isCsv = file.type === 'text/csv' || file.name.endsWith('.csv');
    const isImage = file.type.startsWith('image/');

    if (!isPdf && !isImage && !isCsv) {
      addNotification("Only PDF, Image, or CSV files are supported", "error");
      return;
    }

    setFileType(isPdf ? 'pdf' : isCsv ? 'csv' : 'image');
    
    // Create preview
    if (isImage) {
      setFilePreview(URL.createObjectURL(file));
    } else {
      setFilePreview(null); // No direct preview for PDF/CSV in this simple UI
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64Str = event.target?.result as string;
      await processWithAI(base64Str);
    };
    reader.readAsDataURL(file);
  };

  const processWithAI = async (fileBase64: string) => {
    setIsProcessing(true);
    addNotification("Analyzing receipt with AI...", "info");

    try {
      const res = await fetch('/api/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileBase64 })
      });

      if (!res.ok) {
        throw new Error(await res.text() || 'Failed to process image');
      }

      const data = await res.json();
      let parsedData;
      try {
        const rawText = data.result || '{}';
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        parsedData = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);
      } catch (e) {
        console.error("Parse error:", data.result, e);
        throw new Error("Failed to parse AI response into structured invoice format");
      }

      // Convert AI output to Draft Invoice
      await createDraftInvoice(parsedData);

    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.warn("AI Import failed:", errorMsg);
      addNotification(errorMsg || "AI Analysis failed", "error");
      setIsProcessing(false);
      setFilePreview(null);
      setFileType(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const createDraftInvoice = async (aiData: ScannedInvoice) => {
    try {
      // 1. Try to match vendor by name, otherwise default to a 'walk-in' / unknown
      const vendorName = aiData.vendorName || "Unknown Vendor";
      const matchedVendor = parties.find(p => p.type === 'vendor' && p.name.toLowerCase().includes(vendorName.toLowerCase()));

      const draftItems = (aiData.items || []).map((item: ScannedInvoiceItem) => {
        const qty = item.quantity || 1;
        const rate = item.rate || 0;
        const taxRate = item.taxRate || 0;
        const netAmount = qty * rate;
        const taxAmount = (netAmount * taxRate) / 100;
        
        return {
          itemId: '', // Will need human to map it to existing items
          name: item.name || 'Unknown Item',
          quantity: qty,
          rate: rate,
          discount: 0,
          taxRate: taxRate,
          taxAmount: taxAmount,
          totalAmount: netAmount + taxAmount,
          netAmount: netAmount
        };
      });

      const subTotal = draftItems.reduce((sum: number, i) => sum + i.netAmount, 0);
      const taxAmountTotal = draftItems.reduce((sum: number, i) => sum + i.taxAmount, 0);
      const grandTotal = subTotal + taxAmountTotal;

      const draftInvoice = {
        type: 'purchase_invoice' as const,
        number: aiData.number || `PI-AI-${Date.now().toString().slice(-4)}`,
        date: aiData.date ? new Date(aiData.date).toISOString() : new Date().toISOString(),
        partyId: matchedVendor ? matchedVendor.id : 'walk-in',
        partyName: vendorName,
        items: draftItems.length > 0 ? draftItems : [{ itemId: '', name: '', quantity: 1, rate: 0, discount: 0, taxRate: 0, taxAmount: 0, totalAmount: 0, netAmount: 0 }],
        subTotal,
        taxAmountTotal,
        discountTotal: 0,
        grandTotal,
        amountPaid: 0,
        status: 'draft' as const,
        tags: ['AI Generated'],
        category: 'Scanned Receipt'
      };

      const docId = await addTransaction(draftInvoice);
      
      addNotification("Draft created! Please verify details.", "success");
      router.push(`/purchases/new?editId=${docId}`);

    } catch (error) {
      console.error(error);
      throw new Error("Failed to create draft invoice");
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24 pt-4">
      <div className="flex items-center gap-4 mb-8">
        <Link
          href="/purchases"
          className="p-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-full transition"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-3xl font-heading font-semibold tracking-tight text-white flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-brand-primary/10 flex items-center justify-center border border-brand-primary/20">
              <Zap className="w-5 h-5 text-brand-primary" />
            </span>
            AI Receipt Scanner
          </h1>
          <p className="text-sm font-medium text-zinc-400 mt-1">Upload a PDF or Image of a bill to auto-fill details.</p>
        </div>
      </div>

      <div className="bg-[#0A0A0A] rounded-2xl shadow-sm border border-white/[0.04] p-8 md:p-12">
        {!isProcessing ? (
          <div 
            className="border-2 border-dashed border-brand-primary/30 rounded-2xl p-12 flex flex-col items-center justify-center text-center cursor-pointer hover:bg-brand-primary/5 transition-colors relative"
            onClick={() => fileInputRef.current?.click()}
          >
            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden" 
              accept="image/*,application/pdf,text/csv,.csv"
              onChange={handleFileUpload}
            />
            
            <div className="flex gap-4 mb-6">
              <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500">
                <FileText className="w-8 h-8" />
              </div>
              <div className="w-16 h-16 rounded-2xl bg-[#00FFA3]/10 border border-[#00FFA3]/20 flex items-center justify-center text-[#00FFA3]">
                <ImageIcon className="w-8 h-8" />
              </div>
            </div>
            
            <h3 className="text-2xl font-bold text-white mb-2 font-heading">Drop your file here</h3>
            <p className="text-zinc-400 font-medium max-w-sm mb-8">
              Supports PDF invoices, scanned receipts, or hand-written bills. We&apos;ll extract the details into a draft.
            </p>

            <button className="flex items-center gap-2 bg-brand-primary text-black font-heading font-semibold px-6 py-3 rounded-xl hover:bg-brand-primary/90 transition-all active:scale-[0.98] shadow-sm">
              <UploadCloud className="w-5 h-5" /> Browse Files
            </button>
            <p className="text-[10px] uppercase tracking-[0.2em] font-mono font-semibold text-zinc-500 mt-4">Max size: 5MB</p>
          </div>
        ) : (
          <div className="border border-white/[0.04] rounded-2xl p-12 flex flex-col items-center justify-center text-center bg-white/[0.02]">
            {filePreview && fileType === 'image' && (
              <div className="mb-8 relative w-48 h-48 rounded-xl overflow-hidden border border-white/10 opacity-50">
                <img src={filePreview} alt="Preview" className="w-full h-full object-cover grayscale" />
              </div>
            )}
            
            {(fileType === 'pdf' || fileType === 'csv') && (
              <div className="mb-8 w-24 h-24 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500">
                <FileText className="w-10 h-10" />
              </div>
            )}

            <Loader2 className="w-10 h-10 text-brand-primary animate-spin mb-4" />
            <h3 className="text-xl font-bold text-white mb-2 font-heading animate-pulse">Analyzing Document</h3>
            <p className="text-zinc-400 font-medium">Extracting line items, vendor details, and taxes...</p>
          </div>
        )}
      </div>
      
      {/* Education block */}
      <div className="bg-brand-primary/5 border border-brand-primary/20 rounded-2xl p-6 flex gap-4">
        <div className="w-10 h-10 rounded-xl bg-brand-primary/10 flex items-center justify-center text-brand-primary flex-shrink-0">
           <Zap className="w-5 h-5 fill-current" />
        </div>
        <div>
          <h4 className="text-brand-primary font-bold mb-1">How it works</h4>
          <p className="text-zinc-300 text-sm leading-relaxed">
            Our AI (powered by NVIDIA AI) reads the text from your uploaded document. It identifies the vendor name, invoice date, number, and breaks down the line items. 
            <strong> The AI will create a &apos;Draft&apos; invoice.</strong> It will not update your stock or accounting books until you manually review and save the draft.
          </p>
        </div>
      </div>
    </div>
  );
}
