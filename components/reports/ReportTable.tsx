import type { ReactNode } from 'react';
import type { ReportTableData } from '@/types';
import { reportCellText } from '@/lib/reports/datasets';

export function ReportTable({ table, from = 0, limit = table.rows.length, renderAction }: {
  table: ReportTableData;
  from?: number;
  limit?: number;
  renderAction?: (index: number) => ReactNode;
}) {
  const colSpan = table.columns.length + (renderAction ? 1 : 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" aria-label={table.title}>
        <thead className="bg-[#111] text-xs font-semibold text-zinc-400">
          <tr>
            {table.columns.map(column => (
              <th key={column.label} scope="col" className={`px-5 py-3 ${column.format ? 'text-right' : ''}`}>{column.label}</th>
            ))}
            {renderAction && <th scope="col" className="px-5 py-3 text-right">Action</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {!table.rows.length && <tr><td colSpan={colSpan} className="p-6 text-center text-zinc-400">{table.notice || 'No matching entries.'}</td></tr>}
          {table.rows.slice(from, from + limit).map((row, index) => (
            <tr key={from + index} className="hover:bg-white/[0.025]">
              {table.columns.map((column, cell) => (
                <td key={column.label} className={`px-5 py-3 ${column.format ? 'text-right font-semibold tabular-nums text-white' : 'text-zinc-300'}`}>
                  {reportCellText(row[cell], column)}
                </td>
              ))}
              {renderAction && <td className="px-5 py-3 text-right">{renderAction(from + index)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
