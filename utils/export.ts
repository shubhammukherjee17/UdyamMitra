import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Papa from 'papaparse';
import { format } from 'date-fns';

export interface ExportColumn {
  header: string;
  dataKey: string;
}

export function downloadPDF(
  title: string,
  columns: ExportColumn[],
  data: Record<string, unknown>[],
  summary: Record<string, string | number> = {}
) {
  const doc = new jsPDF();
  
  // Title
  doc.setFontSize(18);
  doc.setTextColor(40);
  doc.text(title, 14, 22);

  // Date Generated
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Generated on: ${format(new Date(), 'PPpp')}`, 14, 30);

  // Summary block
  let currentY = 40;
  const summaryKeys = Object.keys(summary);
  if (summaryKeys.length > 0) {
    doc.setFontSize(12);
    doc.setTextColor(40);
    summaryKeys.forEach((key, index) => {
      const x = index % 2 === 0 ? 14 : 100;
      doc.text(`${key}: ${summary[key]}`, x, currentY);
      if (index % 2 !== 0) {
        currentY += 8;
      }
    });
    // Add extra space if last row was odd
    if (summaryKeys.length % 2 !== 0) {
      currentY += 8;
    }
  }

  currentY += 5;

  // Table
  autoTable(doc, {
    startY: currentY,
    head: [columns.map(col => col.header)],
    body: data.map(row => columns.map(col => row[col.dataKey] as string | number | boolean)),
    theme: 'grid',
    headStyles: { fillColor: [41, 128, 185], textColor: 255 },
    styles: { fontSize: 9 },
  });

  doc.save(`${title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${Date.now()}.pdf`);
}

export function downloadCSV(title: string, data: Record<string, unknown>[]) {
  const csv = Papa.unparse(data);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `${title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${Date.now()}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadXLSX(title: string, data: Record<string, unknown>[]) {
  import('xlsx').then((XLSX) => {
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');
    XLSX.writeFile(workbook, `${title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${Date.now()}.xlsx`);
  });
}

export function downloadJSON(filename: string, data: unknown) {
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${Date.now()}.json`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

