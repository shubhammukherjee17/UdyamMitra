'use client';

import { useState, useMemo } from 'react';
import { Party } from '@/types';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import {
  generateMultiVCard,
  downloadVCardFile,
  shareVCard,
  canShareFiles,
  VCardNameFormat,
  formatContactName,
} from '@/lib/export/vcard';
import { exportContactsToExcel, exportContactsToCSV } from '@/lib/export/contactsSpreadsheet';
import {
  X,
  Smartphone,
  FileSpreadsheet,
  FileText,
  Share2,
  Download,
  Check,
  Search,
  Filter,
  Save,
  Edit2,
  CheckSquare,
  Square,
  Sparkles,
  HelpCircle,
} from 'lucide-react';

interface ContactExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  parties: Party[];
}

type ExportTab = 'vcard' | 'excel' | 'csv';

export function ContactExportModal({ isOpen, onClose, parties }: ContactExportModalProps) {
  const { updateParty } = useMasterDataStore();
  const { addNotification } = useNotificationStore();

  const [activeTab, setActiveTab] = useState<ExportTab>('vcard');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(parties.map((p) => p.id)));
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'customer' | 'vendor'>('all');

  // Name tagging format for phone export
  const [nameFormat, setNameFormat] = useState<VCardNameFormat>('prefix_type');
  const [customPrefix, setCustomPrefix] = useState('');
  const [customSuffix, setCustomSuffix] = useState('');
  const [includeBalanceInNote, setIncludeBalanceInNote] = useState(true);
  const [includeGstinInNote, setIncludeGstinInNote] = useState(true);

  // In-place editing state
  const [editingRows, setEditingRows] = useState<Record<string, Partial<Party>>>({});
  const [isSavingDb, setIsSavingDb] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Compute effective parties taking into account in-memory edits
  const effectiveParties = useMemo(() => {
    return parties.map((party) => {
      const edits = editingRows[party.id];
      if (!edits) return party;
      return { ...party, ...edits };
    });
  }, [parties, editingRows]);

  // Filter parties by search and type
  const filteredParties = useMemo(() => {
    return effectiveParties.filter((party) => {
      const matchesType = typeFilter === 'all' || party.type === typeFilter;
      const q = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !q ||
        party.name.toLowerCase().includes(q) ||
        (party.phone && party.phone.includes(q)) ||
        (party.email && party.email.toLowerCase().includes(q));
      return matchesType && matchesSearch;
    });
  }, [effectiveParties, typeFilter, searchTerm]);

  // Handle row selection
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredParties.forEach((p) => next.add(p.id));
      return next;
    });
  };

  const deselectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredParties.forEach((p) => next.delete(p.id));
      return next;
    });
  };

  // Handle in-place editing
  const handleEditCell = (id: string, field: keyof Party, value: string) => {
    setEditingRows((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || {}),
        [field]: value,
      },
    }));
  };

  const dirtyCount = Object.keys(editingRows).length;

  // Save in-memory edits back to database
  const handleSaveChangesToDb = async () => {
    if (dirtyCount === 0) return;
    setIsSavingDb(true);
    try {
      const promises = Object.entries(editingRows).map(([id, updates]) => updateParty(id, updates));
      await Promise.all(promises);
      setEditingRows({});
      addNotification(`Updated ${dirtyCount} contact(s) in database.`, 'success');
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error(err);
      addNotification('Failed to save some contact updates to database.', 'error');
    } finally {
      setIsSavingDb(false);
    }
  };

  // Get selected parties list for export
  const selectedParties = useMemo(() => {
    return effectiveParties.filter((p) => selectedIds.has(p.id));
  }, [effectiveParties, selectedIds]);

  // Export handlers
  const handleExportVCard = () => {
    if (selectedParties.length === 0) {
      alert('Please select at least one contact to export.');
      return;
    }

    const vcf = generateMultiVCard(selectedParties, {
      nameFormat,
      customPrefix,
      customSuffix,
      includeBalanceInNote,
      includeGstinInNote,
    });

    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `UdyamMitra_Contacts_${dateStr}.vcf`;
    downloadVCardFile(filename, vcf);

    addNotification(
      `Exported ${selectedParties.length} contact(s) as .vcf. Open this file on your phone to save to contacts!`,
      'success'
    );
  };

  const handleShareToPhone = async () => {
    if (selectedParties.length === 0) {
      alert('Please select at least one contact to export.');
      return;
    }

    const vcf = generateMultiVCard(selectedParties, {
      nameFormat,
      customPrefix,
      customSuffix,
      includeBalanceInNote,
      includeGstinInNote,
    });

    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `UdyamMitra_Contacts_${dateStr}.vcf`;

    setIsExporting(true);
    const shared = await shareVCard(filename, vcf, 'UdyamMitra Contacts');
    setIsExporting(false);

    if (shared) {
      addNotification('Contacts sent to device share menu!', 'success');
    } else {
      // Fallback to direct download
      downloadVCardFile(filename, vcf);
      addNotification('Downloaded .vcf file. Tap to save directly to phone contacts.', 'success');
    }
  };

  const handleExportExcel = () => {
    if (selectedParties.length === 0) {
      alert('Please select at least one contact to export.');
      return;
    }
    const dateStr = new Date().toISOString().slice(0, 10);
    exportContactsToExcel(selectedParties, `UdyamMitra_Contacts_${dateStr}`);
    addNotification(`Exported ${selectedParties.length} contact(s) to Excel (.xlsx).`, 'success');
  };

  const handleExportCSV = () => {
    if (selectedParties.length === 0) {
      alert('Please select at least one contact to export.');
      return;
    }
    const dateStr = new Date().toISOString().slice(0, 10);
    exportContactsToCSV(selectedParties, `UdyamMitra_Contacts_${dateStr}`);
    addNotification(`Exported ${selectedParties.length} contact(s) to CSV.`, 'success');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-[#111310] border border-zinc-800 rounded-3xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/40">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shadow-sm">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-heading font-bold text-white tracking-tight flex items-center gap-2">
                Export Contacts & Phone Sync
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                  Like Vyapaar
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Save customer and vendor contacts directly into your phone address book, or export to Excel/CSV.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="px-6 pt-4 border-b border-zinc-800 flex items-center gap-2 bg-zinc-900/20">
          <button
            onClick={() => setActiveTab('vcard')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'vcard'
                ? 'border-emerald-500 text-emerald-400 bg-zinc-900/60'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>Phone Contacts (.vcf)</span>
          </button>
          <button
            onClick={() => setActiveTab('excel')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'excel'
                ? 'border-emerald-500 text-emerald-400 bg-zinc-900/60'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Excel Spreadsheet (.xlsx)</span>
          </button>
          <button
            onClick={() => setActiveTab('csv')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'csv'
                ? 'border-emerald-500 text-emerald-400 bg-zinc-900/60'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>CSV File (.csv)</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 layout-scrollbar">
          {/* Options Panel for Phone Contacts (.vcf) */}
          {activeTab === 'vcard' && (
            <div className="p-5 rounded-2xl bg-zinc-900/50 border border-zinc-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    Phone Name Tagging (Keep Business Contacts Organized)
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Customize how names appear in your phone address book so business contacts don&apos;t get mixed with personal ones.
                  </p>
                </div>
              </div>

              {/* Tagging Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setNameFormat('prefix_type')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    nameFormat === 'prefix_type'
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                      : 'border-zinc-800 bg-zinc-900/30 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="text-xs font-bold text-white flex items-center justify-between">
                    <span>[Type] Prefix</span>
                    {nameFormat === 'prefix_type' && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1 font-mono">
                    e.g. [Customer] {filteredParties[0]?.name || 'Rajesh'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setNameFormat('suffix_type')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    nameFormat === 'suffix_type'
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                      : 'border-zinc-800 bg-zinc-900/30 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="text-xs font-bold text-white flex items-center justify-between">
                    <span>(Type) Suffix</span>
                    {nameFormat === 'suffix_type' && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1 font-mono">
                    e.g. {filteredParties[0]?.name || 'Rajesh'} (Customer)
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setNameFormat('suffix_app')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    nameFormat === 'suffix_app'
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                      : 'border-zinc-800 bg-zinc-900/30 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="text-xs font-bold text-white flex items-center justify-between">
                    <span>(UdyamMitra) Tag</span>
                    {nameFormat === 'suffix_app' && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1 font-mono">
                    e.g. {filteredParties[0]?.name || 'Rajesh'} (UdyamMitra)
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setNameFormat('original')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    nameFormat === 'original'
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                      : 'border-zinc-800 bg-zinc-900/30 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="text-xs font-bold text-white flex items-center justify-between">
                    <span>Original Name</span>
                    {nameFormat === 'original' && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1 font-mono">
                    e.g. {filteredParties[0]?.name || 'Rajesh'}
                  </div>
                </button>
              </div>

              {/* Toggles */}
              <div className="flex flex-wrap items-center gap-6 pt-2 text-xs text-zinc-300 border-t border-zinc-800/80">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeBalanceInNote}
                    onChange={(e) => setIncludeBalanceInNote(e.target.checked)}
                    className="rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500/20"
                  />
                  <span>Save ledger balance in contact Notes</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeGstinInNote}
                    onChange={(e) => setIncludeGstinInNote(e.target.checked)}
                    className="rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500/20"
                  />
                  <span>Save GSTIN in contact Notes</span>
                </label>
              </div>
            </div>
          )}

          {/* Excel/CSV Format Overview Banner */}
          {activeTab !== 'vcard' && (
            <div className="p-4 rounded-2xl bg-zinc-900/50 border border-zinc-800 flex items-center gap-3">
              {activeTab === 'excel' ? (
                <FileSpreadsheet className="w-6 h-6 text-emerald-400 shrink-0" />
              ) : (
                <FileText className="w-6 h-6 text-blue-400 shrink-0" />
              )}
              <div className="text-xs text-zinc-300 leading-relaxed">
                {activeTab === 'excel' ? (
                  <>
                    Exporting full columns: <strong>Party Name, Type, Phone, Email, GSTIN, Current Balance, Status, Opening Balance, Credit Limit, Terms, Address</strong>. Formatted workbook ready for Microsoft Excel &amp; Google Sheets.
                  </>
                ) : (
                  <>
                    Exporting standard comma-delimited <strong>.csv</strong> file compatible with any database, CRM, or spreadsheet software.
                  </>
                )}
              </div>
            </div>
          )}

          {/* Search, Filter & Bulk Selection Header */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search by name, phone or email..."
                  className="w-full pl-10 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40"
                />
              </div>

              {/* Type Filter */}
              <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-xl p-1 shrink-0">
                {(['all', 'customer', 'vendor'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg capitalize transition-colors ${
                      typeFilter === t ? 'bg-emerald-500 text-zinc-950 shadow-sm' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Selection stats & quick actions */}
            <div className="flex items-center justify-between sm:justify-end gap-3 text-xs">
              <span className="text-zinc-400 font-medium">
                Selected: <strong className="text-white">{selectedParties.length}</strong> of {filteredParties.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-medium text-xs transition-colors"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={deselectAllFiltered}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800/60 hover:bg-zinc-800 text-zinc-400 font-medium text-xs transition-colors"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {/* Unsaved Edits Notification Bar */}
          {dirtyCount > 0 && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center justify-between gap-3 text-xs">
              <span className="text-amber-400 font-medium flex items-center gap-1.5">
                <Edit2 className="w-4 h-4" />
                You have edited {dirtyCount} contact(s). You can export directly, or save changes back to your database.
              </span>
              <button
                type="button"
                onClick={handleSaveChangesToDb}
                disabled={isSavingDb}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-lg transition-colors flex items-center gap-1 shadow-sm disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingDb ? 'Saving...' : 'Save to Database'}</span>
              </button>
            </div>
          )}

          {/* Interactive Preview & In-Place Editing Table */}
          <div className="border border-zinc-800 rounded-2xl overflow-hidden bg-zinc-900/30">
            <div className="overflow-x-auto max-h-[380px] layout-scrollbar">
              <table className="w-full text-left text-xs font-medium">
                <thead className="sticky top-0 bg-zinc-900 border-b border-zinc-800 text-[10px] uppercase font-mono tracking-wider text-zinc-400 z-10">
                  <tr>
                    <th className="px-4 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={filteredParties.length > 0 && filteredParties.every((p) => selectedIds.has(p.id))}
                        onChange={(e) => {
                          if (e.target.checked) selectAllFiltered();
                          else deselectAllFiltered();
                        }}
                        className="rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500/20"
                      />
                    </th>
                    <th className="px-4 py-3 min-w-[180px]">Contact Name (Editable)</th>
                    {activeTab === 'vcard' && <th className="px-4 py-3 min-w-[180px]">Phonebook Preview</th>}
                    <th className="px-4 py-3 w-28">Type</th>
                    <th className="px-4 py-3 min-w-[150px]">Phone Number (Editable)</th>
                    <th className="px-4 py-3 min-w-[160px]">Email (Editable)</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {filteredParties.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-zinc-500 font-medium">
                        No matching contacts found.
                      </td>
                    </tr>
                  ) : (
                    filteredParties.map((party) => {
                      const isSelected = selectedIds.has(party.id);
                      const isEdited = !!editingRows[party.id];
                      const previewPhoneName = formatContactName(party.name, party.type, {
                        nameFormat,
                        customPrefix,
                        customSuffix,
                      });

                      return (
                        <tr
                          key={party.id}
                          className={`transition-colors hover:bg-zinc-800/30 ${
                            isSelected ? 'bg-emerald-500/[0.02]' : 'opacity-60'
                          }`}
                        >
                          <td className="px-4 py-3 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelect(party.id)}
                              className="rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500/20 cursor-pointer"
                            />
                          </td>

                          {/* Editable Name */}
                          <td className="px-4 py-2.5">
                            <input
                              type="text"
                              value={party.name}
                              onChange={(e) => handleEditCell(party.id, 'name', e.target.value)}
                              className="w-full px-2 py-1.5 bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 rounded-lg text-white font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500/30 text-xs"
                              placeholder="Contact name"
                            />
                            {isEdited && (
                              <span className="text-[10px] text-amber-400 flex items-center gap-1 mt-0.5 font-mono">
                                • Modified in preview
                              </span>
                            )}
                          </td>

                          {/* Phonebook Tag Preview */}
                          {activeTab === 'vcard' && (
                            <td className="px-4 py-3 font-mono text-[11px] text-emerald-400">
                              {previewPhoneName}
                            </td>
                          )}

                          {/* Type */}
                          <td className="px-4 py-3">
                            <select
                              value={party.type}
                              onChange={(e) =>
                                handleEditCell(party.id, 'type', e.target.value as 'customer' | 'vendor')
                              }
                              className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider border bg-zinc-900 cursor-pointer focus:outline-none ${
                                party.type === 'customer'
                                  ? 'border-emerald-500/30 text-emerald-400'
                                  : 'border-amber-500/30 text-amber-400'
                              }`}
                            >
                              <option value="customer">Customer</option>
                              <option value="vendor">Vendor</option>
                            </select>
                          </td>

                          {/* Editable Phone */}
                          <td className="px-4 py-2.5">
                            <input
                              type="text"
                              value={party.phone || ''}
                              onChange={(e) => handleEditCell(party.id, 'phone', e.target.value)}
                              placeholder="+91 9876543210"
                              className="w-full px-2 py-1.5 bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 rounded-lg text-zinc-200 font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500/30 text-xs"
                            />
                          </td>

                          {/* Editable Email */}
                          <td className="px-4 py-2.5">
                            <input
                              type="email"
                              value={party.email || ''}
                              onChange={(e) => handleEditCell(party.id, 'email', e.target.value)}
                              placeholder="contact@email.com"
                              className="w-full px-2 py-1.5 bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 rounded-lg text-zinc-300 focus:outline-none focus:ring-1 focus:ring-emerald-500/30 text-xs"
                            />
                          </td>

                          {/* Balance */}
                          <td className="px-4 py-3 text-right font-mono">
                            <div
                              className={`font-semibold ${
                                party.currentBalance < 0
                                  ? 'text-red-400'
                                  : party.currentBalance > 0
                                  ? 'text-emerald-400'
                                  : 'text-zinc-500'
                              }`}
                            >
                              {party.balanceAvailable === false ? '—' : `₹${Math.abs(party.currentBalance || 0).toFixed(2)}`}
                            </div>
                            <span className="text-[9px] text-zinc-500 uppercase tracking-widest block">
                              {party.balanceAvailable === false ? 'Unavailable' : party.currentBalance < 0
                                ? 'To Receive'
                                : party.currentBalance > 0
                                ? 'To Pay'
                                : 'Settled'}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-900/40 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <HelpCircle className="w-4 h-4 text-zinc-500" />
            <span>
              {activeTab === 'vcard'
                ? 'Tip: You can send the .vcf file to WhatsApp to import directly on your phone.'
                : 'Spreadsheets include all ledger balances, GSTINs, and address details.'}
            </span>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none px-5 py-2.5 text-xs font-semibold text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-xl transition-colors"
            >
              Cancel
            </button>

            {/* vCard Actions */}
            {activeTab === 'vcard' && (
              <>
                <button
                  type="button"
                  onClick={handleShareToPhone}
                  disabled={selectedParties.length === 0 || isExporting}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 rounded-xl transition-colors disabled:opacity-50"
                  title="Share directly via mobile sheet or WhatsApp"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Send to Phone</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportVCard}
                  disabled={selectedParties.length === 0}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold text-zinc-950 bg-emerald-500 hover:bg-emerald-400 rounded-xl transition-all shadow-sm active:scale-[0.98] disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>Save to Phone Contacts ({selectedParties.length})</span>
                </button>
              </>
            )}

            {/* Excel Action */}
            {activeTab === 'excel' && (
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={selectedParties.length === 0}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold text-zinc-950 bg-emerald-500 hover:bg-emerald-400 rounded-xl transition-all shadow-sm active:scale-[0.98] disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>Download Excel ({selectedParties.length})</span>
              </button>
            )}

            {/* CSV Action */}
            {activeTab === 'csv' && (
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={selectedParties.length === 0}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold text-zinc-950 bg-emerald-500 hover:bg-emerald-400 rounded-xl transition-all shadow-sm active:scale-[0.98] disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>Download CSV ({selectedParties.length})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
