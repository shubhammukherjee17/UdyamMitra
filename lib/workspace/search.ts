import type { Item, Party, Transaction } from '@/types';

type SearchInput = {
  invoices: Transaction[]; parties: Party[]; items: Item[];
  sales: boolean; purchases: boolean; partyAccess: boolean; inventory: boolean;
  editParties: boolean; editInventory: boolean;
};

function matches<T>(records: T[], query: string, fields: (record: T) => (string | undefined)[]) {
  return records.flatMap(record => {
    const [primary, ...secondary] = fields(record).map(field => typeof field === 'string' ? field.toLowerCase() : '');
    const rank = primary === query ? 0 : primary.startsWith(query) ? 1 : primary.includes(query) ? 2
      : secondary.some(field => field.includes(query)) ? 3 : -1;
    return rank < 0 ? [] : [{ record, rank }];
  }).sort((a, b) => a.rank - b.rank).slice(0, 5).map(({ record }) => record);
}

export function searchWorkspace(value: string, input: SearchInput) {
  const query = value.trim().toLowerCase();
  if (!query) return { invoices: [], parties: [], items: [] };
  const invoices = input.invoices.filter(row =>
    row.type === 'sale_invoice' ? input.sales : row.type === 'purchase_invoice' && input.purchases);

  return {
    invoices: matches(invoices, query, row => [row.number, row.partyName]).map(row => ({
      row, href: `${row.type === 'sale_invoice' ? '/sales' : '/purchases'}/${encodeURIComponent(row.id)}`,
    })),
    parties: matches(input.partyAccess ? input.parties : [], query, row => [row.name, row.phone, row.email, row.gstin]).map(row => ({
      row, href: input.editParties ? `/parties/${encodeURIComponent(row.id)}` : `/parties?record=${encodeURIComponent(row.id)}`,
    })),
    items: matches(input.inventory ? input.items : [], query, row => [row.name, row.description]).map(row => ({
      row, href: input.editInventory ? `/inventory/${encodeURIComponent(row.id)}` : `/inventory?record=${encodeURIComponent(row.id)}`,
    })),
  };
}
