import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function parseSafeJSON<T = any>(rawText: string): T {
  if (!rawText) return {} as T;

  // 1. Extract JSON object substring
  const match = rawText.match(/\{[\s\S]*\}/);
  let str = match ? match[0] : rawText;

  // 2. Try standard JSON parse first
  try {
    return JSON.parse(str) as T;
  } catch (e1) {
    // Continue to repair
  }

  // 3. Repair common AI JSON formatting errors:
  try {
    let repaired = str
      .replace(/'/g, '"') // single quotes to double quotes
      .replace(/(\{|\,)\s*([a-zA-Z0-9_]+)\s*\:/g, '$1"$2":') // quote unquoted object keys
      .replace(/,\s*(\}|\])/g, '$1'); // remove trailing commas

    return JSON.parse(repaired) as T;
  } catch (e2) {
    // Fallback: Use Regex extraction for individual fields
    const result: Record<string, any> = {};
    const nameMatch = str.match(/["']?name["']?\s*:\s*["']([^"']+)["']/i);
    if (nameMatch) result.name = nameMatch[1];

    const priceMatch = str.match(/["']?salePrice["']?\s*:\s*([0-9.]+)/i) || str.match(/["']?rate["']?\s*:\s*([0-9.]+)/i);
    if (priceMatch) result.salePrice = parseFloat(priceMatch[1]);

    const purPriceMatch = str.match(/["']?purchasePrice["']?\s*:\s*([0-9.]+)/i);
    if (purPriceMatch) result.purchasePrice = parseFloat(purPriceMatch[1]);

    const taxMatch = str.match(/["']?taxRate["']?\s*:\s*([0-9.]+)/i);
    if (taxMatch) result.taxRate = parseFloat(taxMatch[1]);

    return result as T;
  }
}
