'use client';

import { useMemo, useState } from 'react';
import {
  History,
  ShieldCheck,
  Search,
  Filter,
  User,
  Clock,
  FileText
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicNav } from '@/components/clinic/ClinicNav';

export default function ClinicAuditPage() {
  const { auditLogs } = useClinicStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [resourceFilter, setResourceFilter] = useState<string>('all');

  const filteredLogs = useMemo(() => {
    return auditLogs.filter((log) => {
      const matchSearch =
        !searchQuery.trim() ||
        log.details.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.actorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.actorUid?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.action.toLowerCase().includes(searchQuery.toLowerCase());

      const matchRes = resourceFilter === 'all' || log.resource === resourceFilter;

      return matchSearch && matchRes;
    });
  }, [auditLogs, searchQuery, resourceFilter]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#54D68C]/15 text-[#54D68C] flex items-center justify-center font-bold">
            <History className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-heading font-bold text-lg text-white">Financial & Operations Audit Trail</h2>
            <p className="text-xs text-[#9A9C97]">Permanent immutable log of every billing, payment, stock, and doctor action</p>
          </div>
        </div>

        <span className="text-xs font-mono text-[#54D68C] bg-[#54D68C]/10 border border-[#54D68C]/20 px-3 py-1 rounded-full">
          {auditLogs.length} Events Audited
        </span>
      </div>

      {/* Filter and Logs List */}
      <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#9A9C97] absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search audit details, actor, or action type..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#75777F] focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <select
            value={resourceFilter}
            onChange={(e) => setResourceFilter(e.target.value)}
            className="bg-[#111310] border border-white/10 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#54D68C]"
          >
            <option value="all">All Audit Resources</option>
            <option value="Billing">Billing Invoices</option>
            <option value="Payment">Payments & Receipts</option>
            <option value="Inventory">Inventory Adjustments</option>
            <option value="Purchases">Supplier Purchases</option>
            <option value="Expenses">Expenses</option>
            <option value="Doctors">Doctors & Tariffs</option>
            <option value="Patients">Patients</option>
            <option value="Settings">Clinic Settings</option>
          </select>
        </div>

        {/* Audit Log Entries Timeline */}
        <div className="space-y-2.5">
          {filteredLogs.length === 0 ? (
            <div className="text-center py-8 text-xs text-[#9A9C97]">No audit records match your query</div>
          ) : (
            filteredLogs.map((log) => (
              <div
                key={log.id}
                className="p-3.5 rounded-xl bg-black/30 border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:border-white/10 transition-colors"
              >
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-white flex-shrink-0 mt-0.5 sm:mt-0">
                    <ShieldCheck className="w-4 h-4 text-[#54D68C]" />
                  </div>
                  <div>
                    <div className="font-medium text-white">{log.details}</div>
                    <div className="flex items-center gap-2 text-[11px] text-[#9A9C97] mt-0.5">
                      <span className="text-[#FFB871] font-semibold" title={log.actorUid ? `Account ID: ${log.actorUid}` : undefined}>{log.actorName} ({log.actorRole})</span>
                      <span>•</span>
                      <span className="px-1.5 py-0.5 rounded bg-white/5 text-[10px] uppercase font-mono">{log.resource}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-[#9A9C97] font-mono sm:text-right flex-shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{new Date(log.timestamp).toLocaleString('en-IN')}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
