import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Transaction } from '@/types';
import { format } from 'date-fns';
import QRCode from 'qrcode';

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
    // Initialize A4 PDF
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Define Colors
    const primaryColor: [number, number, number] = [79, 70, 229]; // Premium Indigo Theme #4f46e5
    const textColor: [number, number, number] = [40, 40, 40];

    // Helper function for text
    const addText = (text: string, x: number, y: number, size: number = 10, align: 'left' | 'center' | 'right' = 'left', isBold: boolean = false) => {
        doc.setFontSize(size);
        doc.setTextColor(textColor[0], textColor[1], textColor[2]);
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (doc as jsPDF & { text: (text: string, x: number, y: number, options?: any) => void }).text(text, x, y, { align });
    };

    // --- HEADER ---
    // Business Info (Left)
    let textX = 14;
    
    if (businessProfile?.logoBase64) {
        try {
            const isPng = businessProfile.logoBase64.startsWith('data:image/png');
            doc.addImage(businessProfile.logoBase64, isPng ? 'PNG' : 'JPEG', 14, 14, 24, 24);
            textX = 42; // Shift text right of the logo
        } catch (e) {
            console.error("Failed to render logo: ", e);
        }
    }

    let yPos = 20;
    addText(businessProfile?.name || 'My Business', textX, yPos, 16, 'left', true);
    yPos += 8;
    if (businessProfile?.gstin) {
        addText(`GSTIN: ${businessProfile.gstin}`, textX, yPos, 10);
        yPos += 6;
    }
    if (businessProfile?.address) {
        addText(businessProfile.address, textX, yPos, 9);
        yPos += 5;
    }
    if (businessProfile?.phone || businessProfile?.email) {
        const contactInfo = [
            businessProfile.phone ? `Ph: ${businessProfile.phone}` : '',
            businessProfile.email ? `Email: ${businessProfile.email}` : ''
        ].filter(Boolean).join(' | ');
        addText(contactInfo, textX, yPos, 9);
        yPos += 5;
    }

    // Invoice Title (Right)
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    addText('TAX INVOICE', pageWidth - 14, 20, 22, 'right', true);

    doc.setTextColor(textColor[0], textColor[1], textColor[2]);
    addText(`Invoice #: ${invoice.number}`, pageWidth - 14, 29, 10, 'right', true);
    addText(`Date: ${format(new Date(invoice.date), 'dd MMM yyyy')}`, pageWidth - 14, 34, 10, 'right');
    if (invoice.dueDate) {
        addText(`Due Date: ${format(new Date(invoice.dueDate), 'dd MMM yyyy')}`, pageWidth - 14, 39, 10, 'right');
    }

    // --- BILL TO SECTION ---
    const lineY = Math.max(46, yPos + 3);
    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.2);
    doc.line(14, lineY, pageWidth - 14, lineY);

    addText('Bill To:', 14, lineY + 8, 10, 'left', true);
    addText(invoice.partyName, 14, lineY + 14, 11, 'left', true);
    
    let partyY = lineY + 20;
    if (party) {
        if (party.gstin) {
            addText(`GSTIN: ${party.gstin}`, 14, partyY, 9);
            partyY += 5;
        }
        if (party.phone || party.email) {
            const customerContact = [
                party.phone ? `Ph: ${party.phone}` : '',
                party.email ? `Email: ${party.email}` : ''
            ].filter(Boolean).join(' | ');
            addText(customerContact, 14, partyY, 9);
            partyY += 5;
        }
        if (party.billingAddress) {
            addText(`Address: ${party.billingAddress}`, 14, partyY, 9);
            partyY += 5;
        }
    } else {
        // Fallback to walk-in details stored on invoice
        if (invoice.customerPhone) {
            addText(`Ph: ${invoice.customerPhone}`, 14, partyY, 9);
            partyY += 5;
        }
        if (invoice.customerAddress) {
            addText(`Address: ${invoice.customerAddress}`, 14, partyY, 9);
            partyY += 5;
        }
    }

    // --- ITEM TABLE ---
    const tableHead = [['Item', 'Qty', 'Rate', 'Discount', 'Tax %', 'Tax Amt', 'Amount']];
    const tableBody = invoice.items.map(item => {
        const lineTotalBeforeTax = (item.quantity * item.rate) - (item.discount || 0);
        const taxAmt = (lineTotalBeforeTax * (item.taxRate || 0)) / 100;
        return [
            item.name,
            item.quantity.toString(),
            `Rs. ${item.rate.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
            item.discount ? `Rs. ${item.discount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '-',
            `${item.taxRate || 0}%`,
            `Rs. ${taxAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
            `Rs. ${item.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
        ];
    });

    const startTableY = Math.max(78, partyY + 4);

    autoTable(doc, {
        startY: startTableY,
        head: tableHead,
        body: tableBody,
        theme: 'grid',
        headStyles: {
            fillColor: primaryColor,
            textColor: [0, 0, 0],
            fontStyle: 'bold'
        },
        styles: {
            fontSize: 9,
            cellPadding: 4,
        },
        columnStyles: {
            0: { cellWidth: 'auto' }, // Item Name
            1: { halign: 'center' }, // Qty
            2: { halign: 'right' }, // Rate
            3: { halign: 'right' }, // Discount
            4: { halign: 'center' }, // Tax %
            5: { halign: 'right' }, // Tax Amt
            6: { halign: 'right', fontStyle: 'bold' } // Amount
        }
    });

    // --- TOTALS SECTION ---
    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    const finalY = (lastAutoTable && lastAutoTable.finalY ? lastAutoTable.finalY : 150) + 10;

    const rightColX = pageWidth - 80;
    const amountsX = pageWidth - 14;

    // Subtotal
    addText('Subtotal:', rightColX, finalY, 10, 'left');
    addText(`Rs. ${invoice.subTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, finalY, 10, 'right');

    // Discount Total
    if (invoice.discountTotal > 0) {
        addText('Total Discount:', rightColX, finalY + 6, 10, 'left');
        addText(`-Rs. ${invoice.discountTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, finalY + 6, 10, 'right');
    }

    const offsetTax = invoice.discountTotal > 0 ? 12 : 6;
    // Tax Total
    addText('Total Tax (GST):', rightColX, finalY + offsetTax, 10, 'left');
    addText(`Rs. ${invoice.taxAmountTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, finalY + offsetTax, 10, 'right');

    // Grand Total Line
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.5);
    doc.line(rightColX, finalY + offsetTax + 4, amountsX, finalY + offsetTax + 4);

    // Grand Total
    const gTotalY = finalY + offsetTax + 11;
    addText('Grand Total:', rightColX, gTotalY, 11, 'left', true);
    addText(`Rs. ${invoice.grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, gTotalY, 11, 'right', true);

    // Amount Paid & Balance Due Details
    const balanceDue = invoice.grandTotal - invoice.amountPaid;
    let nextY = gTotalY + 6;
    
    addText('Amount Paid:', rightColX, nextY, 9, 'left');
    addText(`Rs. ${invoice.amountPaid.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, nextY, 9, 'right');
    nextY += 5;

    addText('Balance Due:', rightColX, nextY, 10, 'left', true);
    addText(`Rs. ${balanceDue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, nextY, 10, 'right', true);

    // Status Stamp
    if (invoice.status === 'paid') {
        doc.setTextColor(0, 180, 0);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (doc as jsPDF & { text: (text: string, x: number, y: number, options?: any) => void }).text('PAID', 14, finalY + 12, { angle: 45, renderingMode: 'fill' });
    } else {
        if (balanceDue > 0) {
            try {
                const upiId = businessProfile?.upiId || 'udyammitra@upi';
                const upiUri = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(businessProfile?.name || 'My Business')}&am=${Number(balanceDue.toFixed(2))}&cu=INR&tn=${encodeURIComponent(`Invoice ${invoice.number}`)}`;
                const qrDataUrl = await QRCode.toDataURL(upiUri, { margin: 1, width: 150 });
                doc.addImage(qrDataUrl, 'PNG', 14, finalY, 32, 32);
                addText('Scan to pay', 30, finalY + 36, 9, 'center', true);
                if (!businessProfile?.upiId) {
                    addText('(Demo UPI - Set in Settings)', 30, finalY + 40, 7, 'center');
                } else {
                    addText(`UPI: ${upiId}`, 30, finalY + 40, 7, 'center');
                }
            } catch (e) {
                console.error("Failed to generate QR code for PDF: ", e);
            }
        }
    }

    // --- SIGNATURE SECTION ---
    if (businessProfile?.signatureBase64) {
        try {
            const isPng = businessProfile.signatureBase64.startsWith('data:image/png');
            const sigWidth = 36;
            const sigHeight = 12;
            doc.addImage(businessProfile.signatureBase64, isPng ? 'PNG' : 'JPEG', pageWidth - 50, nextY + 10, sigWidth, sigHeight);
            doc.setDrawColor(200, 200, 200);
            doc.setLineWidth(0.1);
            doc.line(pageWidth - 55, nextY + 23, pageWidth - 14, nextY + 23);
            addText('Authorized Signatory', pageWidth - 34, nextY + 27, 8, 'center', true);
        } catch (e) {
            console.error("Failed to render signature in PDF: ", e);
        }
    } else {
        doc.setTextColor(150, 150, 150);
        doc.setFontSize(8);
        doc.text('This is a computer-generated invoice and requires no signature.', pageWidth / 2, pageHeight - 10, { align: 'center' });
    }

    // Return Blob or Save the PDF
    if (action === 'blob') {
        return doc.output('blob');
    } else {
        const safePartyName = (invoice.partyName || 'Party').replace(/\s+/g, '_');
        doc.save(`${invoice.number}_${safePartyName}.pdf`);
    }
}
