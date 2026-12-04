'use client';

import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { clinicDate, clinicGstSummary } from '@/lib/clinic/finance';
import { downloadClinicCsv } from '@/lib/export/clinicCsv';
import { useClinicStore } from '@/store/useClinicStore';

export default function ClinicGstPage() {
  const { bills, purchaseBills, settings } = useClinicStore();
  const [month, setMonth] = useState(() => clinicDate(new Date()).slice(0, 7));
  const summary = useMemo(() => clinicGstSummary(bills, purchaseBills, month), [bills, purchaseBills, month]);
  const metrics = [
    { label: 'Outward GST on invoices', amount: summary.outwardTax },
    { label: 'Inward GST on purchases', amount: summary.inwardTax },
    { label: 'Recorded GST difference', amount: summary.difference },
  ];
  const schedules = [
    { title: 'Outward GST', rows: summary.outward },
    { title: 'Inward GST', rows: summary.inward },
  ];

  function exportCsv() {
    downloadClinicCsv(`Clinic_GST_${month}.csv`, [
      ['Clinic GST Summary', month], ['Clinic', settings.clinicName], ['GSTIN', settings.gstin || 'Unregistered'],
      [], ['Metric', 'Amount (INR)'],
      ...metrics.map(({ label, amount }) => [label, amount]),
      ...schedules.flatMap(({ title, rows }) => [
        [], [title], ['GST rate (%)', 'Line value before GST (INR)', 'Recorded GST (INR)'],
        ...rows.map(({ rate, base, tax }) => [rate, base, tax]),
      ]),
    ]);
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#171916] border border-white/[0.08]">
        <div>
          <h2 className="font-heading font-bold text-lg text-white">Clinic GST Summary</h2>
          <p className="text-xs text-[#9A9C97]">Recorded invoice taxes for review. Confirm eligibility and filing adjustments separately.</p>
        </div>
        <div className="flex items-center gap-3">
          <input
            aria-label="GST reporting month" type="month" value={month}
            onChange={event => { if (event.target.value) setMonth(event.target.value); }}
            className="bg-[#111310] border border-white/10 rounded-xl p-2 text-xs text-white"
          />
          <button type="button" onClick={exportCsv} className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#54D68C] text-[#062E1B] text-xs font-bold">
            <Download className="w-4 h-4" />
            Export GST Report (CSV)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {metrics.map(({ label, amount }) => (
          <div key={label} className="p-4 rounded-2xl bg-[#171916] border border-white/[0.08]">
            <div className="text-xs text-[#9A9C97]">{label}</div>
            <strong className="font-mono text-xl text-white">₹{amount.toFixed(2)}</strong>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {schedules.map(({ title, rows }) => (
          <div key={title} className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] overflow-x-auto">
            <h3 className="text-sm font-semibold text-white mb-3">{title}</h3>
            <table aria-label={title} className="w-full text-xs text-left text-white">
              <thead className="text-[#9A9C97]"><tr>
                <th className="py-2">Rate</th><th className="text-right">Line value before GST</th><th className="text-right">Recorded GST</th>
              </tr></thead>
              <tbody className="divide-y divide-white/10">
                {rows.length === 0 && <tr><td colSpan={3} className="py-3">No invoice lines in this month.</td></tr>}
                {rows.map(({ rate, base, tax }) => (
                  <tr key={rate}>
                    <td className="py-2">{rate}%</td><td className="text-right font-mono">₹{base.toFixed(2)}</td>
                    <td className="text-right font-mono">₹{tax.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
