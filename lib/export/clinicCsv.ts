import Papa from 'papaparse';

export function downloadClinicCsv(filename: string, rows: (string | number)[][]) {
  const csv = Papa.unparse(rows, { escapeFormulae: /^[\s]*[=+\-@]|^[\t\r\n]/ });
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
