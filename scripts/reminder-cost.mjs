// Example workload only. Input both rates per 100,000 operations in the same currency.
const rates = process.argv.slice(2).map(Number);
if (rates.length && (rates.length !== 2 || rates.some(rate => !Number.isFinite(rate) || rate < 0))) {
  throw Error('Expected read and write rates per 100,000 operations');
}
const [read, write] = rates;
console.log('30 days, one new due invoice per enabled business per day, no other jobs or retries.');
console.table([1000, 10000, 100000, 1000000, 10000000].map(businesses => {
  const jobs = 30 * businesses;
  // Queue + business + schedule + invoice + duplicate check. Writes are schedule + history + alert.
  const reads = jobs * 5, writes = jobs * 3;
  return {
    businesses, reads, writes, avoidedReads: jobs * 5, avoidedWrites: jobs,
    ...(rates.length ? { estimatedCost: ((reads * read + writes * write) / 100000).toFixed(2) } : {}),
  };
}));
