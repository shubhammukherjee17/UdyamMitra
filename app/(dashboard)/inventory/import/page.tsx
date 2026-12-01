'use client';

import { workspaceRevision } from '@/lib/workspace/revision';
import { useAuth } from '@/hooks/useAuth';
import { maxAiScanFileBytes, postWorkspaceAI } from '@/lib/ai/client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { ArrowLeft, Download, Upload, AlertCircle, FileText, Sparkles, Image as ImageIcon, FileSpreadsheet, Loader2, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { parseSafeJSON } from '@/lib/utils';
import { Item } from '@/types';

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

interface ImportRow {
  name: string;
  type: 'product' | 'service';
  salePrice: number;
  purchasePrice: number;
  taxRate: number;
  openingStock: number;
  lowStockAlertLimit: number;
  unit: string;
}

export default function ImportItemsPage() {
  const { user, businessId } = useAuth();
  const router = useRouter();
  const { addItem } = useMasterDataStore();
  const { addNotification } = useNotificationStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [fileType, setFileType] = useState<'csv' | 'excel' | 'pdf' | 'image' | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    const selectedFile = e.target.files[0];
    setFile(selectedFile);
    setErrors([]);
    setImportRows([]);

    const name = selectedFile.name.toLowerCase();
    if (name.endsWith('.csv')) {
      setFileType('csv');
      parseCSV(selectedFile);
    } else if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
      setFileType('excel');
      parseExcel(selectedFile);
    } else if (name.endsWith('.pdf')) {
      setFileType('pdf');
      parseWithAI(selectedFile);
    } else if (name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp')) {
      setFileType('image');
      parseWithAI(selectedFile);
    } else {
      setErrors(['Unsupported file format. Please upload CSV, Excel (.xlsx/.xls), PDF, or Image (.jpg/.png/.webp).']);
    }
  };

  const parseCSV = (file: File) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (results.errors.length > 0) {
          setErrors(results.errors.map(err => err.message));
          return;
        }
        const parsedRows: ImportRow[] = (results.data as Record<string, string>[]).map((row, i) => {
          const name = row['Item Name (Required)'] || row['Item Name'] || row['Name'] || row['name'] || `Item ${i + 1}`;
          const typeStr = (row['Type (product/service)'] || row['Type'] || row['type'] || 'product').toLowerCase();
          return {
            name: name.trim(),
            type: typeStr.includes('service') ? 'service' : 'product',
            salePrice: parseFloat(row['Sale Price (₹)'] || row['Sale Price'] || row['salePrice'] || '0') || 0,
            purchasePrice: parseFloat(row['Purchase Price (₹)'] || row['Purchase Price'] || row['purchasePrice'] || '0') || 0,
            taxRate: parseFloat(row['Tax Rate (%)'] || row['Tax Rate'] || row['taxRate'] || '0') || 0,
            openingStock: parseFloat(row['Opening Stock'] || row['openingStock'] || '0') || 0,
            lowStockAlertLimit: parseFloat(row['Low Stock Alert Limit'] || row['lowStockAlertLimit'] || '5') || 5,
            unit: (row['Unit (e.g. pcs, kg)'] || row['Unit'] || row['unit'] || 'pcs').trim()
          };
        });

        setImportRows(parsedRows);
        addNotification(`Parsed ${parsedRows.length} items from CSV file`, 'info');
      },
      error: (error) => setErrors([error.message])
    });
  };

  const parseExcel = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const jsonData = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet);

      const parsedRows: ImportRow[] = jsonData.map((row, i) => {
        const name = row['Item Name (Required)'] || row['Item Name'] || row['Name'] || row['name'] || row['Title'] || `Item ${i + 1}`;
        const typeStr = String(row['Type (product/service)'] || row['Type'] || row['type'] || 'product').toLowerCase();
        return {
          name: String(name).trim(),
          type: typeStr.includes('service') ? 'service' : 'product',
          salePrice: parseFloat(row['Sale Price (₹)'] || row['Sale Price'] || row['salePrice'] || row['MRP'] || '0') || 0,
          purchasePrice: parseFloat(row['Purchase Price (₹)'] || row['Purchase Price'] || row['purchasePrice'] || row['Cost'] || '0') || 0,
          taxRate: parseFloat(row['Tax Rate (%)'] || row['Tax Rate'] || row['taxRate'] || row['GST'] || '0') || 0,
          openingStock: parseFloat(row['Opening Stock'] || row['openingStock'] || row['Qty'] || '0') || 0,
          lowStockAlertLimit: parseFloat(row['Low Stock Alert Limit'] || row['lowStockAlertLimit'] || '5') || 5,
          unit: String(row['Unit (e.g. pcs, kg)'] || row['Unit'] || row['unit'] || 'pcs').trim()
        };
      });

      setImportRows(parsedRows);
      addNotification(`Parsed ${parsedRows.length} items from Excel sheet`, 'info');
    } catch (e: unknown) {
      console.error("Excel parse error:", e);
      setErrors(['Failed to read Excel file. Please ensure it is a valid .xlsx or .xls file.']);
    }
  };

  const parseWithAI = (file: File) => {
    if (file.size > maxAiScanFileBytes) {
      setErrors(['Choose a document under 3 MB.']);
      return;
    }
    const isCurrent = workspaceRevision.capture();
    setIsAnalyzingAI(true);
    addNotification("Analyzing document/photo with AI OCR...", "info");

    const reader = new FileReader();
    reader.onload = async (event) => {
      if (!isCurrent()) return;
      try {
        const base64Str = event.target?.result as string;
        const data = await postWorkspaceAI('/api/vision', user, businessId, { mode: 'bulk_items', fileBase64: base64Str });

        const parsed = parseSafeJSON<{ items?: ImportRow[] }>(data.result);
        const extractedItems = parsed.items || [];

        if (extractedItems.length === 0) {
          setErrors(['No product items found in document/image. Please upload a clear catalog or invoice photo.']);
        } else {
          const formattedItems: ImportRow[] = extractedItems.map((item, i) => ({
            name: item.name || `Scanned Item ${i + 1}`,
            type: item.type === 'service' ? 'service' : 'product',
            salePrice: Number(item.salePrice) || 0,
            purchasePrice: Number(item.purchasePrice) || 0,
            taxRate: Number(item.taxRate) || 0,
            openingStock: Number(item.openingStock) || 0,
            lowStockAlertLimit: Number(item.lowStockAlertLimit) || 5,
            unit: item.unit || 'pcs'
          }));

          setImportRows(formattedItems);
          addNotification(`✨ AI extracted ${formattedItems.length} products from ${file.name}!`, 'success');
        }
      } catch (err: unknown) {
        if (isCurrent()) setErrors([err instanceof Error ? err.message : 'AI document analysis failed.']);
      } finally {
        setIsAnalyzingAI(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImport = async () => {
    const isCurrent = workspaceRevision.capture();
    if (importRows.length === 0) return;

    setIsProcessing(true);
    setErrors([]);

    let successCount = 0;
    let failCount = 0;
    const newErrors: string[] = [];

    for (let i = 0; i < importRows.length; i++) {
      if (!isCurrent()) return;
      const row = importRows[i];
      if (!row.name) {
        failCount++;
        newErrors.push(`Row ${i + 1}: Item Name is required.`);
        continue;
      }

      try {
        await addItem({
          name: row.name,
          type: row.type,
          description: 'Imported Item',
          salePrice: row.salePrice,
          purchasePrice: row.purchasePrice,
          taxRate: row.taxRate,
          openingStock: row.openingStock,
          lowStockAlertLimit: row.lowStockAlertLimit,
          unit: row.unit,
          stockByGodown: []
        });
        successCount++;
      } catch (e: unknown) {
        failCount++;
        const errorMsg = e instanceof Error ? e.message : String(e);
        newErrors.push(`Row ${i + 1}: Failed to import ${row.name}. ${errorMsg}`);
      }
    }

    if (!isCurrent()) return;
    if (successCount > 0) {
      addNotification(`Successfully imported ${successCount} items to inventory!`, 'success');
    }
    if (failCount > 0) {
      setErrors(newErrors);
      addNotification(`Failed to import ${failCount} items. Check errors below.`, 'warning');
    }

    if (failCount === 0) {
      router.push('/inventory');
    }
    setIsProcessing(false);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-24 pt-4">
      <div className="flex items-center gap-4">
        <Link
          href="/inventory"
          className="p-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-full transition"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center">
              <Upload className="w-4 h-4 text-emerald-400" />
            </span>
            Import Items (CSV, Excel, PDF & Images)
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">Import bulk products using Excel/CSV spreadsheets or AI document scanning</p>
        </div>
      </div>

      {/* Support Format Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#111] p-4 rounded-xl border border-white/5 flex items-center gap-3">
          <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase">Excel (.xlsx/.xls)</h4>
            <p className="text-[11px] text-slate-400">Spreadsheet table</p>
          </div>
        </div>

        <div className="bg-[#111] p-4 rounded-xl border border-white/5 flex items-center gap-3">
          <div className="p-2 bg-blue-500/10 text-blue-400 rounded-lg">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase">CSV Format</h4>
            <p className="text-[11px] text-slate-400">Standard CSV file</p>
          </div>
        </div>

        <div className="bg-[#111] p-4 rounded-xl border border-white/5 flex items-center gap-3">
          <div className="p-2 bg-purple-500/10 text-purple-400 rounded-lg">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase">PDF Catalogs</h4>
            <p className="text-[11px] text-slate-400">AI text extraction</p>
          </div>
        </div>

        <div className="bg-[#111] p-4 rounded-xl border border-white/5 flex items-center gap-3">
          <div className="p-2 bg-amber-500/10 text-amber-400 rounded-lg">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase">Bill / Product Image</h4>
            <p className="text-[11px] text-slate-400">AI Vision OCR scan</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Download Template */}
        <div className="bg-[#111] p-6 rounded-2xl shadow-sm border border-white/10 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <h3 className="font-bold text-white text-base flex items-center gap-2">
              <Download className="w-4 h-4 text-blue-400" /> Option A: Download Template
            </h3>
            <p className="text-slate-400 text-xs leading-relaxed">
              Download our ready-to-use CSV template for bulk editing in Microsoft Excel or Google Sheets.
            </p>
          </div>
          <button 
            onClick={handleDownloadTemplate}
            className="w-full py-2.5 bg-white/5 border border-white/10 hover:bg-white/10 text-white rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" /> Download Sample CSV Template
          </button>
        </div>

        {/* Upload File */}
        <div className="bg-[#111] p-6 rounded-2xl shadow-sm border border-white/10 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <h3 className="font-bold text-white text-base flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400" /> Option B: Upload Document / File
            </h3>
            <p className="text-slate-400 text-xs leading-relaxed">
              Select any Excel (`.xlsx`), CSV (`.csv`), PDF (`.pdf`), or Image (`.jpg`/`.png`) to auto-parse products.
            </p>
          </div>
          <div>
            <input 
              type="file" 
              ref={fileInputRef}
              accept=".csv,.xlsx,.xls,.pdf,image/*" 
              className="hidden" 
              onChange={handleFileSelect} 
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzingAI}
              className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {isAnalyzingAI ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyzing File with AI OCR...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  {file ? `Change File (${file.name})` : 'Choose File (Excel, CSV, PDF, Image)'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Errors */}
      {errors.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4">
          <h4 className="flex items-center gap-2 text-red-500 font-bold mb-2 text-sm">
            <AlertCircle className="w-4 h-4" /> Import Errors
          </h4>
          <ul className="list-disc list-inside text-xs text-red-400 space-y-1">
            {errors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Preview Table */}
      {importRows.length > 0 && (
        <div className="bg-[#111] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
          <div className="p-4 border-b border-white/10 bg-[#0a0a0a] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-white text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Parsed Items Ready for Import ({importRows.length})
              </h3>
              <p className="text-[11px] text-slate-400">Review products extracted from your file before saving to database</p>
            </div>
            <button
              onClick={handleImport}
              disabled={isProcessing}
              className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs rounded-xl transition-all flex items-center gap-2 disabled:opacity-50 shadow-sm"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Importing to Database...
                </>
              ) : (
                <>
                  Confirm Import ({importRows.length} Items)
                </>
              )}
            </button>
          </div>
          <div className="overflow-x-auto p-4 max-h-[350px]">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="text-[11px] uppercase text-slate-500 border-b border-white/10 sticky top-0 bg-[#111]">
                <tr>
                  <th className="pb-2 pr-4">#</th>
                  <th className="pb-2 pr-4">Item Name</th>
                  <th className="pb-2 pr-4">Type</th>
                  <th className="pb-2 pr-4">Sale Price</th>
                  <th className="pb-2 pr-4">Purchase Price</th>
                  <th className="pb-2 pr-4">GST %</th>
                  <th className="pb-2 pr-4">Stock</th>
                  <th className="pb-2 pr-4">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-medium">
                {importRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-4 text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 pr-4 text-white font-bold">{row.name}</td>
                    <td className="py-2.5 pr-4 capitalize">{row.type}</td>
                    <td className="py-2.5 pr-4 text-emerald-400 font-semibold">₹{row.salePrice}</td>
                    <td className="py-2.5 pr-4">₹{row.purchasePrice}</td>
                    <td className="py-2.5 pr-4">{row.taxRate}%</td>
                    <td className="py-2.5 pr-4">{row.openingStock}</td>
                    <td className="py-2.5 pr-4 uppercase">{row.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
