'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import Papa from 'papaparse';
import { ArrowLeft, Download, Upload, AlertCircle, FileText } from 'lucide-react';
import Link from 'next/link';

const TEMPLATE_HEADERS = [
  'Item Name (Required)',
  'Type (product/service)',
  'Sale Price (₹)',
  'Purchase Price (₹)',
  'Tax Rate (%)',
  'Opening Stock',
  'Low Stock Alert Limit',
  'Unit (e.g. pcs, kg)'
];

export default function ImportItemsPage() {
  const router = useRouter();
  const { addItem } = useMasterDataStore();
  const { addNotification } = useNotificationStore();
  
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewData, setPreviewData] = useState<Record<string, string>[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  const handleDownloadTemplate = () => {
    const csvContent = "data:text/csv;charset=utf-8," + TEMPLATE_HEADERS.join(",") + "\nExample Product,product,500,300,18,50,10,pcs";
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "UdyamMitra_Item_Import_Template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setErrors([]);
      setPreviewData([]);
      
      Papa.parse(selectedFile, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          if (results.errors.length > 0) {
            setErrors(results.errors.map(err => err.message));
          } else {
            // Validate headers
            const headers = results.meta.fields || [];
            const missingHeaders = TEMPLATE_HEADERS.filter(h => !headers.includes(h));
            
            if (missingHeaders.length > 0) {
              setErrors([`Invalid template. Missing columns: ${missingHeaders.join(', ')}`]);
            } else {
              setPreviewData(results.data.slice(0, 5) as Record<string, string>[]); // Show max 5 preview rows
            }
          }
        },
        error: (error) => {
          setErrors([error.message]);
        }
      });
    }
  };

  const handleImport = async () => {
    if (!file) return;

    setIsProcessing(true);
    setErrors([]);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const rows = results.data as Record<string, string>[];
        let successCount = 0;
        let failCount = 0;
        const newErrors: string[] = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const name = row['Item Name (Required)']?.trim();
          
          if (!name) {
            failCount++;
            newErrors.push(`Row ${i + 2}: Item Name is required.`);
            continue;
          }

          const typeStr = row['Type (product/service)']?.trim().toLowerCase();
          const type = (typeStr === 'service') ? 'service' : 'product';
          
          try {
            await addItem({
              name,
              type,
              description: '',
              salePrice: parseFloat(row['Sale Price (₹)'] || '0'),
              purchasePrice: parseFloat(row['Purchase Price (₹)'] || '0'),
              taxRate: parseFloat(row['Tax Rate (%)'] || '0'),
              openingStock: parseFloat(row['Opening Stock'] || '0'),
              lowStockAlertLimit: parseFloat(row['Low Stock Alert Limit'] || '0'),
              unit: row['Unit (e.g. pcs, kg)']?.trim() || 'pcs',
              stockByGodown: [] // Initially empty, could be extended later
            });
            successCount++;
          } catch (e: unknown) {
            failCount++;
            const errorMsg = e instanceof Error ? e.message : String(e);
            newErrors.push(`Row ${i + 2}: Failed to import ${name}. ${errorMsg}`);
          }
        }

        if (successCount > 0) {
          addNotification(`Successfully imported ${successCount} items.`, 'success');
        }
        if (failCount > 0) {
          setErrors(newErrors);
          addNotification(`Failed to import ${failCount} items. Check errors below.`, 'warning');
        }

        if (failCount === 0) {
          router.push('/inventory');
        }
        setIsProcessing(false);
      }
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24">
      <div className="flex items-center gap-4">
        <Link
          href="/inventory"
          className="p-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-full transition"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-[#00FFA3]/10 flex items-center justify-center">
              <Upload className="w-4 h-4 text-[#00FFA3]" />
            </span>
            Import Items via CSV
          </h1>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Step 1 */}
        <div className="bg-[#111] p-6 rounded-2xl shadow-sm border border-white/10 flex flex-col items-center justify-center text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-500">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-white text-lg">Step 1: Download Template</h3>
            <p className="text-slate-400 text-sm mt-1 mb-4">Download the strict CSV template format. Do not change the column headers.</p>
            <button 
              onClick={handleDownloadTemplate}
              className="px-6 py-2.5 bg-white/5 border border-white/10 hover:bg-white/10 text-white rounded-lg font-semibold text-sm transition-colors flex items-center gap-2 mx-auto"
            >
              <Download className="w-4 h-4" /> Download Template
            </button>
          </div>
        </div>

        {/* Step 2 */}
        <div className="bg-[#111] p-6 rounded-2xl shadow-sm border border-white/10 flex flex-col items-center justify-center text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#00FFA3]/10 flex items-center justify-center text-[#00FFA3]">
            <Upload className="w-6 h-6" />
          </div>
          <div className="w-full">
            <h3 className="font-bold text-white text-lg">Step 2: Upload CSV</h3>
            <p className="text-slate-400 text-sm mt-1 mb-4">Upload the filled CSV file to import items.</p>
            
            <label className="cursor-pointer px-6 py-2.5 bg-[#00FFA3] hover:bg-[#00ffa3]/90 text-black rounded-lg font-semibold text-sm transition-colors flex items-center gap-2 mx-auto w-fit">
              <Upload className="w-4 h-4" /> {file ? file.name : 'Select CSV File'}
              <input type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
            </label>
          </div>
        </div>
      </div>

      {/* Errors */}
      {errors.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4">
          <h4 className="flex items-center gap-2 text-red-500 font-bold mb-2">
            <AlertCircle className="w-4 h-4" /> Import Errors
          </h4>
          <ul className="list-disc list-inside text-sm text-red-400 space-y-1">
            {errors.slice(0, 10).map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
            {errors.length > 10 && <li>...and {errors.length - 10} more errors.</li>}
          </ul>
        </div>
      )}

      {/* Preview */}
      {previewData.length > 0 && errors.length === 0 && (
        <div className="bg-[#111] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
          <div className="p-4 border-b border-white/10 bg-[#0a0a0a] flex justify-between items-center">
            <h3 className="font-bold text-white text-sm">Data Preview (First 5 Rows)</h3>
          </div>
          <div className="overflow-x-auto p-4">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase text-slate-500 border-b border-white/10">
                <tr>
                  <th className="pb-2 pr-4">Item Name</th>
                  <th className="pb-2 pr-4">Type</th>
                  <th className="pb-2 pr-4">Sale P.</th>
                  <th className="pb-2 pr-4">Purc P.</th>
                  <th className="pb-2 pr-4">Tax %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {previewData.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-4">{row['Item Name (Required)']}</td>
                    <td className="py-2 pr-4">{row['Type (product/service)']}</td>
                    <td className="py-2 pr-4">₹{row['Sale Price (₹)']}</td>
                    <td className="py-2 pr-4">₹{row['Purchase Price (₹)']}</td>
                    <td className="py-2 pr-4">{row['Tax Rate (%)']}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-4 border-t border-white/10 bg-[#0a0a0a] flex justify-end">
             <button
               onClick={handleImport}
               disabled={isProcessing}
               className="px-6 py-2.5 bg-[#00FFA3] hover:bg-[#00ffa3]/90 text-black font-bold rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50"
             >
               {isProcessing ? 'Importing...' : 'Confirm Import'}
             </button>
          </div>
        </div>
      )}
    </div>
  );
}
