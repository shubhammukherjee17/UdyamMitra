import { catalogResult } from '@/lib/ai/results';

const header = /^#\s+SKU Code\s+Category\s+Product\s*\/\s*Item Name\s+Qty\s+Selling Price\s*(?:\([₹A-Z]+\))?\s*$/im;
const categoryHeading = /^Category:\s*(.+)$/gim;
const numberedRow = /^\s*(\d+)[ \t]+([A-Z0-9][A-Z0-9-]*)(?=[ \t]|$)/i;
const rowValues = /^(.+?)[ \t]+(\d+(?:\.\d+)?)[ \t]+₹?\s*([\d,]+(?:\.\d{1,2})?)\s*$/;
const moneyFormat = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/;
const footer = /^Total Listed Line Items:\s*(\d+)\s+Products\b[^\r\n]*?[ \t]+([\d,]+(?:\.\d+)?)\s+[-—]\s*$/im;

export function readNumberedPriceList(pages: string[]) {
  if (!pages.length || !pages.every(page => header.test(page))) return undefined;
  const totals = footer.exec(pages[pages.length - 1]);
  if (!totals) return undefined;

  const categories = [...pages.join('\n').matchAll(categoryHeading)]
    .map(([, value]) => value.trim().toLowerCase()).sort((a, b) => b.length - a.length);
  const items = [];
  for (const page of pages) {
    const marker = header.exec(page)!;
    const body = page.slice(marker.index + marker[0].length)
      .split(/^Total Listed Line Items:|^[^\r\n]*\bPage \d+ of \d+\s*$/im)[0];
    let description: string[] | undefined;
    for (const line of body.split(/\r?\n/)) {
      if (!line.trim() || /^Category:/i.test(line)) continue;
      const start = numberedRow.exec(line);
      if (!description) {
        if (!start || Number(start[1]) !== items.length + 1) return null;
        description = [line.slice(start[0].length).trim()];
      } else {
        description.push(line.trim());
      }

      const values = rowValues.exec(description.join(' '));
      if (!values) continue;
      if (!moneyFormat.test(values[3])) return null;

      const label = values[1].replace(/\s+/g, ' ').trim();
      const lowerLabel = label.toLowerCase();
      // A wrapped SKU can leave one fragment before the category.
      const skuFragmentLength = /^[A-Z0-9-]+ /i.exec(label)?.[0].length ?? 0;
      const offset = categories.some(category => lowerLabel.startsWith(`${category} `)) ? 0 : skuFragmentLength;
      const category = categories.find(value => lowerLabel.startsWith(`${value} `, offset));
      if (!category) return null;
      const name = label.slice(offset + category.length).trim();
      items.push({ name, openingStock: Number(values[2]), salePrice: Number(values[3].replaceAll(',', '')) });
      description = undefined;
    }
    if (description) return null;
  }

  if (items.length !== Number(totals[1]) ||
    items.reduce((sum, item) => sum + item.openingStock, 0).toFixed(6) !== Number(totals[2].replaceAll(',', '')).toFixed(6)) {
    return null;
  }

  const result = catalogResult.safeParse({ items });
  return result.success ? result.data : null;
}
