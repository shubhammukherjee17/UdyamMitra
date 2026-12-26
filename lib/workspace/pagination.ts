const pageSize = 50;

export function pageWindow(total: number, requested: number) {
  const last = Math.max(0, Math.ceil(total / pageSize) - 1);
  const page = Math.max(0, Math.min(requested, last));
  const start = page * pageSize;
  return { page, last, start, end: Math.min(total, start + pageSize), total };
}
