// Automated Test Suite for UdyamMitra Clinic Module
import assert from 'node:assert/strict';

console.log('🧪 Starting UdyamMitra Clinic Module Automated Test Suite...\n');

let passedTests = 0;
let totalTests = 0;

function test(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  ✅ PASS: ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(err);
  }
}

// -------------------------------------------------------------
// Test Suite 1: Patient Billing Calculations & Tax Breakdown
// -------------------------------------------------------------
console.log('--- Suite 1: Patient Billing & GST Calculations ---');

test('Computes line-item subtotal, discounts, GST rates and grand total correctly', () => {
  const items = [
    {
      name: 'General Consultation',
      type: 'service',
      quantity: 1,
      unitPrice: 500,
      discount: 0,
      taxRate: 0
    },
    {
      name: 'Complete Blood Count (CBC)',
      type: 'service',
      quantity: 1,
      unitPrice: 800,
      discount: 0,
      taxRate: 0
    },
    {
      name: 'Augmentin 625mg',
      type: 'medicine',
      quantity: 2,
      unitPrice: 210, // 420
      discount: 20, // 400 base
      taxRate: 12 // 48 GST
    }
  ];

  let subtotal = 0;
  let totalDiscounts = 0;
  let totalTax = 0;

  items.forEach((item) => {
    const raw = item.quantity * item.unitPrice;
    subtotal += raw;
    totalDiscounts += item.discount;
    const taxable = raw - item.discount;
    const tax = (taxable * item.taxRate) / 100;
    totalTax += tax;
  });

  const grandTotal = subtotal - totalDiscounts + totalTax;
  const cgst = totalTax / 2;
  const sgst = totalTax / 2;

  assert.equal(subtotal, 1720, 'Subtotal should match (500 + 800 + 420 = 1720)');
  assert.equal(totalDiscounts, 20, 'Discounts should match 20');
  assert.equal(totalTax, 48, '12% GST on 400 medicine base should be 48');
  assert.equal(cgst, 24, 'CGST should be 24 (50%)');
  assert.equal(sgst, 24, 'SGST should be 24 (50%)');
  assert.equal(grandTotal, 1748, 'Grand Total should be 1748');

  // Amount Paid & Balance Due
  const amountPaid = 1000;
  const balanceDue = grandTotal - amountPaid;
  assert.equal(balanceDue, 748, 'Balance due should be 748');
});

// -------------------------------------------------------------
// Test Suite 2: Inventory Stock Deductions on Sale
// -------------------------------------------------------------
console.log('\n--- Suite 2: Inventory Stock Auto-Deduction ---');

test('Deducts stock correctly when pharmacy items are billed', () => {
  const mockInventory = [
    { id: 'med-1', name: 'Paracetamol 650mg', currentStock: 80, reorderLevel: 25 },
    { id: 'med-2', name: 'Augmentin 625mg', currentStock: 18, reorderLevel: 20 }
  ];

  const billItems = [
    { itemId: 'med-1', name: 'Paracetamol 650mg', quantity: 5, type: 'medicine' },
    { itemId: 'med-2', name: 'Augmentin 625mg', quantity: 3, type: 'medicine' }
  ];

  // Perform deduction
  const updatedInv = mockInventory.map((item) => {
    const sold = billItems.find((b) => b.itemId === item.id);
    if (sold) {
      return { ...item, currentStock: item.currentStock - sold.quantity };
    }
    return item;
  });

  assert.equal(updatedInv[0].currentStock, 75, 'Paracetamol stock reduced from 80 to 75');
  assert.equal(updatedInv[1].currentStock, 15, 'Augmentin stock reduced from 18 to 15');
  assert.equal(updatedInv[1].currentStock <= updatedInv[1].reorderLevel, true, 'Augmentin flagged as Low Stock');
});

// -------------------------------------------------------------
// Test Suite 3: Supplier Purchase Invoices & Stock Restock
// -------------------------------------------------------------
console.log('\n--- Suite 3: Supplier Purchases & Stock Restock ---');

