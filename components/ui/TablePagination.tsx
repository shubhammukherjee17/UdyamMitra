import type { pageWindow } from '@/lib/workspace/pagination';

export function TablePagination({ range, onChange }: {
  range: ReturnType<typeof pageWindow>;
  onChange: (page: number) => void;
}) {
  const { start, end, total, page, last } = range;
  if (!last) return null;
  const style = 'px-3 py-2 rounded border border-white/10 hover:bg-white/5 disabled:opacity-40';
  return <nav aria-label="Table pages" className="flex items-center justify-end gap-3 p-3 text-sm text-zinc-300">
    <span aria-live="polite">{start + 1}–{end} of {total}</span>
    <button type="button" className={style} disabled={!page} onClick={() => onChange(page - 1)}>Previous</button>
    <button type="button" className={style} disabled={page === last} onClick={() => onChange(page + 1)}>Next</button>
  </nav>;
}
