/**
 * UdyamMitra Local Chat & Business Query Intelligence Engine
 * Provides instant, zero-latency, 100% accurate responses for business queries
 * by analyzing live ledger, inventory, sales, and GST context.
 */

export interface BusinessContext {
  totalParties?: number;
  totalReceivable?: number;
  totalPayable?: number;
  parties?: {
    id?: string;
    name: string;
    type: 'customer' | 'vendor' | string;
    phone?: string;
    currentBalance: number;
    gstin?: string;
  }[];
  totalTransactions?: number;
  recentTransactions?: {
    date: string;
    type: string;
    party: string;
    amount: number;
    status: string;
  }[];
  inventory?: {
    name: string;
    stock: number;
    price: number;
    lowStockAlertLimit?: number;
  }[];
  businessName?: string;
}

/**
 * Formats a currency amount into standard Indian Rupee notation (₹XX,XXX.XX)
 */
function formatINR(amount: number): string {
  const abs = Math.abs(amount);
  return '₹' + abs.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

/**
 * Evaluates a user's query against local business context.
 * Returns a formatted Markdown answer if query intent is recognized, or null if it should be delegated to LLM.
 */
export function processLocalQuery(query: string, context?: BusinessContext): string | null {
  if (!query || !query.trim()) return null;

  const text = query.trim().toLowerCase();
  const parties = context?.parties || [];
  const inventory = context?.inventory || [];
  const transactions = context?.recentTransactions || [];

  // In UdyamMitra:
  // currentBalance < 0: Customer owes money (To Receive)
  // currentBalance > 0: User owes vendor money (To Pay)
  const receivables = parties.filter(p => p.currentBalance < 0);
  const payables = parties.filter(p => p.currentBalance > 0);

  const totalReceivable = receivables.reduce((sum, p) => sum + Math.abs(p.currentBalance), 0);
  const totalPayable = payables.reduce((sum, p) => sum + p.currentBalance, 0);

  // 1. GREETINGS & INTRO
  if (
    /^(hi|hello|hey|namaste|namaskar|pranam|good morning|good afternoon|good evening|kya haal hai|help)\b/i.test(text) &&
    text.split(' ').length <= 4
  ) {
    const bizGreeting = context?.businessName ? ` for **${context.businessName}**` : '';
    return `**Namaste! 🙏** I am your **UdyamMitra AI Assistant**${bizGreeting}.

Here is how I can help you today:
- 💰 **Pending Dues**: Ask *"Who owes me money?"* or *"Who do I have to pay?"*
- 📊 **Sales & Revenue**: Ask *"What are my total sales?"* or *"Show recent transactions"*
- 📦 **Stock & Inventory**: Ask *"Which items are low in stock?"*
- 📱 **Payment Reminders**: Ask *"Draft a payment reminder for [Party Name]"*
- 🧾 **GST & Invoicing**: Ask about tax slabs, GSTR-1, or credit terms

What would you like to check right now?`;
  }

  // 2. RECEIVABLES (Who owes me money? / Udhari / Dues to receive)
  if (
    /(who owes|who owe|owes me|owe me|receivable|to receive|pending dues|pending payment|udhari|baki hai|baki|kiska baki|due from customer|customer dues|money to collect)/i.test(
      text
    )
  ) {
    if (receivables.length === 0) {
      return `### 💰 Outstanding Receivables
Great news! **Nobody currently owes you money.** All customer balances are settled (₹0.00).

- Total Customers: **${parties.filter(p => p.type === 'customer').length}**
- Total Outstanding: **₹0**`;
    }

    const sortedReceivables = [...receivables].sort(
      (a, b) => Math.abs(b.currentBalance) - Math.abs(a.currentBalance)
    );

    const list = sortedReceivables
      .slice(0, 8)
      .map(p => `- **${p.name}**: ${formatINR(p.currentBalance)} ${p.phone ? `_(${p.phone})_` : ''}`)
      .join('\n');

    const extra =
      sortedReceivables.length > 8
        ? `\n_...and ${sortedReceivables.length - 8} more parties._`
        : '';

    return `### 💰 Outstanding Receivables (To Receive)
You have **${receivables.length} party/parties** with pending balances totaling **${formatINR(totalReceivable)}**:

${list}${extra}

💡 *Tip: You can send 1-click WhatsApp reminders from the **Parties** page, or ask me to draft a reminder message for any customer!*`;
  }

  // 3. PAYABLES (Who do I owe? / Vendor Dues / To Pay)
  if (
    /(who do i owe|who i owe|payable|to pay|vendor dues|vendor payment|kisko dena|kisko paise|supplier dues|money to pay)/i.test(
      text
    )
  ) {
    if (payables.length === 0) {
      return `### 💳 Outstanding Payables
Great news! **You have no pending payments to suppliers or vendors.** All vendor balances are settled (₹0.00).

- Total Vendors: **${parties.filter(p => p.type === 'vendor').length}**
- Total Payable: **₹0**`;
    }

    const sortedPayables = [...payables].sort((a, b) => b.currentBalance - a.currentBalance);
    const list = sortedPayables
      .slice(0, 8)
      .map(p => `- **${p.name}**: ${formatINR(p.currentBalance)} ${p.phone ? `_(${p.phone})_` : ''}`)
      .join('\n');

    const extra =
      sortedPayables.length > 8 ? `\n_...and ${sortedPayables.length - 8} more vendors._` : '';

    return `### 💳 Outstanding Payables (To Pay)
You have **${payables.length} vendor/vendor(s)** you owe money to, totaling **${formatINR(totalPayable)}**:

${list}${extra}

💡 *Tip: Record vendor payments directly in the **Purchases** or **Banking** tab to keep your ledger balanced.*`;
  }

  // 4. SPECIFIC PARTY BALANCE INQUIRY
  for (const party of parties) {
    if (party.name && party.name.length > 2) {
      const partyNameLower = party.name.toLowerCase();
      // Match exact or significant substring
      if (text.includes(partyNameLower) && (text.includes('balance') || text.includes('due') || text.includes('kitna') || text.includes('owes') || text.includes('status') || text.includes('hisab'))) {
        const bal = party.currentBalance;
        let statusText = '';
        if (bal < 0) {
          statusText = `**${party.name} owes you ${formatINR(bal)}** (To Receive).`;
        } else if (bal > 0) {
          statusText = `**You owe ${party.name} ${formatINR(bal)}** (To Pay).`;
        } else {
          statusText = `**Account is settled (₹0.00).**`;
        }

        return `### 👤 Party Details: ${party.name}
- **Type**: ${party.type.toUpperCase()}
- **Current Balance**: ${formatINR(bal)}
- **Status**: ${statusText}
${party.phone ? `- **Phone**: ${party.phone}` : ''}
${party.gstin ? `- **GSTIN**: \`${party.gstin}\`` : ''}

${bal < 0 ? `👉 Ask *"Draft a reminder for ${party.name}"* to generate a WhatsApp message!` : ''}`;
      }
    }
  }

  // 5. PAYMENT REMINDER GENERATION
  if (/(reminder|remind|draft reminder|whatsapp reminder|taqaza|payment message)/i.test(text)) {
    // Check if a specific party was mentioned
    const matchedParty = parties.find(
      p => p.name && text.includes(p.name.toLowerCase())
    );

    const targetParty = matchedParty || receivables[0];

    if (!targetParty) {
      return `### 📱 WhatsApp Payment Reminder
You currently have no parties with pending dues. If you have a specific customer in mind, let me know their name!`;
    }

    const amount = Math.abs(targetParty.currentBalance) || 0;
    const bizName = context?.businessName || 'our store';

    return `### 📱 Ready-to-Send WhatsApp Payment Reminder
Here is a professional and polite reminder message for **${targetParty.name}**:

---
> *Dear ${targetParty.name},*
> 
> *Greetings from ${bizName}!*
> *This is a gentle reminder regarding your pending balance of **${formatINR(amount)}**.*
> *Kindly arrange the payment at your earliest convenience. If you have already made the payment, please disregard this note.*
> 
> *Thank you for your business!*
> *— ${bizName}*
---

📋 You can copy this message and send it directly via WhatsApp, or click the **WhatsApp** icon on the **Parties** page for 1-click dispatch.`;
  }

  // 6. LOW STOCK & INVENTORY STATUS
  if (/(low.*stock|stock.*low|out of stock|stock alert|inventory|stock status|stock check|maal kitna|khatam|items.*low)/i.test(text)) {
    if (inventory.length === 0) {
      return `### 📦 Inventory Status
No items found in your inventory catalogue yet. You can add items or import an Excel sheet in the **Inventory** tab!`;
    }

    const lowStockItems = inventory.filter(item => {
      const limit = item.lowStockAlertLimit ?? 10;
      return item.stock <= limit;
    });

    if (lowStockItems.length === 0) {
      return `### 📦 Inventory Status: Healthy! ✅
All **${inventory.length} items** in your catalogue are well-stocked above their alert thresholds.

- Total Catalogue Items: **${inventory.length}**
- Low Stock Items: **0**`;
    }

    const list = lowStockItems
      .slice(0, 8)
      .map(
        i =>
          `- **${i.name}**: Only **${i.stock}** left in stock _(Alert limit: ${i.lowStockAlertLimit ?? 10}, Price: ${formatINR(i.price)})_`
      )
      .join('\n');

    return `### ⚠️ Low Stock Alert (${lowStockItems.length} items)
The following items need replenishment soon:

${list}

💡 *Tip: Go to **Purchases &rarr; New Purchase Order** to restock these items before they run out.*`;
  }

  // 7. SALES & TRANSACTIONS SUMMARY
  if (/(total sales|sales summary|recent sales|sales today|sales report|today's sales|how much sales|biki|revenue)/i.test(text)) {
    const saleTransactions = transactions.filter(
      t => t.type?.toLowerCase().includes('sale') || t.type?.toLowerCase().includes('invoice')
    );

    const totalSaleAmount = saleTransactions.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const recentList = saleTransactions
      .slice(0, 5)
      .map(t => `- **${t.date}**: ${formatINR(t.amount)} to **${t.party}** _(${t.status})_`)
      .join('\n');

    return `### 📊 Sales Overview
- **Recorded Sales**: **${saleTransactions.length}** transactions
- **Total Sales Value**: **${formatINR(totalSaleAmount)}**
${recentList ? `\n**Recent Invoices:**\n${recentList}` : ''}

💡 *Tip: View complete profit margins, category breakdowns, and GSTR summaries in the **Reports** tab.*`;
  }

  // 8. GST & TAX GUIDE
  if (/(gst rate|gst slab|what is gst|gstr-1|gstr 1|gstr-3b|hsn code|input tax credit|e-way bill|gst filing)/i.test(text)) {
    return `### 🧾 Indian GST Guide for MSMEs

**1. Standard GST Tax Slabs:**
- **0% (Exempt)**: Unbranded food grains, milk, fresh vegetables, healthcare services.
- **5%**: Packaged food items, apparel under ₹1000, transport services.
- **12% & 18%**: Standard rate for most services, machinery, manufactured goods, electronics.
- **28%**: Luxury items, automobiles, aerated drinks.

**2. Mandatory Filing Deadlines:**
- **GSTR-1 (Outward Sales)**: 11th of every month (or 13th for quarterly QRMP).
- **GSTR-3B (Summary & Tax Payment)**: 20th of every month.

**3. Composition Scheme:**
- Available for turnovers up to **₹1.5 Crore** (paying flat 1% to 5% tax without ITC).

💡 *UdyamMitra automatically calculates CGST, SGST, and IGST on your invoices and provides one-click GST tax summaries under **Clinic / Tools &rarr; Tax Assistant**.*`;
  }

  // Not handled locally; return null to delegate to AI model
  return null;
}
