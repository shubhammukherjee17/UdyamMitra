export const maxManualBalance = 1_000_000_000;
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const formatAccountBalance = (amount: number) => rupees.format(amount);

export type AccountFields = {
  type: 'bank' | 'cash';
  name: string;
  accountNumber?: string;
  ifscCode?: string;
  openingBalance: number;
  currentBalance: number;
};

export type BankAccount = AccountFields & { id: string; hasStatements?: boolean };
export class AccountChangeError extends Error {}

function isBalance(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= maxManualBalance;
}

function manualBalance(value: number) {
  if (!isBalance(value) || Math.abs(value - Math.round(value * 100) / 100) > 1e-8) {
    throw new Error('Enter a balance between −₹100 crore and ₹100 crore with up to two decimals.');
  }
  return Math.round(value * 100) / 100;
}

export function validateAccount(fields: AccountFields): AccountFields {
  const name = fields.name.trim();
  if (!name || name.length > 100) throw new Error('Enter an account name of up to 100 characters.');
  if (fields.type !== 'bank' && fields.type !== 'cash') throw new Error('Choose a bank or cash account.');
  const accountNumber = fields.type === 'bank' ? fields.accountNumber?.trim() || '' : '';
  const ifscCode = fields.type === 'bank' ? fields.ifscCode?.trim().toUpperCase() || '' : '';
  if (accountNumber.length > 40 || ifscCode.length > 20) throw new Error('The account reference or IFSC is too long.');
  return { name, type: fields.type, accountNumber, ifscCode,
    openingBalance: manualBalance(fields.openingBalance), currentBalance: manualBalance(fields.currentBalance) };
}

export function readAccount(id: string, fields: Partial<Omit<BankAccount, 'id'>>): BankAccount {
  const openingBalance = isBalance(fields.openingBalance) ? fields.openingBalance : fields.currentBalance;
  const currentBalance = isBalance(fields.currentBalance) ? fields.currentBalance : openingBalance;
  if (!isBalance(openingBalance) || !isBalance(currentBalance) ||
    (fields.type !== 'bank' && fields.type !== 'cash')) {
    throw new Error('A stored account has invalid balances or type.');
  }
  return {
    id, type: fields.type, name: typeof fields.name === 'string' ? fields.name : '',
    ...(fields.hasStatements === true ? { hasStatements: true } : {}),
    accountNumber: typeof fields.accountNumber === 'string' ? fields.accountNumber : '',
    ifscCode: typeof fields.ifscCode === 'string' ? fields.ifscCode : '',
    openingBalance: Math.round(openingBalance * 100) / 100, currentBalance: Math.round(currentBalance * 100) / 100,
  };
}

export function manualAccountTotals(accounts: Pick<BankAccount, 'type' | 'currentBalance'>[]) {
  let bank = 0;
  let cash = 0;
  for (const account of accounts) {
    const paise = Math.round(account.currentBalance * 100);
    if (account.type === 'bank') bank += paise;
    else cash += paise;
  }
  return { bank: bank / 100, cash: cash / 100, total: (bank + cash) / 100 };
}

export function mergeAccountEdit(original: AccountFields, latest: AccountFields, input: AccountFields) {
  const next = validateAccount(input);
  const fields = Object.keys(next) as (keyof AccountFields)[];
  const changed = fields.filter(field => next[field] !== original[field]);
  if (changed.some(field => latest[field] !== original[field] && latest[field] !== next[field])) {
    throw new AccountChangeError('This account changed while you were editing it. Reload the account and try again.');
  }
  return validateAccount({ ...latest, ...Object.fromEntries(changed.map(field => [field, next[field]])) });
}
