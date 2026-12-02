'use client';

import { workspaceRevision } from '@/lib/workspace/revision';

import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Smartphone,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  Search,
  Check,
  Trash2,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Download,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import type { Party } from '@/types';
import { contactIssue, contactKeys } from '@/lib/import/identity';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import {
  ParsedContactDraft,
  parseVCardContent,
  normalizePhoneNumber,
  openNativeContactPicker,
  isNativeContactPickerSupported
} from '@/lib/import/vcardParser';
import {
  parseContactsSpreadsheet,
  downloadContactTemplate
} from '@/lib/import/contactSpreadsheetParser';

interface ContactImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingParties: Party[];
  initialContacts?: ParsedContactDraft[];
  onImportSuccess: (importedCount: number) => void;
}

type SourceTab = 'phone' | 'spreadsheet';
type FilterMode = 'all' | 'new' | 'duplicate';

export function ContactImportModal({
  isOpen,
  onClose,
  existingParties,
  initialContacts,
  onImportSuccess,
}: ContactImportModalProps) {
  const [activeTab, setActiveTab] = useState<SourceTab>('phone');
  const [draftContacts, setDraftContacts] = useState<ParsedContactDraft[]>([]);
  const [defaultType, setDefaultType] = useState<'customer' | 'vendor'>('customer');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [isPwa, setIsPwa] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const vcfInputRef = useRef<HTMLInputElement>(null);

  // Check Web Contact Picker API support
  const isContactPickerSupported = isNativeContactPickerSupported();

  // Detect standalone PWA mode
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
      setIsPwa(isStandalone);
    }
  }, []);

  const { importParty, fetchData } = useMasterDataStore();
  const busy = useRef(false);
  const [savedRows, setSavedRows] = useState<string[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [skippedRows, setSkippedRows] = useState<string[]>([]);

  function replacePreview(contacts: ParsedContactDraft[]) {
    setDraftContacts(contacts);
    setSavedRows([]);
    setRowErrors({});
    setSkippedRows([]);
  }

  React.useEffect(() => {
    if (initialContacts?.length) replacePreview(initialContacts);
  }, [initialContacts]);

  const preview = useMemo(() => {
    const draftIds = new Set(draftContacts.map(row => `import-${row.tempId}`));
    const seen = new Set(existingParties.filter(row => !draftIds.has(row.id)).flatMap(contactKeys));
    return draftContacts.map(contact => {
      const saved = savedRows.includes(contact.tempId);
      const issue = contact.sourceIssue || contactIssue(contact);
      const keys = contactKeys(contact);
      const isDuplicate = !saved && !issue && (skippedRows.includes(contact.tempId) || keys.some(key => seen.has(key)));
      if (saved || (!issue && !isDuplicate)) keys.forEach(key => seen.add(key));
      return { ...contact, issue, saved, isDuplicate, duplicateReason: 'Duplicate name or phone number', ready: !issue && !saved && !isDuplicate };
    });
  }, [draftContacts, existingParties, savedRows, skippedRows]);
  // 1. Direct Web Contacts Picker (Android / Chrome / PWA)
  const handlePickPhoneContacts = async () => {
    if (busy.current) return;
    setImportError(null);
    if (!isContactPickerSupported) {
      setImportError('Native Contact Picker is not available on this browser. Please upload your .vcf phonebook file below.');
      return;
    }

    busy.current = true;
    const isCurrent = workspaceRevision.capture();
    try {
      setIsLoadingFile(true);
      const parsed = await openNativeContactPicker(defaultType, true);
      if (isCurrent() && parsed.length > 0) {
        replacePreview(parsed);
      }
    } catch (err) {
      if (isCurrent() && !(err instanceof Error && err.name === 'AbortError')) {
        setImportError(err instanceof Error ? err.message : 'Failed to select contacts from phone.');
      }
    } finally {
      busy.current = false;
      setIsLoadingFile(false);
    }
  };

  // 2. Upload .vcf / .vcard File
  const handleVcfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file || busy.current) return;
    busy.current = true;
    const isCurrent = workspaceRevision.capture();
    replacePreview([]);

    try {
      setIsLoadingFile(true);
      const text = await file.text();
      const parsed = parseVCardContent(text, defaultType);
      if (!isCurrent()) return;

      if (parsed.length === 0) {
        setImportError('No valid contacts found in the uploaded .vcf file.');
      } else {
        replacePreview(parsed);
      }
    } catch (err) {
      if (isCurrent()) setImportError(err instanceof Error ? err.message : 'Error reading .vcf file.');
    } finally {
      busy.current = false;
      setIsLoadingFile(false);
      if (vcfInputRef.current) vcfInputRef.current.value = '';
    }
  };

  // 3. Upload Spreadsheet (.xlsx / .csv)
  const handleSpreadsheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file || busy.current) return;
    busy.current = true;
    const isCurrent = workspaceRevision.capture();
    replacePreview([]);

    try {
      setIsLoadingFile(true);
      const parsed = await parseContactsSpreadsheet(file, defaultType);
      if (!isCurrent()) return;

      if (parsed.length === 0) {
        setImportError('No valid contact rows found. Please check columns and format.');
      } else {
        replacePreview(parsed);
      }
    } catch (err) {
      if (isCurrent()) setImportError(err instanceof Error ? err.message : 'Error parsing spreadsheet.');
    } finally {
      busy.current = false;
      setIsLoadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Row edit handlers
  const handleCellChange = <K extends keyof ParsedContactDraft,>(
    tempId: string,
    field: K,
    value: ParsedContactDraft[K]
  ) => {
    setDraftContacts(prev =>
      prev.map(c => (c.tempId === tempId ? { ...c, [field]: value } : c))
    );
  };

  const handleToggleSelect = (tempId: string) => {
    setDraftContacts(prev =>
      prev.map(c => (c.tempId === tempId ? { ...c, selected: !c.selected } : c))
    );
  };

  const handleDeleteRow = (tempId: string) => {
    setDraftContacts(prev => prev.filter(c => c.tempId !== tempId));
  };

  const handleSelectAll = (select: boolean) => {
    setDraftContacts(prev => prev.map(c => ({ ...c, selected: select })));
  };

  const handleSelectOnlyNew = () => {
    setDraftContacts(prev =>
      prev.map(c => ({ ...c, selected: preview.some(row => row.tempId === c.tempId && row.ready) }))
    );
  };

  const handleDefaultTypeChange = (newType: 'customer' | 'vendor') => {
    setDefaultType(newType);
    setDraftContacts(prev =>
      prev.map(c => ({ ...c, type: newType }))
    );
  };

  // Filtered contacts for preview table
  const displayedContacts = useMemo(() => {
    return preview.filter(c => {
      // Search
      const matchesSearch =
        !searchTerm ||
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.phone.includes(searchTerm) ||
        c.email.toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchesSearch) return false;

      // Filter Mode
      if (filterMode === 'new') return !c.isDuplicate;
      if (filterMode === 'duplicate') return c.isDuplicate;
      return true;
    });
  }, [preview, searchTerm, filterMode]);

  const selectedCount = preview.filter(c => c.ready && c.selected).length;
  const duplicateCount = preview.filter(c => c.isDuplicate).length;
  const newCount = preview.filter(c => c.ready).length;

  const handleExecuteImport = async () => {
    if (busy.current || isLoadingFile) return;
    const toImport = preview.filter(row => row.ready && row.selected);
    if (!toImport.length) return;
    busy.current = true;
    const isCurrent = workspaceRevision.capture();
    setIsSubmitting(true);
    setImportError(null);
    let imported = 0;
    try {
      for (const contact of toImport) {
        if (!isCurrent()) return;
        try {
          const result = await importParty({
            type: contact.type, name: contact.name.trim(), phone: normalizePhoneNumber(contact.phone),
            email: contact.email.trim(), gstin: contact.gstin.trim(), billingAddress: contact.billingAddress.trim(),
            shippingAddress: contact.shippingAddress.trim() || contact.billingAddress.trim(),
            openingBalance: contact.openingBalance,
            ...(contact.creditLimit !== undefined ? { creditLimit: contact.creditLimit } : {}),
            ...(contact.creditDays !== undefined ? { creditDays: contact.creditDays } : {}),
          }, contact.tempId);
          if (!isCurrent() || result === 'cancelled') return;
          if (result === 'saved') {
            imported++;
            setSavedRows(current => [...current, contact.tempId]);
          } else {
            setSkippedRows(current => [...current, contact.tempId]);
          }
          setRowErrors(current => ({ ...current, [contact.tempId]: '' }));
        } catch (error) {
          setRowErrors(current => ({
            ...current, [contact.tempId]: error instanceof Error ? error.message : 'Could not save this contact.',
          }));
        }
      }
      if (isCurrent() && imported) {
        await fetchData();
        if (isCurrent()) onImportSuccess(imported);
      }
    } finally {
      busy.current = false;
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (busy.current || isLoadingFile) return;
    replacePreview([]);
    setImportError(null);
    setSearchTerm('');
    setFilterMode('all');
    onClose();
  };
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-[#0c0d0e] border border-zinc-800 w-full max-w-5xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-zinc-100">
        {/* Top Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800/80 bg-zinc-900/60">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-heading font-semibold text-white tracking-tight">
                Import Contacts
              </h2>
              <p className="text-xs text-zinc-400">
                Sync contacts from your phone, phonebook .vcf file, or spreadsheet.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {isContactPickerSupported && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-medium">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {isPwa ? 'PWA Native Bridge Active' : 'Native Contact Picker Ready'}
              </span>
            )}
            <button
              onClick={handleClose}
              className="text-zinc-400 hover:text-white p-2 rounded-lg hover:bg-zinc-800 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Source Selection Tabs (when no contacts loaded yet or when wanting to re-upload) */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Tabs */}
          <div className="flex border-b border-zinc-800 gap-6">
            <button
              onClick={() => setActiveTab('phone')}
              className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-all ${
                activeTab === 'phone'
                  ? 'border-emerald-500 text-emerald-400'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Smartphone className="h-4 w-4" />
              Phone & Contacts App (.vcf)
            </button>
            <button
              onClick={() => setActiveTab('spreadsheet')}
              className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-all ${
                activeTab === 'spreadsheet'
                  ? 'border-emerald-500 text-emerald-400'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              Excel & CSV Spreadsheet
            </button>
          </div>

          {/* Tab 1: Phone / Contacts App */}
          {activeTab === 'phone' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Option A: Direct Web Contacts Picker */}
                <div className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-5 flex flex-col justify-between hover:border-zinc-700 transition-all">
                  <div>
                    <div className="flex items-center gap-2.5 mb-2">
                      <div className="h-8 w-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold">
                        1
                      </div>
                      <h3 className="font-heading font-semibold text-white text-sm">
                        Select Directly from Phonebook
                      </h3>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Uses the phone&apos;s native contact dialog to pick contacts instantly (supported on Android Chrome & compatible mobile browsers).
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-zinc-800/80">
                    <button
                      onClick={handlePickPhoneContacts}
                      disabled={isLoadingFile}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm transition-all shadow-sm active:scale-[0.98] disabled:opacity-50"
                    >
                      <Smartphone className="h-4 w-4" />
                      <span>{isContactPickerSupported ? 'Open Phone Contacts Picker' : 'Pick Phone Contacts (Mobile)'}</span>
                    </button>
                    {!isContactPickerSupported && (
                      <p className="text-[11px] text-zinc-500 mt-2 text-center">
                        On desktop or iOS, use Option 2 below to import contacts in 1 click.
                      </p>
                    )}
                  </div>
                </div>

                {/* Option B: Upload .vcf File */}
                <div className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-5 flex flex-col justify-between hover:border-zinc-700 transition-all">
                  <div>
                    <div className="flex items-center gap-2.5 mb-2">
                      <div className="h-8 w-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold">
                        2
                      </div>
                      <h3 className="font-heading font-semibold text-white text-sm">
                        Upload Phonebook File (.vcf / .vcard)
                      </h3>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Compatible with iPhone (Apple Contacts), Android (Google Contacts), and WhatsApp shared contact cards.
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-zinc-800/80">
                    <input
                      ref={vcfInputRef}
                      type="file"
                      accept=".vcf,.vcard"
                      onChange={handleVcfUpload}
                      className="hidden"
                      id="vcf-upload-input"
                    />
                    <label
                      htmlFor="vcf-upload-input"
                      className="w-full cursor-pointer flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-sm transition-all border border-zinc-700/80 active:scale-[0.98]"
                    >
                      <Upload className="h-4 w-4 text-emerald-400" />
                      <span>Choose .vcf / .vcard File</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Expandable 10-Second Guide */}
              <div className="border border-zinc-800/80 rounded-xl bg-zinc-900/20 overflow-hidden">
                <button
                  onClick={() => setIsGuideOpen(!isGuideOpen)}
                  className="w-full flex items-center justify-between p-3.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors font-medium"
                >
                  <span className="flex items-center gap-2">
                    <HelpCircle className="h-4 w-4 text-emerald-400" />
                    How to export .vcf contacts from iPhone or Android in 10 seconds
                  </span>
                  {isGuideOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {isGuideOpen && (
                  <div className="p-4 pt-1 text-xs text-zinc-400 space-y-3 border-t border-zinc-800/60">
                    <div className="space-y-1">
                      <span className="font-semibold text-zinc-200 block">📱 iPhone (Apple Contacts):</span>
                      <p>Open <strong>Contacts</strong> app &rarr; Tap <strong>Lists</strong> (top left) &rarr; Long press <strong>All Contacts</strong> &rarr; Tap <strong>Export</strong> &rarr; Save to Files as <code>contacts.vcf</code> &rarr; Upload above.</p>
                    </div>
                    <div className="space-y-1">
                      <span className="font-semibold text-zinc-200 block">🤖 Android (Google Contacts):</span>
                      <p>Open <strong>Contacts</strong> app &rarr; Tap <strong>Fix &amp; Manage</strong> &rarr; Tap <strong>Export to file</strong> &rarr; Save as <code>contacts.vcf</code> &rarr; Upload above.</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 2: Spreadsheet Import */}
          {activeTab === 'spreadsheet' && (
            <div className="space-y-4">
              <div className="border border-dashed border-zinc-700 hover:border-emerald-500/50 bg-zinc-900/40 rounded-xl p-8 text-center transition-all">
                <FileSpreadsheet className="h-10 w-10 text-emerald-400 mx-auto mb-3" />
                <h3 className="font-heading font-semibold text-white text-base mb-1">
                  Upload Excel or CSV Contact File
                </h3>
                <p className="text-xs text-zinc-400 max-w-md mx-auto mb-5">
                  Drag and drop your spreadsheet here or click to browse. Supports .xlsx, .xls, and .csv with automatic column detection.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleSpreadsheetUpload}
                  className="hidden"
                  id="spreadsheet-upload-input"
                />
                <label
                  htmlFor="spreadsheet-upload-input"
                  className="inline-flex cursor-pointer items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm transition-all shadow-sm active:scale-[0.98]"
                >
                  <Upload className="h-4 w-4 stroke-[2.5]" />
                  <span>Choose Spreadsheet File</span>
                </label>

                <div className="flex items-center justify-center gap-3 mt-6 pt-5 border-t border-zinc-800/80 text-xs text-zinc-400">
                  <span>Need a ready template?</span>
                  <button
                    onClick={() => downloadContactTemplate('excel')}
                    className="flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-medium transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" /> Sample Excel (.xlsx)
                  </button>
                  <span className="text-zinc-600">|</span>
                  <button
                    onClick={() => downloadContactTemplate('csv')}
                    className="flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-medium transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" /> Sample CSV (.csv)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Error Message */}
          {importError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{importError}</span>
            </div>
          )}

          {/* Preview & In-Place Editing Table (appears once contacts are parsed) */}
          {draftContacts.length > 0 && (
            <div className="space-y-4 pt-2 border-t border-zinc-800">
              {/* Controls Bar */}
              <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 bg-zinc-900/60 p-3.5 rounded-xl border border-zinc-800">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-300">Set All as:</span>
                  <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-xs font-medium">
                    <button
                      onClick={() => handleDefaultTypeChange('customer')}
                      className={`px-3 py-1 rounded-md transition-all ${
                        defaultType === 'customer'
                          ? 'bg-emerald-500 text-zinc-950 font-bold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Customer
                    </button>
                    <button
                      onClick={() => handleDefaultTypeChange('vendor')}
                      className={`px-3 py-1 rounded-md transition-all ${
                        defaultType === 'vendor'
                          ? 'bg-amber-500 text-zinc-950 font-bold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Vendor
                    </button>
                  </div>

                  {/* Filter Pills */}
                  <div className="h-4 w-[1px] bg-zinc-800 mx-1 hidden sm:block" />
                  <div className="flex items-center gap-1 text-xs">
                    <button
                      onClick={() => setFilterMode('all')}
                      className={`px-2.5 py-1 rounded-lg transition-all ${
                        filterMode === 'all'
                          ? 'bg-zinc-800 text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      All ({draftContacts.length})
                    </button>
                    <button
                      onClick={() => setFilterMode('new')}
                      className={`px-2.5 py-1 rounded-lg transition-all ${
                        filterMode === 'new'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      New ({newCount})
                    </button>
                    {duplicateCount > 0 && (
                      <button
                        onClick={() => setFilterMode('duplicate')}
                        className={`px-2.5 py-1 rounded-lg transition-all ${
                          filterMode === 'duplicate'
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20 font-semibold'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Duplicates ({duplicateCount})
                      </button>
                    )}
                  </div>
                </div>

                {/* Search & Bulk Select Actions */}
                <div className="flex items-center gap-2 w-full lg:w-auto">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
                    <input
                      type="text"
                      placeholder="Search preview..."
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 focus:outline-none focus:border-emerald-500/40"
                    />
                  </div>

                  <button
                    onClick={handleSelectOnlyNew}
                    className="text-xs text-zinc-400 hover:text-emerald-400 font-medium px-2 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 transition-colors whitespace-nowrap"
                    title="Select only contacts that aren't already registered"
                  >
                    Select New Only
                  </button>
                  <button
                    onClick={() => handleSelectAll(true)}
                    className="text-xs text-zinc-400 hover:text-white font-medium px-2 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 transition-colors whitespace-nowrap"
                  >
                    Select All
                  </button>
                  <button
                    onClick={() => handleSelectAll(false)}
                    className="text-xs text-zinc-500 hover:text-zinc-300 font-medium px-2 py-1.5 rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Duplicate Banner Notice */}
              {duplicateCount > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>
                      Found <strong>{duplicateCount}</strong> contact(s) matching names or phone numbers in the file or workspace. Duplicate rows are skipped.
                    </span>
                  </div>
                  <button
                    onClick={handleSelectOnlyNew}
                    className="text-[11px] underline font-semibold text-amber-400 hover:text-amber-200 ml-4 shrink-0"
                  >
                    Keep Only New
                  </button>
                </div>
              )}

              {/* Preview Table */}
              <div className="border border-zinc-800 rounded-xl overflow-hidden bg-zinc-950">
                <div className="max-h-72 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-zinc-900 text-zinc-400 uppercase tracking-wider font-mono text-[10px] sticky top-0 z-10 border-b border-zinc-800">
                      <tr>
                        <th className="px-4 py-3 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={displayedContacts.some(c => c.ready) && displayedContacts.filter(c => c.ready).every(c => c.selected)} disabled={isSubmitting}
                            onChange={e => {
                              const checked = e.target.checked;
                              setDraftContacts(prev =>
                                prev.map(c =>
                                  displayedContacts.some(dc => dc.tempId === c.tempId)
                                    ? { ...c, selected: checked }
                                    : c
                                )
                              );
                            }}
                            className="rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500/20 bg-zinc-800"
                          />
                        </th>
                        <th className="px-4 py-3">Party Name (Editable)</th>
                        <th className="px-4 py-3">Phone</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3 text-right">Opening Balance (₹)</th>
                        <th className="px-4 py-3 w-12 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {displayedContacts.map(contact => (
                        <tr
                          key={contact.tempId}
                          className={`hover:bg-zinc-900/40 transition-colors ${
                            contact.isDuplicate ? 'bg-amber-950/10' : ''
                          } ${contact.selected ? 'text-zinc-100' : 'text-zinc-500'}`}
                        >
                          <td className="px-4 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={contact.ready && contact.selected} disabled={!contact.ready || isSubmitting}
                              onChange={() => handleToggleSelect(contact.tempId)}
                              className="rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500/20 bg-zinc-800"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                {contact.avatarUrl ? (
                                  <img
                                    src={contact.avatarUrl}
                                    alt=""
                                    className="h-6 w-6 rounded-full object-cover border border-zinc-700 shrink-0"
                                  />
                                ) : (
                                  <div className="h-6 w-6 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-400 flex items-center justify-center text-[10px] font-bold uppercase shrink-0">
                                    {contact.name.charAt(0) || 'C'}
                                  </div>
                                )}
                                <input
                                  type="text"
                                  value={contact.name} disabled={isSubmitting || contact.saved}
                                  onChange={e =>
                                    handleCellChange(contact.tempId, 'name', e.target.value)
                                  }
                                  className="w-full px-2 py-1 bg-zinc-900 border border-zinc-800 rounded font-medium text-xs text-white focus:outline-none focus:border-emerald-500/50"
                                />
                              </div>
                              {contact.saved && <span className="text-emerald-400">Saved</span>}
                              {(contact.issue || rowErrors[contact.tempId]) && <span className="block text-red-400">{contact.issue || rowErrors[contact.tempId]}</span>}
                              {contact.isDuplicate && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 font-medium">
                                  <AlertTriangle className="h-3 w-3" />
                                  {contact.duplicateReason}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="text"
                              value={contact.phone} disabled={isSubmitting || contact.saved}
                              onChange={e =>
                                handleCellChange(contact.tempId, 'phone', e.target.value)
                              }
                              placeholder="+91..."
                              className="w-32 px-2 py-1 bg-zinc-900 border border-zinc-800 rounded text-xs text-zinc-300 focus:outline-none focus:border-emerald-500/50"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <select
                              value={contact.type} disabled={isSubmitting || contact.saved}
                              onChange={e =>
                                handleCellChange(
                                  contact.tempId,
                                  'type',
                                  e.target.value as 'customer' | 'vendor'
                                )
                              }
                              className="px-2 py-1 bg-zinc-900 border border-zinc-800 rounded text-xs font-semibold capitalize text-zinc-200 focus:outline-none focus:border-emerald-500/50"
                            >
                              <option value="customer">Customer</option>
                              <option value="vendor">Vendor</option>
                            </select>
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="email"
                              value={contact.email} disabled={isSubmitting || contact.saved}
                              onChange={e =>
                                handleCellChange(contact.tempId, 'email', e.target.value)
                              }
                              placeholder="email@domain.com"
                              className="w-40 px-2 py-1 bg-zinc-900 border border-zinc-800 rounded text-xs text-zinc-300 focus:outline-none focus:border-emerald-500/50"
                            />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <input
                              type="number"
                              value={Number.isFinite(contact.openingBalance) ? contact.openingBalance : ''} disabled={isSubmitting || contact.saved}
                              onChange={e =>
                                handleCellChange(
                                  contact.tempId,
                                  'openingBalance',
                                  e.target.value ? e.target.valueAsNumber : 0
                                )
                              }
                              className="w-24 px-2 py-1 bg-zinc-900 border border-zinc-800 rounded text-xs text-right text-zinc-200 focus:outline-none focus:border-emerald-500/50"
                            />
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <button
                              onClick={() => handleDeleteRow(contact.tempId)}
                              className="text-zinc-500 hover:text-rose-400 p-1 rounded hover:bg-zinc-800 transition-colors"
                              title="Remove from import"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-800 bg-zinc-900/60">
          <div className="text-xs text-zinc-400">
            {draftContacts.length > 0 ? (
              <span>
                Selected: <strong className="text-white">{selectedCount}</strong> of{' '}
                <strong className="text-white">{draftContacts.length}</strong> contacts
              </span>
            ) : (
              <span>Select phone contacts or upload a file to preview.</span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-white rounded-xl hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleExecuteImport}
              disabled={selectedCount === 0 || isSubmitting || isLoadingFile}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-semibold text-xs transition-all shadow-sm active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Importing...</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                  <span>Import {selectedCount} Contacts</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
