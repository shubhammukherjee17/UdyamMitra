import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import QRCode from 'qrcode';
import type { Transaction } from '@/types';
import {
  invoiceAmount,
  invoiceFilename,
  invoicePresentation,
  type InvoiceBusiness,
  type InvoiceBuyer,
} from '@/lib/sales/invoicePresentation';
import { numberToWords } from '@/utils/numberToWords';

const money = (amount: number | null) => (amount === null ? 'Unavailable' : `Rs. ${invoiceAmount(amount)}`);

const CHARCOAL = '#262626';
const SHEET_BG = '#F3F3F3';
const WHITE = '#FFFFFF';
const MUTED = '#6B6B6B';
const BORDER = '#E5E5E5';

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

function drawPageFrame(doc: jsPDF, width: number, height: number) {
  const frame = 6.5;
  doc.setFillColor(CHARCOAL);
  doc.rect(0, 0, width, height, 'F');
  doc.setFillColor(SHEET_BG);
  doc.rect(frame, frame, width - frame * 2, height - frame * 2, 'F');
}

function drawEmblem(doc: jsPDF, cx: number, cy: number) {
  doc.setDrawColor(CHARCOAL);
  doc.setLineWidth(1.4);
  doc.circle(cx, cy, 4.3, 'S');
  doc.setFillColor(CHARCOAL);
  doc.circle(cx, cy, 2, 'F');
}

function drawBadgeIcon(doc: jsPDF, x: number, y: number, kind: 'mail' | 'phone' | 'pin') {
  doc.setFillColor(CHARCOAL);
  doc.roundedRect(x, y, 6, 6, 1.2, 1.2, 'F');
  doc.setDrawColor(WHITE);
  doc.setFillColor(WHITE);
  doc.setLineWidth(0.35);

  if (kind === 'mail') {
    doc.rect(x + 1.3, y + 1.8, 3.4, 2.4, 'S');
    doc.line(x + 1.3, y + 1.9, x + 3, y + 3.2);
    doc.line(x + 4.7, y + 1.9, x + 3, y + 3.2);
  } else if (kind === 'phone') {
    doc.roundedRect(x + 2, y + 1.2, 2, 3.6, 0.4, 0.4, 'S');
    doc.line(x + 2.6, y + 4.2, x + 3.4, y + 4.2);
  } else {
    doc.circle(x + 3, y + 2.5, 1.1, 'S');
    doc.line(x + 2.1, y + 3.2, x + 3, y + 4.7);
    doc.line(x + 3.9, y + 3.2, x + 3, y + 4.7);
  }
}

