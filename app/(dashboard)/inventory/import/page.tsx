'use client';

import { workspaceRevision } from '@/lib/workspace/revision';
import { useAuth } from '@/hooks/useAuth';
import { scanWorkspaceFile } from '@/lib/ai/client';

import { useState, useRef } from 'react';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import Papa from 'papaparse';
import { ArrowLeft, Download, Upload, AlertCircle, FileText, Sparkles, Image as ImageIcon, FileSpreadsheet, Loader2, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { itemKeys } from '@/lib/import/identity';
import { itemCatalogColumns, parseItemRow } from '@/lib/import/itemRows';
import { itemDisplayName } from '@/lib/inventory/catalog';
const scanDefaults = {
  type: 'type', salePrice: 'sale price', purchasePrice: 'purchase price', taxRate: 'GST',
  openingStock: 'stock', lowStockAlertLimit: 'low-stock limit', unit: 'unit',
} as const;

type PreviewRow = ReturnType<typeof parseItemRow> & {
  sourceRow: number;
  token: string;
  status?: 'saved' | 'duplicate' | 'failed';
  error?: string;
  defaultFields?: string[];
};

export default function ImportItemsPage() {
  const { user, businessId } = useAuth();
  const { importItem, fetchData } = useMasterDataStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [importRows, setImportRows] = useState<PreviewRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  const counts = {
    saved: importRows.filter(row => row.status === 'saved').length,
    ready: importRows.filter(row => !row.issue && row.status !== 'saved' && row.status !== 'duplicate').length,
  };

  const handleDownloadTemplate = () => {
    const csv = Papa.unparse([itemCatalogColumns, ['Example Product', 'product', 500, 300, 18, 50, 10, 'PCS',
      '', '001234567890', 'Blue', 'BATCH-01', '', 'BOX', 12]]);
    const link = document.createElement('a');
    link.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    link.download = 'UdyamMitra_Item_Import_Template.csv';
    link.click();
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected || busy.current) return;
    busy.current = true;
    const isCurrent = workspaceRevision.capture();
    setFile(selected);
    setErrors([]);
    setImportRows([]);
    setIsReading(true);
    try {
      const filename = selected.name.toLowerCase();
      let rawRows: { raw: Record<string, unknown>; sourceRow: number; issue?: string; defaultFields?: string[] }[];
      if (filename.endsWith('.csv')) {
        const csv = Papa.parse<Record<string, unknown>>(await selected.text(), { header: true });
        const errorsByRow = new Map(csv.errors.filter(error => error.type === 'FieldMismatch').map(error => [error.row, error.message]));
        if (csv.errors.some(error => error.type === 'Quotes')) throw new Error('The CSV contains an unclosed or invalid quote.');
        rawRows = csv.data.flatMap((raw, index) => Object.values(raw).some(value => String(value ?? '').trim())
          ? [{ raw, sourceRow: index + 2, issue: errorsByRow.get(index) }] : []);
      } else if (/\.xlsx?$/.test(filename)) {
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(await selected.arrayBuffer(), { type: 'array', sheets: 0 });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        rawRows = sheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet).map((raw, index) => ({
          raw, sourceRow: typeof raw.__rowNum__ === 'number' ? raw.__rowNum__ + 1 : index + 2,
        })) : [];
      } else if (/\.(pdf|png|jpe?g|webp)$/.test(filename)) {
        const { items } = await scanWorkspaceFile(selected, 'bulk_items', user, businessId);
        rawRows = items.map((raw, index) => ({
          raw, sourceRow: index + 1,
          defaultFields: Object.entries(scanDefaults).filter(([key]) => raw[key as keyof typeof scanDefaults] === undefined).map(([, label]) => label),
        }));
      } else {
        throw new Error('Choose a CSV, Excel, PDF, or supported image file.');
      }
      if (!isCurrent()) return;
      const seen = new Set(useMasterDataStore.getState().items.flatMap(itemKeys));
      setImportRows(rawRows.map(({ raw, sourceRow, defaultFields, issue: parseError }) => {
        const { item, issue } = parseItemRow(raw);
        const keys = itemKeys(item);
        const duplicate = !parseError && !issue && keys.some(key => seen.has(key));
        if (!parseError && !issue && !duplicate) keys.forEach(key => seen.add(key));
        return { item, sourceRow, defaultFields, issue: parseError || issue, token: crypto.randomUUID(), status: duplicate ? 'duplicate' : undefined };
      }));
      if (!rawRows.length) setErrors(['No item rows were found in this file.']);
    } catch (error) {
      if (isCurrent()) setErrors([error instanceof Error ? error.message : 'Could not read this file.']);
    } finally {
      busy.current = false;
      setIsReading(false);
    }
  };

  const handleImport = async () => {
    if (busy.current || !counts.ready) return;
    busy.current = true;
    const isCurrent = workspaceRevision.capture();
    setIsProcessing(true);
    try {
      for (const row of importRows) {
        if (!isCurrent()) return;
        if (row.issue || row.status === 'saved' || row.status === 'duplicate') continue;
        let status: PreviewRow['status'];
        let error = '';
        try {
          const result = await importItem(row.item, row.token);
          if (result === 'cancelled' || !isCurrent()) return;
          status = result;
        } catch (err) {
          status = 'failed';
          error = err instanceof Error ? err.message : 'Could not save this row.';
        }
        setImportRows(current => current.map(entry => entry.token === row.token ? { ...entry, status, error } : entry));
      }
      if (isCurrent()) await fetchData();
    } finally {
      busy.current = false;
      setIsProcessing(false);
    }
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
          <p className="text-xs text-slate-400 mt-0.5">Excel and CSV are parsed locally. Choosing a PDF or image starts AI scanning and may send the file or its text to NVIDIA. Remove private details first.</p>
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
              disabled={isReading || isProcessing}
              className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {isReading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Reading file...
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
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Item preview ({counts.ready} ready, {counts.saved} saved)
              </h3>
              <p className="text-[11px] text-slate-400">Review products extracted from your file before saving to database</p>
            </div>
            <button
              onClick={handleImport}
              disabled={isProcessing || counts.ready === 0}
              className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs rounded-xl transition-all flex items-center gap-2 disabled:opacity-50 shadow-sm"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Importing to Database...
                </>
              ) : (
                <>
                  Import {counts.ready} Items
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
                  <th className="pb-2 pr-4">Unit</th><th className="pb-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-medium">
                {importRows.map(({ item: row, sourceRow, token, status, issue, error, defaultFields }) => (
                  <tr key={token} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-4 text-slate-500">{sourceRow}</td>
                    <td className="py-2.5 pr-4 text-white font-bold">{itemDisplayName(row) || '—'}
                      {row.barcode && <div className="text-slate-400">{row.barcode}</div>}
                      {row.batchExpiry && <div className="text-slate-400">Expiry {row.batchExpiry}</div>}
                      {row.alternateUnit && <div className="text-slate-400">1 {row.alternateUnit} = {row.unitsPerAlternate} {row.unit}</div>}
                    </td>
                    <td className="py-2.5 pr-4 capitalize">{row.type}</td>
                    <td className="py-2.5 pr-4 text-emerald-400 font-semibold">₹{row.salePrice}</td>
                    <td className="py-2.5 pr-4">₹{row.purchasePrice}</td>
                    <td className="py-2.5 pr-4">{row.taxRate}%</td>
                    <td className="py-2.5 pr-4">{row.openingStock}</td>
                    <td className="py-2.5 pr-4 uppercase">{row.unit}</td>
                    <td className="py-2.5">
                      {issue || (status === 'duplicate' ? 'Duplicate item' : status === 'failed' ? error : status === 'saved' ? 'Saved' : 'Ready')}
                      {Boolean(defaultFields?.length) && <p className="mt-1 text-amber-300">Defaults used for {defaultFields?.join(', ')}</p>}
                    </td>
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
