import { invoiceLine } from '@/lib/sales/invoice';

export type PricingMode = 'margin' | 'markup';
export type CostBasis = 'inclusive' | 'exclusive';
export type MarginInput = {
  cost: string; gst: string; target: string; paid: string; free: string;
  mode: PricingMode; basis: CostBasis;
};

const percentageScale = BigInt(10_000);
const maxPricePaise = BigInt(100_000_000_000);

function hundredths(value: string, label: string, max: bigint) {
  const text = value.trim();
  if (!/^(?:\d{1,12}(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) {
    throw new Error(`Enter ${label} as a non-negative number with up to two decimals.`);
  }
  const [whole, decimals = ''] = text.split('.');
  const result = BigInt(whole || '0') * BigInt(100) + BigInt(decimals.padEnd(2, '0'));
  if (result > max) throw new Error(`The ${label} is too large.`);
  return result;
}

function quantity(value: string, label: string) {
  const text = value.trim();
  if (!/^\d{1,7}$/.test(text) || BigInt(text) > BigInt(1_000_000)) {
    throw new Error(`Enter ${label} as a whole number from 0 to 10,00,000.`);
  }
  return BigInt(text);
}

function ceil(numerator: bigint, denominator: bigint) {
  return (numerator + denominator - BigInt(1)) / denominator;
}

function roundedPaise(numerator: bigint, denominator: bigint): number {
  if (numerator < BigInt(0)) return -roundedPaise(-numerator, denominator) || 0;
  const value = Number((numerator * BigInt(2) + denominator) / (denominator * BigInt(2)));
  if (!Number.isSafeInteger(value)) throw new Error('The scheme total is too large.');
  return value;
}

export function calculateMargin(input: MarginInput) {
  const grossCost = hundredths(input.cost, 'purchase price', maxPricePaise);
  const gst = hundredths(input.gst, 'GST rate', percentageScale);
  const target = hundredths(input.target, 'target percentage', BigInt(1_000_000));
  if (input.mode === 'margin' && target >= percentageScale) throw new Error('Enter a gross margin below 100%.');
  const paid = quantity(input.paid, 'paid quantity');
  const free = quantity(input.free, 'free quantity');
  if (free > BigInt(0) && paid === BigInt(0)) throw new Error('Enter at least one paid item for a free-item scheme.');

  // Preserve the full pre-tax cost until calculating the minimum price in whole paise.
  const costNumerator = input.basis === 'inclusive' ? grossCost * percentageScale : grossCost;
  const costDenominator = input.basis === 'inclusive' ? percentageScale + gst : BigInt(1);
  const pricingNumerator = input.mode === 'markup' ? percentageScale + target : percentageScale;
  const pricingDenominator = input.mode === 'markup' ? percentageScale : percentageScale - target;

  function price(paidUnits: bigint, totalUnits: bigint) {
    const net = ceil(costNumerator * pricingNumerator * totalUnits, costDenominator * pricingDenominator * paidUnits);
    if (net > maxPricePaise) throw new Error('The calculated selling price exceeds the invoice price limit.');
    const exclusive = Number(net);
    const rate = Number(gst) / 100;
    const { tax } = invoiceLine({ quantity: 1, rate: exclusive / 100, taxRate: rate, discount: 0 });
    return { exclusive, inclusive: exclusive + tax };
  }

  const regular = price(BigInt(1), BigInt(1));
  const profit = roundedPaise(BigInt(regular.exclusive) * costDenominator - costNumerator, costDenominator);
  let scheme = null;
  if (free > BigInt(0)) {
    const revenue = BigInt(regular.exclusive) * paid * costDenominator;
    const cost = costNumerator * (paid + free);
    const ratioBase = input.mode === 'margin' ? revenue : cost;
    scheme = {
      profit: roundedPaise(revenue - cost, costDenominator),
      percentage: ratioBase === BigInt(0) ? null : Number(revenue - cost) / Number(ratioBase) * 100,
      price: price(paid, paid + free),
    };
  }
  return { regular, profit, scheme, cost: roundedPaise(costNumerator, costDenominator), zeroCost: grossCost === BigInt(0) };
}
