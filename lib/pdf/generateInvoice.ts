import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Transaction } from '@/types';
import { format } from 'date-fns';
import QRCode from 'qrcode';

export async function generateInvoicePDF(invoice: Transaction, businessProfile: { name?: string; gstin?: string; address?: string; logoBase64?: string; upiId?: string } | undefined | null, action: 'save' | 'blob' = 'save'): Promise<Blob | void> {
    // Initialize A4 PDF
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    // Define Colors
    const primaryColor: [number, number, number] = [0, 234, 119]; // Neon Green Theme #00ea77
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

    addText(businessProfile?.name || 'My Business', textX, 20, 16, 'left', true);
    if (businessProfile?.gstin) {
        addText(`GSTIN: ${businessProfile.gstin}`, textX, 28, 10);
    }
    if (businessProfile?.address) {
        addText(businessProfile.address, textX, 34, 10);
    }

    // Invoice Title (Right)
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    addText('TAX INVOICE', pageWidth - 14, 20, 22, 'right', true);

    doc.setTextColor(textColor[0], textColor[1], textColor[2]);
    addText(`Invoice #: ${invoice.number}`, pageWidth - 14, 30, 10, 'right', true);
    addText(`Date: ${format(new Date(invoice.date), 'dd MMM yyyy')}`, pageWidth - 14, 36, 10, 'right');
    if (invoice.dueDate) {
        addText(`Due Date: ${format(new Date(invoice.dueDate), 'dd MMM yyyy')}`, pageWidth - 14, 42, 10, 'right');
    }

    // --- BILL TO SECTION ---
    doc.setDrawColor(200, 200, 200);
    doc.line(14, 50, pageWidth - 14, 50);

    addText('Bill To:', 14, 60, 11, 'left', true);
    addText(invoice.partyName, 14, 66, 12, 'left', true);
    // Optional party details would go here if we populated them in transaction

    // --- ITEM TABLE ---
    const tableHead = [['Item', 'Qty', 'Rate', 'Discount', 'Tax %', 'Amount']];
    const tableBody = invoice.items.map(item => [
        item.name,
        item.quantity.toString(),
        `Rs. ${item.rate.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
        item.discount ? `${item.discount}%` : '-',
        `${item.taxRate || 0}%`,
        `Rs. ${item.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    ]);

    autoTable(doc, {
        startY: 80,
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
            3: { halign: 'center' }, // Discount
            4: { halign: 'center' }, // Tax %
            5: { halign: 'right', fontStyle: 'bold' } // Amount
        }
    });

    // --- TOTALS SECTION ---
    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    const finalY = (lastAutoTable && lastAutoTable.finalY ? lastAutoTable.finalY : 150) + 10;

    const rightColX = pageWidth - 75;
    const amountsX = pageWidth - 14;

    // Subtotal
    addText('Subtotal:', rightColX, finalY, 10, 'left');
    addText(`Rs. ${invoice.subTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, finalY, 10, 'right');

    // Tax Total
    addText('Total Tax:', rightColX, finalY + 8, 10, 'left');
    addText(`Rs. ${invoice.taxAmountTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, finalY + 8, 10, 'right');

    // Ground Total Line
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.5);
    doc.line(rightColX, finalY + 12, amountsX, finalY + 12);

    // Grand Total
    addText('Grand Total:', rightColX, finalY + 20, 12, 'left', true);
    addText(`Rs. ${invoice.grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, amountsX, finalY + 20, 12, 'right', true);

    // Status Stamp
    if (invoice.status === 'paid') {
        doc.setTextColor(0, 200, 0);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (doc as jsPDF & { text: (text: string, x: number, y: number, options?: any) => void }).text('PAID', 14, finalY + 20, { angle: 45, renderingMode: 'fill' });
    } else {
        const balanceDue = invoice.grandTotal - invoice.amountPaid;
        if (balanceDue > 0 && businessProfile?.upiId) {
            try {
                const upiUri = `upi://pay?pa=${businessProfile.upiId}&pn=${encodeURIComponent(businessProfile.name || '')}&am=${Number(balanceDue.toFixed(2))}&cu=INR&tn=${encodeURIComponent(`Invoice ${invoice.number}`)}`;
                const qrDataUrl = await QRCode.toDataURL(upiUri, { margin: 1, width: 150 });
                doc.addImage(qrDataUrl, 'PNG', 14, finalY, 32, 32);
                addText('Scan to pay', 30, finalY + 37, 9, 'center', true);
            } catch (e) {
                console.error("Failed to generate QR code for PDF: ", e);
            }
        }
    }

    // --- FOOTER ---
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setTextColor(150, 150, 150);
    doc.setFontSize(8);
    doc.text('This is a computer-generated invoice and requires no signature.', pageWidth / 2, pageHeight - 10, { align: 'center' });

    // Return Blob or Save the PDF
    if (action === 'blob') {
        return doc.output('blob');
    } else {
        const safePartyName = (invoice.partyName || 'Party').replace(/\s+/g, '_');
        doc.save(`${invoice.number}_${safePartyName}.pdf`);
    }
}