export async function generateInvoicePDF(
  invoice: Transaction,
  business?: InvoiceBusiness | null,
  action: 'save' | 'blob' = 'save',
  buyer?: InvoiceBuyer | null,
  itemUnits?: Record<string, string>,
) {
  const view = invoicePresentation(invoice, business, buyer);
  const doc = new jsPDF();
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 16;
  const right = width - margin;
  const contentW = right - margin;

  doc.setProperties({ title: `Invoice ${invoice.number}`, author: view.name });
  drawPageFrame(doc, width, height);

  // Top Left Dark Card + Overlapping QR Box
  const leftW = 60;
  const qrBoxSize = 31;
  const qrBoxX = margin + (leftW - qrBoxSize) / 2;
  const qrBoxY = 14;
  const darkCardY = 30;
  const darkTextX = margin + 6;
  const darkTextW = leftW - 12;

  const toLines: string[] = [
    invoice.partyName,
    ...(view.buyerPhone ? [view.buyerPhone] : []),
    ...(view.buyerEmail ? [view.buyerEmail] : []),
    ...(view.buyerAddress ? [view.buyerAddress] : []),
  ].flatMap((entry) => doc.splitTextToSize(entry, darkTextW));

  let darkCursorOffset = 22; // space below darkCardY for QR overlap
  darkCursorOffset += 11; // Date
  if (view.dueDate) darkCursorOffset += 11;
  darkCursorOffset += 7; // divider
  darkCursorOffset += 5 + toLines.length * 4.1; // To + lines
  const darkCardH = Math.max(78, darkCursorOffset + 6);

  doc.setFillColor(CHARCOAL);
  doc.rect(margin, darkCardY, leftW, darkCardH, 'F');

  doc.setFillColor(WHITE);
  doc.rect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 'F');
  const qrDataUrl = await QRCode.toDataURL(view.qrValue, {
    width: 360,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#262626', light: '#FFFFFF' },
  });
  drawImage(doc, qrDataUrl, qrBoxX + 2, qrBoxY + 2, qrBoxSize - 4, qrBoxSize - 4);

  let dy = darkCardY + 22;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(WHITE);
  doc.text('Date :', darkTextX, dy);
  dy += 4.3;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor('#E5E5E5');
  doc.text(view.date, darkTextX, dy);
  dy += 6.7;

  if (view.dueDate) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(WHITE);
    doc.text('Due Date :', darkTextX, dy);
    dy += 4.3;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor('#E5E5E5');
    doc.text(view.dueDate, darkTextX, dy);
    dy += 6.7;
  }

  doc.setDrawColor('#A3A3A3');
  doc.setLineWidth(0.35);
  doc.line(darkTextX, dy, darkTextX + 7, dy);
  dy += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(WHITE);
  doc.text('To', darkTextX, dy);
  dy += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor('#E5E5E5');
  doc.text(toLines, darkTextX, dy);

  // Top Right Brand Header + Title + Payment Card
  const rx = margin + leftW + 10;
  const rw = right - rx;
  let ry = 16;

  const hasLogo = drawImage(doc, business?.logoBase64, rx, ry, 10, 10);
  if (!hasLogo) drawEmblem(doc, rx + 4.5, ry + 4.5);

  const brandX = rx + 12.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(CHARCOAL);
  const brandLines: string[] = doc.splitTextToSize(view.name, rw - 13);
  doc.text(brandLines, brandX, ry + 4.2);
  ry += Math.max(9, brandLines.length * 4.6 + 1.5);
  if (view.tagline) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(MUTED);
    const tagLines: string[] = doc.splitTextToSize(view.tagline, rw - 13);
    doc.text(tagLines, brandX, ry + 1.8);
    ry += tagLines.length * 3.8;
  }

  ry = Math.max(ry + 8, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(invoice.type === 'purchase_invoice' ? 22 : 28);
  doc.setTextColor(CHARCOAL);
  doc.text(invoice.type === 'purchase_invoice' ? 'PURCHASE BILL' : 'INVOICE', rx, ry);
  ry += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(MUTED);
  doc.text('Document Payment Information', rx, ry);

  ry += 5;
  const leftLabel = business?.gstin ? 'GSTIN:' : 'Status:';
  const leftVal = business?.gstin || view.status;
  const leftValLines: string[] = doc.splitTextToSize(leftVal, rw / 2 - 8);
  const rightValLines: string[] = doc.splitTextToSize(invoice.number, rw / 2 - 8);
  const infoBoxH = Math.max(17, 9 + Math.max(leftValLines.length, rightValLines.length) * 4);

  doc.setFillColor(WHITE);
  doc.rect(rx, ry, rw, infoBoxH, 'F');
  doc.setDrawColor(BORDER);
  doc.setLineWidth(0.3);
  doc.line(rx + rw / 2, ry + 3.5, rx + rw / 2, ry + infoBoxH - 3.5);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(MUTED);
  doc.text(leftLabel, rx + 5, ry + 6);
  doc.text('Invoice No:', rx + rw / 2 + 5, ry + 6);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(CHARCOAL);
  doc.text(leftValLines, rx + 5, ry + 10.5);
  doc.text(rightValLines, rx + rw / 2 + 5, ry + 10.5);

  ry += infoBoxH + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(CHARCOAL);
  doc.text('Payment', rx, ry);
  doc.text('Method', rx, ry + 3.8);
  doc.setDrawColor(CHARCOAL);
  doc.setLineWidth(0.5);
  doc.line(rx, ry + 6, rx + 6, ry + 6);

  const methodLines = view.payUrl
    ? ['Scan to pay', view.upiId ?? '', `Status: ${view.status}`].filter(Boolean)
    : view.canPay
      ? ['UPI payment is unavailable.', `Status: ${view.status}`]
      : [`Status: ${view.status}`, `Paid: ${money(view.paid)}`];
  const wrappedMethod: string[] = methodLines.flatMap((line) => doc.splitTextToSize(line, rw - 27));
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(MUTED);
  doc.text(wrappedMethod, rx + 26, ry);
  const rightBottom = ry + Math.max(9, wrappedMethod.length * 4);

  // Items Table inside white card
  const tableStartY = Math.max(darkCardY + darkCardH, rightBottom) + 8;
  const subtotalColW = 36;
  const subtotalDividerX = right - subtotalColW;

  autoTable(doc, {
    startY: tableStartY,
    margin: { top: 14, right: margin, bottom: 18, left: margin },
    head: [['Item Description', 'Rate', 'Unit', 'Subtotal']],
    body: invoice.items.map((item) => {
      const unit = item.unit || itemUnits?.[item.itemId];
      const qtyLabel = unit ? `${item.quantity} ${unit}` : String(item.quantity);
      const extras = [
        item.discount > 0 ? `Disc: ${money(item.discount)}` : '',
        item.taxRate > 0 ? `GST ${item.taxRate}%` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      return [
        extras ? `${item.name}\n${extras}` : item.name,
        money(item.rate),
        qtyLabel,
        money(item.totalAmount),
      ];
    }),
    theme: 'plain',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: WHITE,
      fontSize: 8.5,
      fontStyle: 'bold',
      cellPadding: { top: 3.5, right: 4, bottom: 3.5, left: 4 },
    },
    styles: {
      fillColor: WHITE,
      textColor: '#3A3A3A',
      fontSize: 8.5,
      cellPadding: { top: 2.8, right: 4, bottom: 2.8, left: 4 },
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { halign: 'left' },
      1: { cellWidth: 28, halign: 'right' },
      2: { cellWidth: 24, halign: 'center' },
      3: { cellWidth: subtotalColW, halign: 'right' },
    },
    willDrawPage: (data) => {
      if (data.pageNumber > 1) drawPageFrame(doc, width, height);
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 3) {
        doc.setDrawColor(BORDER);
        doc.setLineWidth(0.3);
        doc.line(data.cell.x, data.cell.y, data.cell.x, data.cell.y + data.cell.height);
      }
    },
  });

  const lastTable = (doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  let y = lastTable?.finalY ?? tableStartY + 20;

  const summaryRows: Array<[string, string, boolean]> = [
    ['Subtotal', money(invoice.subTotal), false],
    ...(invoice.discountTotal > 0 ? [['Discount', `-${money(invoice.discountTotal)}`, false] as [string, string, boolean]] : []),
    ['GST (Tax)', money(invoice.taxAmountTotal), false],
    ['Grand total', money(invoice.grandTotal), true],
    ['Amount paid', money(view.paid), false],
    ...(invoice.returnedUnits?.length ? [['Return credit', money(invoice.returnedTotal ?? 0), false] as [string, string, boolean]] : []),
    ['Balance due', money(view.due), true],
  ];

  const totalsH = 8 + summaryRows.length * 5.2;
  if (y + totalsH > height - 16) {
    doc.addPage();
    drawPageFrame(doc, width, height);
    y = 14;
  }

  doc.setFillColor(WHITE);
  doc.rect(margin, y, contentW, totalsH, 'F');
  doc.setDrawColor(BORDER);
  doc.setLineWidth(0.3);
  doc.line(margin, y + 2, right, y + 2);
  doc.line(subtotalDividerX, y, subtotalDividerX, y + totalsH);

  let ty = y + 7;
  doc.setFontSize(8.5);
  for (const [label, value, bold] of summaryRows) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setTextColor(bold ? CHARCOAL : '#3A3A3A');
    doc.text(label, margin + 5, ty);
    doc.setFont('helvetica', 'bold');
    doc.text(':', margin + 55, ty);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.text(value, right - 4, ty, { align: 'right' });
    ty += 5.2;
  }

  // Bottom Footer Section
  let fy = y + totalsH + 8;
  const words: string[] = doc.splitTextToSize(`In words: ${numberToWords(invoice.grandTotal)}`, 82);
  const contactLines = [
    business?.email ? { kind: 'mail' as const, label: 'E-mail', text: business.email } : null,
    business?.phone ? { kind: 'phone' as const, label: 'Phone', text: business.phone } : null,
    business?.address || business?.gstin
      ? {
          kind: 'pin' as const,
          label: business?.address || `GSTIN: ${business?.gstin}`,
          text: business?.address && business?.gstin ? `GSTIN: ${business.gstin}` : '',
        }
      : null,
  ].filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const footerNeeded = Math.max(words.length * 4 + (business?.signatureBase64 ? 18 : 4), contactLines.length * 10);
  if (fy + footerNeeded > height - 12) {
    doc.addPage();
    drawPageFrame(doc, width, height);
    fy = 16;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(MUTED);
  doc.text(words, margin, fy + 2);
  const sigY = fy + 2 + words.length * 3.8 + 4;
  if (drawImage(doc, business?.signatureBase64, margin, sigY, 38, 11)) {
    doc.text('Authorized signature', margin, sigY + 14);
  }

  let cy = fy;
  const contactX = margin + 92;
  for (const item of contactLines) {
    drawBadgeIcon(doc, contactX, cy, item.kind);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(CHARCOAL);
    const labelWrapped: string[] = doc.splitTextToSize(item.label, right - contactX - 9);
    doc.text(labelWrapped, contactX + 8.5, cy + 2.6);
    const nextOffset = labelWrapped.length * 3.6;
    if (item.text) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(MUTED);
      const subWrapped: string[] = doc.splitTextToSize(item.text, right - contactX - 9);
      doc.text(subWrapped, contactX + 8.5, cy + 2.6 + nextOffset);
      cy += Math.max(9, nextOffset + subWrapped.length * 3.6 + 2);
    } else {
      cy += Math.max(9, nextOffset + 2.5);
    }
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(MUTED);
    doc.text(`${page} / ${pages}`, right, height - 9.5, { align: 'right' });
  }

  if (action === 'blob') return doc.output('blob');
  doc.save(invoiceFilename(invoice));
}
