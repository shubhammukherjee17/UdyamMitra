import type { Item } from '@/types';

export type ImportedItem = Omit<Item, 'id' | 'currentStock'>;

const headers = {
  name: ['itemnamerequired', 'itemname', 'name', 'title'],
  type: ['typeproductservice', 'type'],
  salePrice: ['saleprice', 'mrp'],
  purchasePrice: ['purchaseprice', 'cost'],
  taxRate: ['taxrate', 'gst'],
  openingStock: ['openingstock', 'qty'],
  lowStockAlertLimit: ['lowstockalertlimit'],
  unit: ['unitegpcskg', 'unit'],
};

export function parseItemRow(raw: Record<string, unknown>) {
  const fields = new Map(Object.entries(raw).map(([key, value]) => [key.toLowerCase().replace(/[^a-z0-9]/g, ''), value]));
  const text = (key: keyof typeof headers) => {
    const value = headers[key].map(alias => fields.get(alias)).find(value => value != null && String(value).trim() !== '');
    return value == null ? '' : String(value).trim();
  };
  const amount = (key: keyof typeof headers, fallback = 0) => {
    const value = text(key);
    if (!value) return fallback;
    const normalized = value.replace(/^₹\s*/, '').replace(/%$/, '');
    return /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(normalized) ? Number(normalized.replaceAll(',', '')) : NaN;
  };
  const kind = text('type').toLowerCase() || 'product';
  const item: ImportedItem = {
    name: text('name'), type: kind === 'service' ? 'service' : 'product', unit: text('unit') || 'pcs',
    salePrice: amount('salePrice'), purchasePrice: amount('purchasePrice'), taxRate: amount('taxRate'),
    openingStock: amount('openingStock'), lowStockAlertLimit: amount('lowStockAlertLimit', kind === 'service' ? 0 : 5),
    description: 'Imported Item', stockByGodown: [],
  };
  const badField = Object.entries({
    'Sale price': item.salePrice, 'Purchase price': item.purchasePrice, 'Tax rate': item.taxRate,
    'Opening stock': item.openingStock, 'Low-stock limit': item.lowStockAlertLimit,
  }).find(([label, value]) => !Number.isFinite(value) || value < 0 || value > (label === 'Tax rate' ? 100 : 1_000_000_000));
  const issue = !item.name ? 'Item name is required.'
    : !['product', 'service'].includes(kind) ? 'Type must be product or service.'
    : badField ? `${badField[0]} is invalid.`
    : kind === 'service' && item.openingStock !== 0 ? 'Services must have zero opening stock.' : '';
  return { item, issue };
}
