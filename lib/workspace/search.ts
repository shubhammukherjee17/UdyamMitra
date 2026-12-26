import type { Item, Party, Transaction } from '@/types';

type SearchInput = {
  invoices: Transaction[]; parties: Party[]; items: Item[];
  sales: boolean; purchases: boolean; partyAccess: boolean; inventory: boolean;
  editParties: boolean; editInventory: boolean;
};

function matches<T>(records: T[], query: string, fields: (record: T) => (string | undefined)[] | null) {
  // Preserve source order within each rank without sorting or retaining every match.
  const buckets: T[][] = [[], [], [], []];
  for (const record of records) {
    const values = fields(record);
    if (!values) continue;
    const primary = typeof values[0] === 'string' ? values[0].toLowerCase() : '';
    const rank = primary === query ? 0 : primary.startsWith(query) ? 1 : primary.includes(query) ? 2
      : values.some((field, index) => index > 0 && typeof field === 'string' && field.toLowerCase().includes(query)) ? 3 : -1;
    if (rank >= 0 && buckets[rank].length < 5) buckets[rank].push(record);
    if (buckets[0].length === 5) break;
  }
  return buckets.flat().slice(0, 5);
}

export function searchWorkspace(value: string, input: SearchInput) {
  const query = value.trim().toLowerCase();
  if (!query) return { invoices: [], parties: [], items: [] };
  const invoices = input.sales || input.purchases ? input.invoices : [];

  return {
    invoices: matches(invoices, query, row => {
      const visible = row.type === 'sale_invoice' ? input.sales : row.type === 'purchase_invoice' && input.purchases;
      return visible ? [row.number, row.partyName] : null;
    }).map(row => ({
      row, href: `${row.type === 'sale_invoice' ? '/sales' : '/purchases'}/${encodeURIComponent(row.id)}`,
    })),
    parties: matches(input.partyAccess ? input.parties : [], query, row => [row.name, row.phone, row.email, row.gstin]).map(row => ({
      row, href: input.editParties ? `/parties/${encodeURIComponent(row.id)}` : `/parties?record=${encodeURIComponent(row.id)}`,
    })),
    items: matches(input.inventory ? input.items : [], query, row => [row.name, row.barcode, row.description]).map(row => ({
      row, href: input.editInventory ? `/inventory/${encodeURIComponent(row.id)}` : `/inventory?record=${encodeURIComponent(row.id)}`,
    })),
  };
}
