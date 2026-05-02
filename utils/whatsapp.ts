/**
 * Utility functions for WhatsApp integration
 */

export const sendWhatsAppReminder = (partyName: string, phone: string, amountOwed: number) => {
  if (!phone) return;

  // Clean the phone number (remove spaces, dashes, etc.)
  let cleanPhone = phone.replace(/\D/g, '');

  // If it's a standard Indian 10-digit number, prepend 91
  if (cleanPhone.length === 10) {
    cleanPhone = '91' + cleanPhone;
  }

  // Construct the polite reminder message
  const amountStr = Number(amountOwed).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const message = `Hi ${partyName},

This is a gentle reminder regarding an outstanding balance of Rs. ${amountStr} on your account. 

Please let us know when we can expect the payment, or if you need any clarification regarding the invoices.

Thank you!`;

  // Encode the message for the URL
  const encodedMessage = encodeURIComponent(message);

  // Open WhatsApp Web/App deep link
  window.open(`https://wa.me/${cleanPhone}?text=${encodedMessage}`, '_blank', 'noopener,noreferrer');
};
