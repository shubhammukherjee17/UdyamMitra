import type { assistantSales } from '@/lib/parties/ledger';

export interface BusinessContext {
  sales?: ReturnType<typeof assistantSales>;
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
  const inventory = context?.inventory || [];
  const normalized = text.replace(/[?.!]+$/, '').replace(/\s+/g, ' ').trim();
  if (/\b(sales?|revenue|biki|bikri)\b/.test(normalized)) {
    const request = normalized.replace(/^(?:show(?: me)?|what (?:are|is|were)|how much (?:are|were)) (?:my |our |the )?/, '');
    const revenue = /\brevenue\b/.test(request);
    const metric = request.replace(/\brevenue\b/, 'sales');
    const period = /^(?:(?:total )?sales (?:for )?today|today'?s? (?:total )?sales)$/.test(metric) ? 'daily'
      : /^(?:(?:total )?sales (?:for )?this month|this month'?s? sales)$/.test(metric) ? 'monthly'
      : /^(?:total sales|all time sales|sales all time)$/.test(metric) ? 'all' : null;
    if (!period) return 'For exact totals, ask “sales today”, “sales this month” or “total sales”. For other periods and filters, open Reports → Sales Register.';
    const totals = context?.sales;
    if (!totals) return 'A complete sales ledger is unavailable. Check your sales access or refresh the workspace before retrying.';
    const label = period === 'daily' ? totals.today : period === 'monthly' ? totals.month : 'All dates';
    const amount = revenue ? totals.revenue?.[period] : totals[period];
    if (amount == null) return 'Revenue unavailable. Review invoice subtotals and discounts in Reports.';
    if (revenue) return '**Revenue excluding GST • ' + label + ' (IST)**\n\n' +
      (amount < 0 ? '−' : '') + formatINR(amount / 100) +
      '\n\nAfter discounts and credit notes. Check Reports → Profit & Loss for costs and profit.';
    return '**Net invoiced sales • ' + label + ' (IST)**\n\n' + (amount < 0 ? '−' : '') + formatINR(amount / 100) +
      '\n\nPosted invoices including tax, less credit notes by document date. Payments, drafts and cancellations excluded. Based on the loaded ledger. Check Reports → Sales Register.';
  }
  if (/\b(gst|gstr|hsn|igst|cgst|sgst|input tax credit|e-way bill)\b/.test(text)) {
    return 'Check Reports → GST workspace for GSTR-1 preparation. Confirm the applicable product classification, rates and filing dates on the GST portal or with your tax professional.';
  }
  if (!context?.parties && /owe|receivable|payable|balance|due|remind|udhari|baki|payment|taqaza|hisab|kisko|to pay|to receive|to collect/.test(text)) {
    return 'Complete party balances are unavailable. Check your permissions and wait for the ledger to load.';
  }

  const parties = context?.parties ?? [];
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
- 📊 **Sales & Revenue**: Ask *"What are my total sales?"* or *"Sales today"*
- 📦 **Stock & Inventory**: Ask *"Which items are low in stock?"*
- 📱 **Payment Reminders**: Ask *"Draft a payment reminder for [Party Name]"*
- 🧾 **GST & Invoicing**: Ask where to review GST records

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
No outstanding receivable appears in the loaded party balances. Check individual invoices in Reports.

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
You have **${receivables.length} parties** with pending balances totaling **${formatINR(totalReceivable)}**:

${list}${extra}

💡 *Tip: Review overdue invoices in Reports before sending a reminder.*`;
  }

  // 3. PAYABLES (Who do I owe? / Vendor Dues / To Pay)
  if (
    /(who do i owe|who i owe|payable|to pay|vendor dues|vendor payment|kisko dena|kisko paise|supplier dues|money to pay)/i.test(
      text
    )
  ) {
    if (payables.length === 0) {
      return `### 💳 Outstanding Payables
No outstanding payable appears in the loaded party balances. Check individual bills in Reports.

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
You have **${payables.length} parties** you owe money to, totaling **${formatINR(totalPayable)}**:

${list}${extra}

💡 *Tip: Record vendor payments directly in the **Purchases** or **Banking** tab to keep your ledger balanced.*`;
  }

  // 4. SPECIFIC PARTY BALANCE INQUIRY
  const named = parties.filter(p => p.name && text.includes(p.name.toLowerCase()));
  if (named.length > 1 && /balance|due|kitna|owes|status|hisab|remind/.test(text)) return 'Multiple names match. Check the correct entry in Parties.';
  for (const party of named) {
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
    const matches = parties.filter(p => p.name && normalized.endsWith(' ' + p.name.toLowerCase()));
    if (matches.length !== 1 || matches[0].currentBalance >= 0) {
      return 'Specify one customer with an outstanding receivable. Check the name and balance in Parties before sending a reminder.';
    }
    const targetParty = matches[0];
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
    if (!context?.inventory) return 'Inventory is unavailable. Check your permissions and wait for the catalogue to load.';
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

  if (/\b(profit|income|expenses?|purchases?|cash flow|revenue|balances?|dues?|payments?|turnover|collections?)\b/.test(text)) {
    return 'I cannot verify that figure here. Check the relevant period and entries in Reports.';
  }
  return null;
}
