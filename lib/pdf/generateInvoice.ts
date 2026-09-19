import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Transaction } from '@/types';
import { format } from 'date-fns';
import { numberToWords } from '@/utils/numberToWords';

export async function generateInvoicePDF(
    invoice: Transaction, 
    businessProfile: { 
        name?: string; 
        gstin?: string; 
        address?: string; 
        logoBase64?: string; 
        upiId?: string;
        signatureBase64?: string;
        phone?: string;
        email?: string;
    } | undefined | null, 
    action: 'save' | 'blob' = 'save',
    party?: {
        phone?: string;
        email?: string;
        billingAddress?: string;
        gstin?: string;
    } | null
): Promise<Blob | void> {
    // Initialize A4 PDF (210mm x 297mm)
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Define Colors
    const brandEmerald: [number, number, number] = [16, 185, 129];
    const textGray: [number, number, number] = [120, 120, 120];
    const textDark: [number, number, number] = [40, 40, 40];

    // Helper to draw a filled triangle
    const drawTriangle = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
        doc.triangle(x1, y1, x2, y2, x3, y3, 'F');
    };

    // Helper to draw the Brand Logo (Emerald Hexagon + White Leaf Emblem)
    const drawDefaultLogo = (x: number, y: number, size: number = 8) => {
        const hexPoints = [];
        for (let i = 0; i < 6; i++) {
            const angle = (i * Math.PI) / 3 - Math.PI / 6;
            hexPoints.push({
                x: x + size * Math.cos(angle),
                y: y + size * Math.sin(angle)
            });
        }
        
        // Draw emerald rounded hexagon
        doc.setFillColor(brandEmerald[0], brandEmerald[1], brandEmerald[2]);
        drawTriangle(hexPoints[0].x, hexPoints[0].y, hexPoints[1].x, hexPoints[1].y, hexPoints[2].x, hexPoints[2].y);
        drawTriangle(hexPoints[0].x, hexPoints[0].y, hexPoints[2].x, hexPoints[2].y, hexPoints[3].x, hexPoints[3].y);
        drawTriangle(hexPoints[0].x, hexPoints[0].y, hexPoints[3].x, hexPoints[3].y, hexPoints[4].x, hexPoints[4].y);
        drawTriangle(hexPoints[0].x, hexPoints[0].y, hexPoints[4].x, hexPoints[4].y, hexPoints[5].x, hexPoints[5].y);

        // Draw white cursor inside hexagon pointing up-right using 5 triangles
        const cx = x - 1;
        const cy = y - 1;
        const pts = [
            { x: cx, y: cy - 3 },         // 0: tip
            { x: cx + 4.5, y: cy + 1.5 }, // 1: bottom right corner
            { x: cx + 1.5, y: cy + 1.5 }, // 2: indent right
            { x: cx + 3.5, y: cy + 5 },   // 3: stem right
            { x: cx + 2, y: cy + 5.5 },   // 4: stem left
            { x: cx + 0.5, y: cy + 2 },   // 5: stem join
            { x: cx, y: cy + 3.5 }        // 6: bottom left corner
        ];
        doc.setFillColor(255, 255, 255);
        drawTriangle(pts[0].x, pts[0].y, pts[1].x, pts[1].y, pts[2].x, pts[2].y);
        drawTriangle(pts[0].x, pts[0].y, pts[2].x, pts[2].y, pts[5].x, pts[5].y);
        drawTriangle(pts[0].x, pts[0].y, pts[5].x, pts[5].y, pts[6].x, pts[6].y);
        drawTriangle(pts[2].x, pts[2].y, pts[3].x, pts[3].y, pts[4].x, pts[4].y);
        drawTriangle(pts[2].x, pts[2].y, pts[4].x, pts[4].y, pts[5].x, pts[5].y);
    };

    // --- HEADER ---
    let textX = 14;

    if (businessProfile?.logoBase64) {
        try {
            const isPng = businessProfile.logoBase64.startsWith('data:image/png');
            doc.addImage(businessProfile.logoBase64, isPng ? 'PNG' : 'JPEG', 14, 14, 16, 16);
            textX = 34;
        } catch (e) {
            console.error("Failed to render custom logo, using default: ", e);
            drawDefaultLogo(22, 22, 8);
            textX = 34;
        }
    } else {
        drawDefaultLogo(22, 22, 8);
        textX = 34;
    }

    // Business Name
    const bizName = (businessProfile?.name || 'MY BUSINESS').toUpperCase();
    const words = bizName.split(' ');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    
    if (words.length > 1) {
        doc.setTextColor(20, 20, 20);
        doc.text(words[0], textX, 21);
        const firstWidth = doc.getTextWidth(words[0]) + 1.5;
        doc.setTextColor(brandEmerald[0], brandEmerald[1], brandEmerald[2]);
        doc.text(words.slice(1).join(' '), textX + firstWidth, 21);
    } else {
        doc.setTextColor(20, 20, 20);
        doc.text(bizName, textX, 21);
    }

    // Tagline / GSTIN
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(textGray[0], textGray[1], textGray[2]);
    const tagline = businessProfile?.gstin ? `GSTIN: ${businessProfile.gstin}` : 'TAGLINE SPACE';
    doc.text(tagline, textX, 25.5);

    // Document Type Header Box (Right)
    doc.setFillColor(243, 244, 246);
    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.1);
    doc.roundedRect(pageWidth - 65, 14, 51, 12, 2, 2, 'FD');

    // Box text
    doc.setTextColor(15, 15, 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    const docTypeText = invoice.type === 'sale_invoice' ? 'INVOICE/BILL' : invoice.type === 'purchase_invoice' ? 'PURCHASE BILL' : 'INVOICE';
    doc.text(docTypeText, pageWidth - 39.5, 21.5, { align: 'center' });

    // --- METADATA FIELDS ROW ---
    let yMeta = 40;
    
    const drawMetaField = (label: string, value: string, x: number, y: number) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(150, 150, 150);
        doc.text(label, x, y);
        doc.setTextColor(textDark[0], textDark[1], textDark[2]);
        doc.text(`: ${value}`, x + 30, y);
    };

    const drawMetaFieldRight = (label: string, value: string, y: number) => {
        const rightColLabelX = pageWidth - 65;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(150, 150, 150);
        doc.text(label, rightColLabelX, y);
        doc.setTextColor(textDark[0], textDark[1], textDark[2]);
        doc.text(`: ${value}`, rightColLabelX + 22, y);
    };

    // Draw Left Column Metadata
    drawMetaField('Sales Order no.', `SO-LBHO-${invoice.number}`, 14, yMeta);
    drawMetaField('Invoice No.', invoice.number, 14, yMeta + 5.5);
    drawMetaField('Buyer Name', invoice.partyName, 14, yMeta + 11);

    const buyerAddress = party?.billingAddress || invoice.customerAddress || 'N/A';
    const splitAddress = doc.splitTextToSize(buyerAddress, 60);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(150, 150, 150);
    doc.text('Buyer Address', 14, yMeta + 16.5);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);
    doc.text(':', 14 + 30, yMeta + 16.5);
    doc.setFont('helvetica', 'normal');
    doc.text(splitAddress, 14 + 32, yMeta + 16.5);

    // Calculate dynamic height of address to place table correctly
    const addressHeight = splitAddress.length * 4;
    const partyEndY = yMeta + 16.5 + addressHeight;

    // Draw Right Column Metadata
    drawMetaFieldRight('Invoice Date', format(new Date(invoice.date), 'dd MMM yyyy'), yMeta);
    drawMetaFieldRight('Issue Date', format(new Date(invoice.date), 'dd MMM yyyy'), yMeta + 5.5);
    drawMetaFieldRight('Account No.', businessProfile?.upiId || '123456789', yMeta + 11);

    // Draw thin gray dividing line
    const dividingLineY = Math.max(68, partyEndY + 2);
    doc.setDrawColor(230, 230, 230);
    doc.setLineWidth(0.1);
    doc.line(14, dividingLineY, pageWidth - 14, dividingLineY);

    // --- ITEMS TABLE ---
    const tableHead = [['NO.', 'PRODUCT DESCRIPTION', 'QUANTITY', 'UNIT PRICE', 'DISCOUNT', 'TOTAL']];
    
    // Build rows and add the bottom word-summary row
    const tableBody = invoice.items.map((item, idx) => [
        String(idx + 1).padStart(2, '0'),
        item.name.toUpperCase(),
        `${item.quantity} PCS`,
        `Rs. ${item.rate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        item.discount && item.discount > 0 ? `Rs. ${item.discount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-',
        `Rs. ${item.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    ]);

    // Bottom Word Summary & Totals row
    tableBody.push([
        { content: `IN WORD : ${numberToWords(invoice.grandTotal)}`, colSpan: 3, styles: { fontStyle: 'bold', fontSize: 7, textColor: [70, 70, 70] } },
        { content: 'TOTAL AMOUNT', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold', fontSize: 7, textColor: [70, 70, 70] } },
        { content: `Rs. ${invoice.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, styles: { halign: 'right', fontStyle: 'bold', fontSize: 7.5, textColor: [30, 30, 30] } }
    ] as any);

    const startTableY = dividingLineY + 6;

    autoTable(doc, {
        startY: startTableY,
        head: tableHead,
        body: tableBody,
        theme: 'grid',
        headStyles: {
            fillColor: [0, 0, 0],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8,
            halign: 'left',
            valign: 'middle'
        },
        styles: {
            fontSize: 7.5,
            cellPadding: 4,
            lineColor: [220, 220, 220],
            lineWidth: 0.1,
            textColor: [50, 50, 50]
        },
        columnStyles: {
            0: { halign: 'center', cellWidth: 10, textColor: [150, 150, 150], fontStyle: 'bold' }, // NO.
            1: { halign: 'left', fontStyle: 'bold', textColor: [40, 40, 40] }, // PRODUCT DESCRIPTION
            2: { halign: 'center', cellWidth: 24, fontStyle: 'bold' }, // QUANTITY
            3: { halign: 'right', cellWidth: 28, fontStyle: 'bold' }, // UNIT PRICE
            4: { halign: 'right', cellWidth: 28, fontStyle: 'bold' }, // DISCOUNT
            5: { halign: 'right', cellWidth: 28, fontStyle: 'bold' } // TOTAL
        },
        didParseCell: function(data) {
            if (data.section === 'head') {
                if (data.column.index === 0 || data.column.index === 2) {
                    data.cell.styles.halign = 'center';
                } else if (data.column.index === 3 || data.column.index === 4 || data.column.index === 5) {
                    data.cell.styles.halign = 'right';
                }
            }
        }
    });

    // --- TOTALS & DETAILS SECTION ---
    const lastAutoTable = (doc as any).lastAutoTable;
    const finalY = (lastAutoTable && lastAutoTable.finalY ? lastAutoTable.finalY : 160) + 8;

    let leftY = finalY;

    // Draw Left Column Totals
    const totalsX = 14;
    const totalsValX = 65;

    const drawLeftTotalLine = (label: string, value: string, isBold: boolean = false, isHighlight: boolean = false) => {
        if (isHighlight) {
            doc.setFillColor(243, 244, 246);
            doc.roundedRect(totalsX - 2, leftY - 3.5, 60, 5.5, 1, 1, 'F');
            doc.setTextColor(20, 20, 20);
        } else {
            doc.setTextColor(120, 120, 120);
        }
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        doc.setFontSize(8);
        doc.text(label, totalsX, leftY);
        doc.setTextColor(40, 40, 40);
        doc.text(value, totalsValX, leftY, { align: 'right' });
        leftY += 5.5;
    };

    drawLeftTotalLine('Sub-Total', `Rs. ${invoice.subTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    if (invoice.taxAmountTotal > 0) {
        drawLeftTotalLine('Tax: GST', `Rs. ${invoice.taxAmountTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    }
    if (invoice.discountTotal > 0) {
        drawLeftTotalLine('Discount', `-Rs. ${invoice.discountTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    }
    drawLeftTotalLine('Grand Total', `Rs. ${invoice.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, true, true);

    // Signature Area (Left)
    let sigY = leftY + 8;
    if (businessProfile?.signatureBase64) {
        try {
            const isPng = businessProfile.signatureBase64.startsWith('data:image/png');
            doc.addImage(businessProfile.signatureBase64, isPng ? 'PNG' : 'JPEG', 14, sigY, 32, 10);
        } catch (e) {
            console.error("Failed to render signature image: ", e);
            doc.setFont('times', 'italic');
            doc.setFontSize(13);
            doc.setTextColor(80, 80, 80);
            const sigName = businessProfile?.name ? businessProfile.name.split(' ')[0] : 'Manager';
            doc.text(sigName, 28, sigY + 6, { align: 'center' });
        }
    } else {
        doc.setFont('times', 'italic');
        doc.setFontSize(13);
        doc.setTextColor(80, 80, 80);
        const sigName = businessProfile?.name ? businessProfile.name.split(' ')[0] : 'Manager';
        doc.text(sigName, 28, sigY + 6, { align: 'center' });
    }

    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.1);
    doc.line(14, sigY + 9, 48, sigY + 9);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(140, 140, 140);
    doc.text('Manager Signature', 31, sigY + 12.5, { align: 'center' });

    // Draw Right Column Totals (Total Due & Note Block)
    let rightY = finalY;
    const rightColX = pageWidth - 80;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(150, 150, 150);
    doc.text('Total Due:', rightColX, rightY);
    rightY += 5.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(20, 20, 20);
    const balanceDue = invoice.grandTotal - invoice.amountPaid;
    doc.text(`Rs. ${balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, rightColX, rightY);
    rightY += 8;

    // Developer By & Terms Text
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(60, 60, 60);
    doc.text(`Developed By: ${businessProfile?.name || 'UdyamMitra'}${businessProfile?.phone ? ` - ${businessProfile.phone}` : ''}`, rightColX, rightY);
    rightY += 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(130, 130, 130);
    const noteText = "Thank you for your business. Please ensure payment is processed via the UPI code or account details listed above. All checks should be made payable to the business name above.";
    const splitNote = doc.splitTextToSize(noteText, 66);
    doc.text(splitNote, rightColX, rightY);

    // --- FOOTER ADDRESS & BRAND DESIGN ---
    // Address centered above the footer bar
    const addrY = pageHeight - 18;
    const addrText = businessProfile?.address || 'Your Street Address Here, Brand Bridge-12345';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    doc.text(addrText, pageWidth / 2, addrY, { align: 'center' });

    // Draw small emerald pin icon left of address text
    const addrWidth = doc.getTextWidth(addrText);
    const pinX = pageWidth / 2 - (addrWidth / 2) - 4;
    doc.setFillColor(brandEmerald[0], brandEmerald[1], brandEmerald[2]);
    doc.ellipse(pinX, addrY - 1, 0.7, 0.7, 'F');
    // Draw pin triangle using doc.triangle
    doc.triangle(pinX - 0.7, addrY - 1, pinX + 0.7, addrY - 1, pinX, addrY, 'F');

    // Draw bottom wavy shape
    // Interpolating a quadratic bezier curve for the wave above the footer bar
    const x0 = pageWidth - 85;
    const y0 = pageHeight - 12;
    const x1 = pageWidth - 35;
    const y1 = pageHeight - 24;
    const x2 = pageWidth;
    const y2 = pageHeight - 20;

    doc.setFillColor(0, 0, 0);
    const steps = 150;
    const dx = 85 / steps;
    for (let j = 0; j < steps; j++) {
        const t1 = j / steps;
        const cx1 = (1 - t1) * (1 - t1) * x0 + 2 * (1 - t1) * t1 * x1 + t1 * t1 * x2;
        const cy1 = (1 - t1) * (1 - t1) * y0 + 2 * (1 - t1) * t1 * y1 + t1 * t1 * y2;
        
        doc.rect(cx1, cy1, dx + 0.1, (pageHeight - 12) - cy1 + 0.1, 'F');
    }

    // Solid Black Bottom Footer Bar
    doc.setFillColor(0, 0, 0);
    doc.rect(0, pageHeight - 12, pageWidth, 12, 'F');

    // Contact info inside the footer bar
    const footerY = pageHeight - 5;
    doc.setFontSize(7.2);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);

    // 1. Phone
    const phoneText = businessProfile?.phone || '000 0000 00000';
    doc.setFillColor(brandEmerald[0], brandEmerald[1], brandEmerald[2]);
    doc.ellipse(14, footerY - 1, 1.4, 1.4, 'F');
    doc.text(phoneText, 17, footerY);

    // 2. Email (Center)
    const emailText = (businessProfile?.email || 'yourname@email.com').toLowerCase();
    doc.setFillColor(brandEmerald[0], brandEmerald[1], brandEmerald[2]);
    doc.ellipse(pageWidth / 2 - 3, footerY - 1, 1.4, 1.4, 'F');
    doc.text(emailText, pageWidth / 2, footerY, { align: 'center' });

    // 3. Website / UPI (Right)
    const webText = businessProfile?.upiId || 'yourwebsitename.com';
    const webWidth = doc.getTextWidth(webText);
    doc.setFillColor(brandEmerald[0], brandEmerald[1], brandEmerald[2]);
    doc.ellipse(pageWidth - 14 - webWidth - 3, footerY - 1, 1.4, 1.4, 'F');
    doc.text(webText, pageWidth - 14, footerY, { align: 'right' });

    // Output PDF Blob or save file
    if (action === 'blob') {
        return doc.output('blob');
    } else {
        const safePartyName = (invoice.partyName || 'Party').replace(/\s+/g, '_');
        doc.save(`${invoice.number}_${safePartyName}.pdf`);
    }
}
