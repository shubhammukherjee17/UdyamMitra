// Keep the five highest scores, preserving input order for ties.
export function topFive<T>(rows: Iterable<T>, score: (row: T) => number) {
  const best: T[] = [];
  const scores: number[] = [];
  for (const row of rows) {
    const value = score(row);
    const rank = Number.isNaN(value) ? -Infinity : value;
    if (scores.length === 5 && rank <= scores[4]) continue;
    let index = scores.length;
    while (index > 0 && rank > scores[index - 1]) index--;
    scores.splice(index, 0, rank);
    best.splice(index, 0, row);
    if (best.length > 5) {
      scores.pop();
      best.pop();
    }
  }
  return best;
}