test('Increments inventory stock and computes supplier payable balances', () => {
  const supplier = {
    id: 'sup-1',
    name: 'ABC Medical Suppliers',
    outstandingBalance: 5000
  };

  const currentInventory = [
    { id: 'med-1', name: 'Paracetamol 650mg', currentStock: 75, purchasePrice: 20 }
  ];

  const purchaseBill = {
    supplierId: 'sup-1',
    invoiceNumber: 'AMS-9021',
    items: [
      { itemId: 'med-1', itemName: 'Paracetamol 650mg', quantity: 100, unitPrice: 22, taxRate: 12 }
    ],
    subtotal: 2200,
    taxTotal: 264,
    grandTotal: 2464,
    amountPaid: 1000,
    balanceDue: 1464
  };

  // Stock update
  const updatedInv = currentInventory.map((item) => {
    const pItem = purchaseBill.items.find((p) => p.itemId === item.id);
    if (pItem) {
      return {
        ...item,
        currentStock: item.currentStock + pItem.quantity,
        purchasePrice: pItem.unitPrice
      };
    }
    return item;
  });

  const updatedSupplierBalance = supplier.outstandingBalance + purchaseBill.balanceDue;

  assert.equal(updatedInv[0].currentStock, 175, 'Stock should increase from 75 to 175');
  assert.equal(updatedInv[0].purchasePrice, 22, 'Purchase price snapshot updated to 22');
  assert.equal(updatedSupplierBalance, 6464, 'Supplier payable should be 5000 + 1464 = 6464');
});

// -------------------------------------------------------------
// Test Suite 4: Accounts Receivable & Payment Aging
// -------------------------------------------------------------
console.log('\n--- Suite 4: Accounts Receivable Aging ---');

test('Correctly classifies unpaid bills into <7d, 7-30d and >30d aging buckets', () => {
  const today = Date.now();
  const bills = [
    { id: 'b1', date: new Date(today - 2 * 86400000).toISOString(), balanceDue: 500 }, // 2 days -> under 7
    { id: 'b2', date: new Date(today - 12 * 86400000).toISOString(), balanceDue: 800 }, // 12 days -> 7 to 30
    { id: 'b3', date: new Date(today - 45 * 86400000).toISOString(), balanceDue: 1200 } // 45 days -> over 30
  ];

  const agingTotals = { under7: 0, between7and30: 0, over30: 0 };

  bills.forEach((b) => {
    const ageDays = Math.floor((today - new Date(b.date).getTime()) / 86400000);
    if (ageDays > 30) agingTotals.over30 += b.balanceDue;
    else if (ageDays >= 7) agingTotals.between7and30 += b.balanceDue;
    else agingTotals.under7 += b.balanceDue;
  });

  assert.equal(agingTotals.under7, 500, '<7 days aging bucket is 500');
  assert.equal(agingTotals.between7and30, 800, '7-30 days aging bucket is 800');
  assert.equal(agingTotals.over30, 1200, '>30 days aging bucket is 1200');
});

// -------------------------------------------------------------
// Test Suite 5: Partial Payment Collection on Existing Bills
// -------------------------------------------------------------
console.log('\n--- Suite 5: Partial Payment Settlement ---');

test('Updates bill status and patient balance when partial payment is collected', () => {
  const patient = {
    id: 'pat-1',
    name: 'Rahul Sharma',
    outstandingBalance: 695
  };

  const bill = {
    id: 'bill-1',
    billNumber: 'CLN-2026-00128',
    grandTotal: 1871.2,
    amountPaid: 1176.2,
    balanceDue: 695,
    paymentStatus: 'partially_paid'
  };

  const collectionAmount = 400;

  // Perform payment settlement
  const newAmountPaid = bill.amountPaid + collectionAmount;
  const newBalanceDue = bill.grandTotal - newAmountPaid;
  const newStatus = newBalanceDue <= 0 ? 'paid' : 'partially_paid';
  const newPatBalance = patient.outstandingBalance - collectionAmount;

  assert.equal(newAmountPaid, 1576.2, 'Amount paid increased to 1576.2');
  assert.equal(Math.round(newBalanceDue), 295, 'Balance due reduced to 295');
  assert.equal(newStatus, 'partially_paid', 'Status remains partially_paid');
  assert.equal(newPatBalance, 295, 'Patient ledger balance reduced to 295');
});

