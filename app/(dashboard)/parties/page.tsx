'use client';

import { Suspense, useMemo, useState, useEffect } from 'react';
import { TablePagination } from '@/components/ui/TablePagination';
import { pageWindow } from '@/lib/workspace/pagination';
import Link from 'next/link';
import { usePermission } from '@/hooks/useAuth';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { usePartyBalances } from '@/hooks/usePartyBalances';
import { useNotificationStore } from '@/store/useNotificationStore';
import NumberFlow from '@number-flow/react';
import { Plus, Search, Edit, Trash2, MessageCircle, Smartphone, Upload } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { sendWhatsAppReminder } from '@/utils/whatsapp';
import dynamic from 'next/dynamic';
import { generateVCard, downloadVCardFile } from '@/lib/export/vcard';
import {
  isNativeContactPickerSupported,
  openNativeContactPicker,
  ParsedContactDraft
} from '@/lib/import/vcardParser';

const ContactExportModal = dynamic(() => import('@/components/parties/ContactExportModal').then(m => m.ContactExportModal));
const ContactImportModal = dynamic(() => import('@/components/parties/ContactImportModal').then(m => m.ContactImportModal));

export default function PartiesPage() {
  return <Suspense fallback={<p className="p-8 text-zinc-400">Loading parties…</p>}><PartiesRoute /></Suspense>;
}

function PartiesRoute() {
  const record = useSearchParams().get('record');
  return <PartiesList key={record ?? ''} record={record} />;
}

