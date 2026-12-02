import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const aliases = registerHooks({
  resolve(name, context, nextResolve) {
    return nextResolve(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { calculateMargin } = await import('../lib/inventory/marginCalculator.ts');
aliases.deregister();

const input = { mode: 'margin', basis: 'inclusive', cost: '118', gst: '18', target: '20', paid: '10', free: '0' };

test('gross margin uses sales and markup uses cost on the same pre-GST basis', () => {
  const margin = calculateMargin(input);
  const markup = calculateMargin({ ...input, mode: 'markup' });
  assert.equal(margin.cost, 10000);
  assert.deepEqual(margin.regular, { exclusive: 12500, inclusive: 14750 });
  assert.equal(margin.profit, 2500);
  assert.deepEqual(markup.regular, { exclusive: 12000, inclusive: 14160 });
  assert.equal(markup.profit, 2000);
});

test('decimal pricing rounds the base up to a paise and GST like the invoice', () => {
  assert.deepEqual(calculateMargin({ ...input, basis: 'exclusive', mode: 'markup', cost: '12.34', gst: '5', target: '2.50' }).regular,
    { exclusive: 1265, inclusive: 1328 });
  assert.deepEqual(calculateMargin({ ...input, basis: 'exclusive', cost: '.05', gst: '0', target: '1' }).regular,
    { exclusive: 6, inclusive: 6 });
  assert.deepEqual(calculateMargin({ ...input, cost: '100', target: '15', mode: 'markup' }).regular,
    { exclusive: 9746, inclusive: 11500 });
});

test('scheme profitability uses each mode and counts the free units in costs', () => {
  const margin = calculateMargin({ ...input, free: '2' }).scheme;
  const markup = calculateMargin({ ...input, mode: 'markup', free: '2' }).scheme;
  assert.equal(margin.percentage, 4);
  assert.equal(margin.profit, 5000);
  assert.deepEqual(margin.price, { exclusive: 15000, inclusive: 17700 });
  assert.equal(markup.percentage, 0);
  assert.deepEqual(markup.price, { exclusive: 14400, inclusive: 16992 });
  assert.equal(calculateMargin({ ...input, free: '20' }).scheme.percentage, -140);
});

test('zero cost and GST stay zero and undefined ratios are explicit', () => {
  const result = calculateMargin({ ...input, cost: '0', gst: '0', free: '2' });
  assert.equal(result.zeroCost, true);
  assert.deepEqual(result.regular, { exclusive: 0, inclusive: 0 });
  assert.equal(result.scheme.percentage, null);
  assert.deepEqual(calculateMargin({ ...input, cost: '80', gst: '0', target: '0', paid: '0' }).regular,
    { exclusive: 8000, inclusive: 8000 });
});

test('blank, malformed, fractional quantities, and out-of-range values produce readable errors', () => {
  for (const [overrides, message] of [
    [{ cost: '' }, /purchase price/], [{ cost: '-1' }, /purchase price/], [{ gst: 'Infinity' }, /GST rate/],
    [{ gst: '100.01' }, /GST rate/], [{ target: '100' }, /gross margin below 100%/], [{ target: '1e2' }, /target percentage/],
    [{ paid: '0', free: '1' }, /at least one paid item/], [{ free: '1.5' }, /whole number/],
    [{ cost: '1000000000', basis: 'exclusive', target: '99.99' }, /invoice price limit/],
  ]) assert.throws(() => calculateMargin({ ...input, ...overrides }), message);
});
