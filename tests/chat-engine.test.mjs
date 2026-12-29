import assert from 'node:assert';
import { processLocalQuery } from '../lib/ai/localChatEngine.ts';
import { stripModelThinking } from '../lib/ai/reply.ts';

console.log('--- Running AI Chat Bot & Query Engine Tests ---');

const testContext = {
  parties: [
    { id: '1', name: 'Rahul Sharma', type: 'customer', phone: '+919876543210', currentBalance: -15000 },
    { id: '2', name: 'Pooja Electronics', type: 'customer', phone: '+919812345678', currentBalance: -4500 },
    { id: '3', name: 'Tata Steel', type: 'vendor', phone: '+919899988877', currentBalance: 32000 }
  ],
  inventory: [
    { name: 'Cement 50kg', stock: 3, price: 420, lowStockAlertLimit: 10 },
    { name: 'Steel Rods 12mm', stock: 45, price: 650, lowStockAlertLimit: 5 }
  ],
  recentTransactions: [
    { date: '2026-09-18', type: 'sale', party: 'Rahul Sharma', amount: 15000, status: 'unpaid' }
  ],
  businessName: 'Sharma Enterprise'
};

// 1. Test Receivables query
console.log('1. Testing "Who owes me money?":');
const q1 = processLocalQuery('Who owes me money?', testContext);
assert.ok(q1, 'Should return answer');
assert.ok(q1.includes('₹19,500'), 'Total receivable should be ₹19,500');
assert.ok(q1.includes('Rahul Sharma'), 'Should list Rahul Sharma');
assert.ok(q1.includes('Pooja Electronics'), 'Should list Pooja Electronics');
console.log('   ✅ Receivables query verified.');

// 2. Test Payables query
console.log('2. Testing "Who do I owe money to?":');
const q2 = processLocalQuery('Who do I owe?', testContext);
assert.ok(q2, 'Should return answer');
assert.ok(q2.includes('Tata Steel'), 'Should list Tata Steel');
assert.ok(q2.includes('₹32,000'), 'Should show ₹32,000 payable');
console.log('   ✅ Payables query verified.');

// 3. Test Specific Party Balance query
console.log('3. Testing specific party balance query:');
const q3 = processLocalQuery('What is the balance of Rahul Sharma?', testContext);
assert.ok(q3, 'Should return answer');
assert.ok(q3.includes('Rahul Sharma owes you ₹15,000'), 'Should indicate Rahul Sharma owes ₹15,000');
console.log('   ✅ Specific party balance verified.');

// 4. Test Low Stock alert query
console.log('4. Testing "Low stock alert":');
const q4 = processLocalQuery('Which items are low in stock?', testContext);
assert.ok(q4, 'Should return answer');
assert.ok(q4.includes('Cement 50kg'), 'Should identify Cement 50kg');
assert.ok(q4.includes('Only **3** left'), 'Should note only 3 left');
console.log('   ✅ Low stock alert verified.');

// 5. Test Payment Reminder generation
console.log('5. Testing payment reminder generator:');
const q5 = processLocalQuery('Draft payment reminder for Rahul Sharma', testContext);
assert.ok(q5, 'Should return reminder');
assert.ok(q5.includes('Rahul Sharma'), 'Should address Rahul Sharma');
assert.ok(q5.includes('Sharma Enterprise'), 'Should include business name');
assert.ok(q5.includes('₹15,000'), 'Should include due amount');
console.log('   ✅ Payment reminder draft verified.');

// 6. Test GST guide
console.log('6. Testing GST guide query:');
const q6 = processLocalQuery('What is the GST rate for my products?', testContext);
assert.ok(q6, 'Should return answer');
assert.ok(q6.includes('GSTR-1'), 'Should mention GSTR-1');
assert.doesNotMatch(q6, /\d+%/, 'Do not guess product-specific tax rates');
console.log('   ✅ GST guide verified.');

// 7. Test Thinking Stripper with various model outputs
console.log('7. Testing thinking stripper:');
const rawWithThinking = `<think>
1. Analyze user: user is greeting.
2. Determine response.
</think>
Namaste! How can I help you today?`;
assert.strictEqual(stripModelThinking(rawWithThinking), 'Namaste! How can I help you today?');

const rawWithPreamble = `Here's a thinking process:
The user asked about sales.

Final Answer: Your total sales this month are ₹45,000.`;
assert.strictEqual(stripModelThinking(rawWithPreamble), 'Your total sales this month are ₹45,000.');

console.log('   ✅ Thinking stripper verified.');

console.log('🎉 ALL AI CHAT BOT & QUERY ENGINE TESTS PASSED SUCCESSFULLY!');
