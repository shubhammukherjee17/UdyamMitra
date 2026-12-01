import type { Party } from '@/types';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';

export interface ContactExportRow {
  'Party Name': string;
  'Type': 'Customer' | 'Vendor';
  'Phone': string;
  'Email': string;
  'GSTIN': string;
  'Current Balance (₹)': number | '';
  'Balance Status': 'To Receive' | 'To Pay' | 'Settled' | 'Unavailable';
  'Opening Balance (₹)': number;
  'Credit Limit (₹)': number | string;
  'Payment Terms (Days)': number | string;
  'Billing Address': string;
  'Shipping Address': string;
}

export function transformPartiesToExportRows(parties: Party[]): ContactExportRow[] {
  return parties.map((p) => {
    const balance = p.currentBalance || 0;
    const balanceStatus = p.balanceAvailable === false ? 'Unavailable'
      : balance < 0 ? 'To Receive' : balance > 0 ? 'To Pay' : 'Settled';

    return {
      'Party Name': p.name || '',
      'Type': p.type === 'customer' ? 'Customer' : 'Vendor',
      'Phone': p.phone || '',
      'Email': p.email || '',
      'GSTIN': p.gstin || '',
      'Current Balance (₹)': p.balanceAvailable === false ? '' : Math.abs(balance),
      'Balance Status': balanceStatus,
      'Opening Balance (₹)': p.openingBalance || 0,
      'Credit Limit (₹)': p.creditLimit || 'No Limit',
      'Payment Terms (Days)': p.creditDays || 'None',
      'Billing Address': p.billingAddress || '',
      'Shipping Address': p.shippingAddress || '',
    };
  });
}

export function exportContactsToExcel(parties: Party[], filename = 'UdyamMitra_Contacts'): void {
  const rows = transformPartiesToExportRows(parties);
  const worksheet = XLSX.utils.json_to_sheet(rows);

  // Set column widths for readable formatting
  worksheet['!cols'] = [
    { wch: 26 }, // Party Name
    { wch: 12 }, // Type
    { wch: 16 }, // Phone
    { wch: 24 }, // Email
    { wch: 18 }, // GSTIN
    { wch: 20 }, // Current Balance (₹)
    { wch: 16 }, // Balance Status
    { wch: 20 }, // Opening Balance (₹)
    { wch: 16 }, // Credit Limit
    { wch: 22 }, // Payment Terms
    { wch: 32 }, // Billing Address
    { wch: 32 }, // Shipping Address
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Contacts');

  const cleanFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(workbook, cleanFilename);
}

export function exportContactsToCSV(parties: Party[], filename = 'UdyamMitra_Contacts'): void {
  const rows = transformPartiesToExportRows(parties);
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