function PartiesList({ record }: { record: string | null }) {
  const canEdit = usePermission('parties', 'edit');
  const { deleteParty } = useMasterDataStore();
  const { parties, loading: isLoading } = usePartyBalances();
  const { addNotification } = useNotificationStore();
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(0);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [canUseNativePicker, setCanUseNativePicker] = useState(false);
  const [importedNativeContacts, setImportedNativeContacts] = useState<ParsedContactDraft[]>([]);

  useEffect(() => {
    Promise.resolve().then(() => setCanUseNativePicker(isNativeContactPickerSupported()));
  }, []);

  const handleDirectNativePhoneImport = async () => {
    try {
      const contacts = await openNativeContactPicker('customer', true);
      if (contacts && contacts.length > 0) {
        setImportedNativeContacts(contacts);
        setIsImportModalOpen(true);
      }
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'AbortError') {
        addNotification(error instanceof Error && error.message ? error.message : 'Failed to open phone contacts', 'warning');
        setIsImportModalOpen(true);
      }
    }
  };

  const filteredParties = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term && !record) return parties;
    return parties.filter(p => (!record || p.id === record) &&
      (p.name.toLowerCase().includes(term) || p.phone?.includes(term)));
  }, [parties, record, searchTerm]);
  const range = pageWindow(filteredParties.length, page);

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete ${name}?`)) {
      await deleteParty(id);
      addNotification(`Party ${name} deleted successfully`, 'success');
    }
  };

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12 w-full pt-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-semibold tracking-tight text-white leading-tight">Parties</h1>
          <p className="text-sm font-medium text-zinc-400 mt-1">Manage your customers and vendors.</p>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          {canEdit && canUseNativePicker && (
            <button
              onClick={handleDirectNativePhoneImport}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-heading font-semibold px-4 py-2.5 rounded-xl transition-all active:scale-[0.98] shadow-sm text-sm"
              title="Open native device address book directly (PWA)"
            >
              <Smartphone className="h-4 w-4" />
              <span>Import from Phone</span>
            </button>
          )}
          {canEdit && <button
            onClick={() => {
              setImportedNativeContacts([]);
              setIsImportModalOpen(true);
            }}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-heading font-semibold px-4 py-2.5 rounded-xl transition-all active:scale-[0.98] shadow-sm text-sm"
          >
            <Upload className="h-4 w-4 text-emerald-400" />
            <span>Import Contacts</span>
          </button>}
          <button
            onClick={() => setIsExportModalOpen(true)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-heading font-semibold px-4 py-2.5 rounded-xl transition-all active:scale-[0.98] shadow-sm text-sm"
          >
            <Smartphone className="h-4 w-4 text-emerald-400" />
            <span>Export Contacts</span>
          </button>
          {canEdit && <button
            onClick={() => router.push('/parties/new')}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-semibold px-4 py-2.5 rounded-xl transition-all active:scale-[0.98] shadow-sm text-sm"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" /> Add Party
          </button>}
        </div>
      </div>

      <div className="bg-[#0A0A0A] rounded-2xl shadow-sm border border-white/[0.04] overflow-hidden">
        <div className="p-5 border-b border-white/[0.04] flex items-center gap-4">
          {record ? <Link href="/parties" className="text-sm text-emerald-300 underline">Show all parties</Link> : (
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 h-4 w-4" />
            <input
              type="text"
              placeholder="Search by name or phone..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setPage(0); }}
              className="w-full pl-11 pr-4 py-2.5 bg-white/[0.02] border border-white/[0.04] rounded-full text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-primary/50 transition-all font-medium placeholder:text-zinc-500"
            />
          </div>
          )}
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-zinc-500 font-medium">Loading parties...</div>
        ) : filteredParties.length === 0 ? (
          <div className="p-16 text-center text-zinc-500">
            <p className="font-medium mb-3">No parties found.</p>
            {canEdit && !record && <button onClick={() => router.push('/parties/new')} className="text-brand-primary font-semibold hover:text-brand-primary/80 transition-colors inline-block text-sm">
              Add your first party
            </button>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-medium">
              <thead className="bg-transparent text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                <tr>
                  <th className="px-6 py-4">Party Name</th>
                  <th className="px-6 py-4">Type</th>
                  <th className="px-6 py-4">Contact</th>
                  <th className="px-6 py-4 text-right">Balance</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredParties.slice(range.start, range.end).map((party) => (
                  <tr key={party.id} className="hover:bg-white/[0.02] transition-colors group">
                    <td className="px-6 py-4 text-white font-semibold text-sm">
                      {party.name}
                      {party.gstin && <span className="block text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase mt-1">GST: {party.gstin}</span>}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded border text-[9px] uppercase tracking-[0.2em] font-mono font-semibold ${party.type === 'customer' ? 'bg-brand-primary/10 border-brand-primary/20 text-brand-primary' : 'bg-orange-500/10 border-orange-500/20 text-orange-500'}`}>
                        {party.type}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-zinc-300">
                      <div className="font-semibold">{party.phone}</div>
                      <div className="text-xs text-zinc-500 mt-0.5">{party.email}</div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className={`font-semibold text-sm flex items-center justify-end ${party.currentBalance > 0 ? 'text-brand-primary' : party.currentBalance < 0 ? 'text-red-500' : 'text-zinc-400'}`}>
                        {party.balanceAvailable
                          ? <><span>₹</span><NumberFlow value={Math.abs(party.currentBalance)} format={{ maximumFractionDigits: 2 }} /></>
                          : '—'}
                      </div>
                      <span className="text-[9px] font-mono font-semibold uppercase tracking-[0.2em] text-zinc-500 mt-1 block">
                        {!party.balanceAvailable ? 'Balance unavailable' : party.currentBalance > 0 ? 'To Pay' : party.currentBalance < 0 ? 'To Receive' : 'Settled'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right flex items-center justify-end gap-1">
                      {party.phone && (
                        <button
                          onClick={() => {
                            const vcf = generateVCard(party, { nameFormat: 'prefix_type' });
                            downloadVCardFile(`${party.name.replace(/\s+/g, '_')}.vcf`, vcf);
                            addNotification(`Exported ${party.name} to phone vCard (.vcf)`, 'success');
                          }}
                          className="text-zinc-500 hover:text-emerald-400 p-2 transition-colors rounded-lg hover:bg-emerald-500/10"
                          title="Save to Phone Contacts (.vcf)"
                        >
                          <Smartphone className="h-4 w-4" />
                        </button>
                      )}
                      {party.currentBalance < 0 && party.phone && (
                        <button
                          onClick={() => sendWhatsAppReminder(party.name, party.phone, Math.abs(party.currentBalance))}
                          className="text-zinc-500 hover:text-emerald-400 p-2 transition-colors rounded-lg hover:bg-emerald-500/10"
                          title="Send WhatsApp Reminder"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>
                      )}
                      {canEdit && <><button aria-label={`Edit ${party.name}`} onClick={() => router.push(`/parties/${party.id}`)} className="text-zinc-500 hover:text-brand-primary p-2 transition-colors rounded-lg hover:bg-white/[0.04]">
                        <Edit className="h-4 w-4" />
                      </button>
                      <button aria-label={`Delete ${party.name}`} onClick={() => handleDelete(party.id, party.name)} className="text-zinc-500 hover:text-red-500 p-2 transition-colors rounded-lg hover:bg-white/[0.04]">
                        <Trash2 className="h-4 w-4" />
                      </button></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!isLoading && <TablePagination range={range} onChange={setPage} />}
      </div>

      {isExportModalOpen && <ContactExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        parties={parties}
      />}

      {isImportModalOpen && <ContactImportModal
        isOpen={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
          setImportedNativeContacts([]);
        }}
        initialContacts={importedNativeContacts}
        existingParties={parties}
        onImportSuccess={(count) => {
          addNotification(`Successfully imported ${count} contact${count === 1 ? '' : 's'} into your records`, 'success');
        }}
      />}
    </div>
  );
}
