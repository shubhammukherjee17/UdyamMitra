import type { Item } from '@/types';
import { quantityUnits } from '@/lib/sales/invoice';
import { z } from 'zod';

type CatalogFields = Pick<Item, 'barcode' | 'variant' | 'batchNumber' | 'batchExpiry' | 'alternateUnit' | 'unitsPerAlternate'>;
type ItemLabel = Pick<Item, 'name' | 'variant' | 'batchNumber'>;
const expiryDate = z.iso.date();

export function normalizeBarcode(value: string) {
  return value.trim().toUpperCase();
}

export function itemCatalogFields(item: Pick<Item, 'type' | 'unit'> & CatalogFields) {
  const barcode = normalizeBarcode(item.barcode ?? '');
  const variant = item.variant?.trim() ?? '';
  const batchNumber = item.batchNumber?.trim() ?? '';
  const batchExpiry = item.batchExpiry?.trim() ?? '';
  const alternateUnit = item.alternateUnit?.trim().toUpperCase() ?? '';
  const unitsPerAlternate = item.unitsPerAlternate ?? 0;
  if (barcode && !/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(barcode)) throw new Error('Enter a barcode of up to 64 letters, digits, dots, underscores or hyphens.');
  if (variant.length > 80 || batchNumber.length > 64 || alternateUnit.length > 16) throw new Error('Check the length of the variant, batch or alternate unit.');
  if (batchExpiry && (!batchNumber || !expiryDate.safeParse(batchExpiry).success)) throw new Error('Enter a batch number and a valid expiry date.');
  if (item.type === 'service' && (batchNumber || alternateUnit || unitsPerAlternate)) throw new Error('Batch details and alternate units are for stock items.');
  if (!Number.isFinite(unitsPerAlternate)) throw new Error('Enter a valid conversion factor.');
  if (alternateUnit || unitsPerAlternate) {
    if (!alternateUnit || unitsPerAlternate <= 0 || unitsPerAlternate > 1_000_000 ||
      alternateUnit === item.unit.trim().toUpperCase()) throw new Error('Choose a different alternate unit and a positive conversion factor.');
    quantityUnits(unitsPerAlternate);
  }
  return { barcode, variant, batchNumber, batchExpiry, alternateUnit, unitsPerAlternate };
}

export function itemDisplayName(item: ItemLabel) {
  return [item.name, item.variant, item.batchNumber ? `Batch ${item.batchNumber}` : ''].filter(Boolean).join(' · ');
}

export function lookupBarcode(items: Item[], value: string) {
  const barcode = normalizeBarcode(value);
  return barcode ? items.find(item => item.barcode === barcode) : undefined;
}

export function convertStockQuantity(amount: number, unitsPerAlternate: number) {
  const scale = BigInt(1_000_000);
  const raw = BigInt(quantityUnits(amount)) * BigInt(quantityUnits(unitsPerAlternate));
  if (raw % scale !== BigInt(0) || raw / scale > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('That conversion cannot be represented in six stock decimal places.');
  }
  return Number(raw / scale) / Number(scale);
}