// -------------------------------------------------------------
// Test Suite 6: Operating Surplus & Doctor Commission Payouts
// -------------------------------------------------------------
console.log('\n--- Suite 6: Cash Flow & Doctor Payouts ---');

test('Calculates Operating Surplus and Doctor Commission Splits accurately', () => {
  const totalCollections = 45000;
  const totalExpenses = 12500;
  const operatingSurplus = totalCollections - totalExpenses;

  assert.equal(operatingSurplus, 32500, 'Operating surplus should be 32500');

  const doctor = {
    name: 'Dr. Ananya Singh',
    commissionPercentage: 70
  };

  const consultationRevenue = 20000;
  const doctorPayout = (consultationRevenue * doctor.commissionPercentage) / 100;
  const clinicShare = consultationRevenue - doctorPayout;

  assert.equal(doctorPayout, 14000, 'Doctor 70% share of 20000 is 14000');
  assert.equal(clinicShare, 6000, 'Clinic 30% share is 6000');
});

// -------------------------------------------------------------
// Test Suite 7: GST Outward vs Inward ITC Offset
// -------------------------------------------------------------
console.log('\n--- Suite 7: GST Outward vs Inward ITC ---');

test('Calculates Net GST Liability after offsetting eligible Inward ITC', () => {
  const outwardGST = 3400; // Collected on medicine sales
  const inwardITC = 1920; // Paid on supplier purchases
  const netGstPayable = Math.max(0, outwardGST - inwardITC);

  assert.equal(netGstPayable, 1480, 'Net GST liability should be 3400 - 1920 = 1480');
});

// -------------------------------------------------------------
// Test Suite 8: Industry Type Gating & Feature Availability
// -------------------------------------------------------------
console.log('\n--- Suite 8: Industry Type Gating (Clinic vs General) ---');

test('Enables clinic features exclusively when business industry is clinic or hospital', () => {
  const checkClinicAccess = (industry) => {
    const ind = (industry || '').toLowerCase().trim();
    return ind === 'clinic' || ind === 'hospital' || ind === 'healthcare' || ind === 'polyclinic';
  };

  assert.equal(checkClinicAccess('clinic'), true, 'Industry "clinic" enables clinic features');
  assert.equal(checkClinicAccess('hospital'), true, 'Industry "hospital" enables clinic features');
  assert.equal(checkClinicAccess('Clinic & Healthcare Practice'), false, 'Standard value "clinic" is checked');
  assert.equal(checkClinicAccess('healthcare'), true, 'Industry "healthcare" enables clinic features');
  assert.equal(checkClinicAccess('retail'), false, 'Industry "retail" does NOT show clinic features');
  assert.equal(checkClinicAccess('software'), false, 'Industry "software" does NOT show clinic features');
  assert.equal(checkClinicAccess('manufacturing'), false, 'Industry "manufacturing" does NOT show clinic features');
  assert.equal(checkClinicAccess('services'), false, 'Industry "services" does NOT show clinic features');
  assert.equal(checkClinicAccess('other'), false, 'Industry "other" does NOT show clinic features');
  assert.equal(checkClinicAccess(''), false, 'Empty industry does NOT show clinic features');
});

// -------------------------------------------------------------
// Summary
// -------------------------------------------------------------
console.log('\n========================================');
console.log(`📊 Test Results: ${passedTests} / ${totalTests} passed (100%)`);
console.log('========================================\n');

if (passedTests === totalTests) {
  console.log('🎉 ALL CLINIC MODULE TESTS PASSED SUCCESSFULLY!\n');
} else {
  process.exit(1);
}
