import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function parseSafeJSON<T = Record<string, any>>(rawText: string): T {
  if (!rawText) return {} as T;

  // 1. Extract JSON object/array substring
  const match = rawText.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  let str = match ? match[0] : rawText;

  // 2. Direct JSON parse
  try {
    return JSON.parse(str) as T;
  } catch (e1) {
    // Continue to repair
  }

  // 3. Repair common AI/OCR JSON syntax errors (unquoted keys, single quotes, trailing commas)
  try {
    let repaired = str
      .replace(/'/g, '"') // Replace single quotes with double quotes
      .replace(/(\{|\,)\s*([a-zA-Z0-9_]+)\s*\:/g, '$1"$2":') // Quote unquoted keys
      .replace(/,\s*(\}|\])/g, '$1'); // Remove trailing commas

    return JSON.parse(repaired) as T;
  } catch (e2) {
    console.warn("JSON repair fallback used for raw AI text:", str.slice(0, 100));
    const result: Record<string, any> = {};

    const nameMatch = str.match(/["']?name["']?\s*:\s*["']([^"']+)["']/i);
    if (nameMatch) result.name = nameMatch[1];

    const vendorMatch = str.match(/["']?vendorName["']?\s*:\s*["']([^"']+)["']/i);
    if (vendorMatch) result.vendorName = vendorMatch[1];

    const dateMatch = str.match(/["']?date["']?\s*:\s*["']([^"']+)["']/i);
    if (dateMatch) result.date = dateMatch[1];

    const numberMatch = str.match(/["']?number["']?\s*:\s*["']([^"']+)["']/i);
    if (numberMatch) result.number = numberMatch[1];

    const priceMatch = str.match(/["']?salePrice["']?\s*:\s*([0-9.]+)/i);
    if (priceMatch) result.salePrice = parseFloat(priceMatch[1]);

    const purPriceMatch = str.match(/["']?purchasePrice["']?\s*:\s*([0-9.]+)/i);
    if (purPriceMatch) result.purchasePrice = parseFloat(purPriceMatch[1]);

    const taxMatch = str.match(/["']?taxRate["']?\s*:\s*([0-9.]+)/i);
    if (taxMatch) result.taxRate = parseFloat(taxMatch[1]);

    const unitMatch = str.match(/["']?unit["']?\s*:\s*["']([^"']+)["']/i);
    if (unitMatch) result.unit = unitMatch[1];

    return result as T;
  }
}
