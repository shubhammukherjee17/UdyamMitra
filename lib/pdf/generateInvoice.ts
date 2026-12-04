import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import QRCode from 'qrcode';
import type { Transaction } from '@/types';
import { invoiceAmount, invoiceFilename, invoicePresentation, type InvoiceBusiness, type InvoiceBuyer } from '@/lib/sales/invoicePresentation';
import { numberToWords } from '@/utils/numberToWords';

const money = (amount: number | null) => amount === null ? 'Unavailable' : `Rs. ${invoiceAmount(amount)}`;

function drawImage(doc: jsPDF, image: string | undefined, x: number, y: number, maxWidth: number, maxHeight: number) {
  if (!image) return false;
  try {
    const { width, height, fileType } = doc.getImageProperties(image);
    const scale = Math.min(maxWidth / width, maxHeight / height);
    doc.addImage(image, fileType, x, y, width * scale, height * scale);
    return true;
  } catch {
    return false;
  }
}

export async function generateInvoicePDF(
  invoice: Transaction,
  business?: InvoiceBusiness | null,
  action: 'save' | 'blob' = 'save',
  buyer?: InvoiceBuyer | null,
) {
  const view = invoicePresentation(invoice, business, buyer);
  const doc = new jsPDF();
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 15;
  const right = width - margin;
  const accent = '#047857';
  doc.setProperties({ title: `Invoice ${invoice.number}`, author: view.name });

  const hasLogo = drawImage(doc, business?.logoBase64, margin, 15, 19, 17);
  const nameX = hasLogo ? 39 : margin;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor('#111827');
  const names: string[] = doc.splitTextToSize(view.name, right - nameX - 53);
  doc.text(names, nameX, 22);
  const identityY = Math.max(38, 23 + names.length * 7);
  doc.setFillColor('#ecfdf5');
  doc.roundedRect(right - 45, 14, 45, 13, 2, 2, 'F');
  doc.setTextColor(accent);
  doc.setFontSize(11);
  doc.text(invoice.type === 'purchase_invoice' ? 'PURCHASE BILL' : 'INVOICE', right - 22.5, 22, { align: 'center' });

  doc.setFontSize(8.5);
  doc.setTextColor('#475569');
  const issuer = [business?.gstin && `GSTIN: ${business.gstin}`, business?.address].filter(Boolean).join(' | ');
  const issuerLines: string[] = issuer ? doc.splitTextToSize(issuer, right - margin) : [];
  if (issuerLines.length) doc.text(issuerLines, margin, identityY);
  const metaY = identityY + 6 + issuerLines.length * 4;
  const columns = [
    { x: margin, lines: [`Billed to: ${invoice.partyName}`, view.buyerAddress] },
    { x: width / 2 + 6, lines: [`Invoice no.: ${invoice.number}`, `Invoice date: ${view.date}`,
      view.dueDate && `Due date: ${view.dueDate}`, `Status: ${view.status}`] },
  ];
  const ends = columns.map(({ x, lines }) => {
    const text: string[] = lines.filter(Boolean).flatMap(value => doc.splitTextToSize(value, 85));
    doc.text(text, x, metaY);
    return metaY + text.length * 4;
  });

  autoTable(doc, {
    startY: Math.max(...ends) + 5,
    margin: { top: 17, right: margin, bottom: 22, left: margin },
    head: [['No.', 'Description', 'Qty', 'Unit Price', 'Discount', 'Total']],
    body: invoice.items.map((item, index) => [
      index + 1, item.name, item.quantity, money(item.rate), item.discount > 0 ? money(item.discount) : '-', money(item.totalAmount),
    ]),
    theme: 'grid',
    headStyles: { fillColor: '#12251e', textColor: '#ffffff', fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 3, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 11 }, 2: { cellWidth: 17, halign: 'right' },
      3: { cellWidth: 29, halign: 'right' }, 4: { cellWidth: 29, halign: 'right' }, 5: { cellWidth: 30, halign: 'right' },
    },
  });
  const lastTable = (doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  let y = (lastTable?.finalY ?? metaY) + 9;
  if (y > height - 109) {
    doc.addPage();
    y = 25;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor('#475569');
  const words: string[] = doc.splitTextToSize(`In words: ${numberToWords(invoice.grandTotal)}`, 88);
  doc.text(words, margin, y);
  const signatureY = y + words.length * 4 + 8;
  if (drawImage(doc, business?.signatureBase64, margin, signatureY, 40, 12)) {
    doc.text('Authorized signature', margin, signatureY + 16);
  }

  const labelX = width / 2 + 6;
  for (const [label, value] of [
    ['Subtotal', money(invoice.subTotal)],
    ['Discount', invoice.discountTotal > 0 ? `-${money(invoice.discountTotal)}` : money(0)],
    ['GST', money(invoice.taxAmountTotal)],
    ['Grand total', money(invoice.grandTotal)],
    ['Amount paid', money(view.paid)],
    ...(invoice.returnedUnits?.length ? [['Return credit', money(invoice.returnedTotal ?? 0)]] : []),
    ['Balance due', money(view.due)],
  ]) {
    const important = label === 'Grand total' || label === 'Balance due';
    doc.setFont('helvetica', important ? 'bold' : 'normal');
    doc.setTextColor(important ? '#111827' : '#475569');
    doc.text(label, labelX, y);
    doc.text(value, right, y, { align: 'right' });
    y += 5;
  }

  if (view.payUrl) {
    const image = await QRCode.toDataURL(view.payUrl, { width: 360, margin: 4, errorCorrectionLevel: 'M' });
    drawImage(doc, image, labelX, y + 1, 32, 32);
    doc.setTextColor(accent);
    doc.setFont('helvetica', 'bold');
    doc.text('Scan to pay', labelX + 35, y + 9);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(view.upiId ?? '', right - labelX - 35), labelX + 35, y + 14);
  } else if (view.canPay) {
    doc.setFont('helvetica', 'normal');
    doc.text('UPI payment is unavailable.', labelX, y + 3);
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFillColor('#12251e');
    doc.rect(0, height - 13, width, 13, 'F');
    doc.setTextColor('#ffffff');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const contact = [business?.phone, business?.email].filter(Boolean).join(' | ') || view.name;
    const footer: string[] = doc.splitTextToSize(contact, 145);
    doc.text(footer.slice(0, 2), margin, height - 7.5);
    doc.text(`${page} / ${pages}`, right, height - 7.5, { align: 'right' });
  }

  if (action === 'blob') return doc.output('blob');
  doc.save(invoiceFilename(invoice));
}
