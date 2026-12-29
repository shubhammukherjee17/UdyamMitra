import type { Item } from '@/types';
import { validateOpeningStock } from '@/lib/inventory/stock';
import { itemCatalogFields } from '@/lib/inventory/catalog';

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
  description: ['description'],
  barcode: ['barcode', 'gtin'],
  variant: ['variant'],
  batchNumber: ['batchnumber', 'batch'],
  batchExpiry: ['batchexpiry', 'expirydate'],
  alternateUnit: ['alternateunit'],
  unitsPerAlternate: ['unitsperalternate', 'baseunitsperalternate'],
};

export function parseItemRow(raw: Record<string, unknown>) {
  const fields = new Map(Object.entries(raw).map(([key, value]) => [key.toLowerCase().replace(/[^a-z0-9]/g, ''), value]));
  const cell = (key: keyof typeof headers) =>
    headers[key].map(alias => fields.get(alias)).find(value => value != null && String(value).trim() !== '');
  const text = (key: keyof typeof headers) => {
    const value = cell(key);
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
    description: text('description') || 'Imported Item', stockByGodown: [],
  };
  const badField = Object.entries({
    'Sale price': item.salePrice, 'Purchase price': item.purchasePrice, 'Tax rate': item.taxRate,
    'Opening stock': item.openingStock, 'Low-stock limit': item.lowStockAlertLimit,
  }).find(([label, value]) => !Number.isFinite(value) || value < 0 || value > (label === 'Tax rate' ? 100 : 1_000_000_000));
  let issue = !item.name ? 'Item name is required.'
    : !['product', 'service'].includes(kind) ? 'Type must be product or service.'
    : badField ? `${badField[0]} is invalid.`
    : kind === 'service' && item.openingStock !== 0 ? 'Services must have zero opening stock.' : '';
  if (!issue) {
    try {
      validateOpeningStock(item);
      if (typeof cell('barcode') === 'number') throw new Error('Format the barcode cell as text to preserve leading zeroes.');
      const extra = itemCatalogFields({
        type: item.type, unit: item.unit, barcode: text('barcode'), variant: text('variant'), batchNumber: text('batchNumber'),
        batchExpiry: text('batchExpiry'), alternateUnit: text('alternateUnit'), unitsPerAlternate: amount('unitsPerAlternate'),
      });
      if (Object.values(extra).some(Boolean)) Object.assign(item, extra);
    } catch (error) { issue = (error as Error).message; }
  }
  return { item, issue };
}

export const itemCatalogColumns = [
  'Item Name (Required)', 'Type (product/service)', 'Sale Price (₹)', 'Purchase Price (₹)', 'Tax Rate (%)',
  'Opening Stock', 'Low Stock Alert Limit', 'Unit (e.g. pcs, kg)', 'Description', 'Barcode', 'Variant',
  'Batch Number', 'Batch Expiry', 'Alternate Unit', 'Base Units per Alternate',
];

export function itemCatalogRows(items: Item[]) {
  return items.map(item => {
    const values = [item.name, item.type, item.salePrice, item.purchasePrice, item.taxRate,
      item.type === 'service' ? 0 : item.currentStock ?? item.openingStock ?? 0, item.lowStockAlertLimit, item.unit, item.description,
      item.barcode ?? '', item.variant ?? '', item.batchNumber ?? '', item.batchExpiry ?? '', item.alternateUnit ?? '', item.unitsPerAlternate || ''];
    return Object.fromEntries(itemCatalogColumns.map((column, index) => [column, values[index]]));
  });
}
