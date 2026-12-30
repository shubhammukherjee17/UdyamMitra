'use client';

import { useState } from 'react';
import Link from 'next/link';

const topics = [
  { title: 'Recover a forgotten password', text: 'Use your account email to request a reset link. Check spam if it does not arrive. For Google sign-in, use your Google account recovery options.', href: '/forgot-password', link: 'Reset password' },
  { title: 'Refunds and plan previews', text: 'Razorpay test checkout simulates subscriptions and collects no real money. Review what to do if you see an unfamiliar charge.', href: '/refund-policy', link: 'Read the refund policy' },
  { title: 'Record a payment or collect dues', text: 'Open the unpaid sales invoice, record the amount received and confirm the remaining balance. Review receivables aging in Reports for overdue customers.', href: '/sales', link: 'Find an unpaid invoice' },
  { title: 'Prepare GST records', text: 'Review tax details and missing fields before exporting a draft. Complete filing through the relevant portal.', href: '/gst-guide', link: 'Read the GST guide' },
  { title: 'Workspace backup and recovery', text: 'Review workspace exports and recovery options in Settings. A personal account export covers your profile separately.', href: '/settings/workspace-data', link: 'Open workspace data' },
  { title: 'Manage AI privacy', text: 'Review cloud access in Account & privacy. Financial Insights previews totals locally before you choose to send them.', href: '/account', link: 'Manage cloud AI' },
  { title: 'Add a bank or cash account', text: 'Open Banking, choose Add Account, and enter its starting balance. Account balances are recorded in UdyamMitra.', href: '/banking/new', link: 'Add an account' },
  { title: 'Create or download a sales invoice', text: 'Create a sales invoice in your workspace. Open a saved invoice to view, print, or download its PDF.', href: '/sales', link: 'Open Sales' },
  { title: 'Import items from a spreadsheet', text: 'Upload a CSV or Excel file. Review the item preview before importing rows into inventory.', href: '/inventory/import', link: 'Open item imports' },
  { title: 'Manage team access and reports', text: 'Workspace owners can manage team permissions in Settings → Team and Access.', href: '/settings/team', link: 'Open Team and Access' },
  { title: 'Find a support ticket', text: 'Open Support in the workspace where you submitted the ticket. Recent tickets show their reference, description, and status.', href: '/support', link: 'Open Support' },
];

export function HelpTopics({ searchable = false }: { searchable?: boolean }) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const results = topics.filter(({ title, text }) => `${title} ${text}`.toLowerCase().includes(query));

  return <div className="space-y-3">
    {searchable && <label className="grid gap-2 text-sm text-zinc-300">
      Search help topics
      <input type="search" value={search} onChange={event => setSearch(event.target.value)}
        placeholder="Try invoices, bank accounts, or tickets"
        className="w-full rounded-xl border border-white/15 bg-[#111] px-4 py-3 text-white" />
    </label>}
    <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#111]">
      {results.map(topic => <details key={topic.title} className="p-4">
        <summary className="cursor-pointer font-semibold text-white">{topic.title}</summary>
        <p className="mt-2 text-sm text-zinc-300">{topic.text}</p>
        <Link href={topic.href} className="mt-2 inline-block text-sm text-emerald-300 underline">{topic.link}</Link>
      </details>)}
      {!results.length && <p role="status" className="p-4 text-sm text-zinc-400">No help topics match your search.</p>}
    </div>
  </div>;
}
