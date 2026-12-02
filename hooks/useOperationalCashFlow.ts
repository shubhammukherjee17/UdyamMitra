import { useEffect, useMemo } from 'react';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { cashMovements } from '@/lib/transactions/cashFlow';

export function useOperationalCashFlow() {
  const { transactions, access, transactionsReady, isLoading: transactionsLoading } = useTransactionStore();
  const { expenses, fetchData, expensesReady, businessId, isLoading: expensesLoading } = useExpenseStore();
  useEffect(() => { void fetchData(); }, [businessId, fetchData]);
  const movements = useMemo(() => cashMovements(transactions, expenses), [transactions, expenses]);
  const scope = transactionsReady ? access?.scope : null;
  const fullTransactions = scope === 'owner' || scope === 'both';
  const inflows = fullTransactions || scope === 'sales';
  const purchases = fullTransactions || scope === 'purchases';
  const outflows = purchases && expensesReady && businessId === access?.businessId;
  const visibility = useMemo(() => ({ inflows, outflows, purchases }), [inflows, outflows, purchases]);
  return {
    movements, visibility,
    loading: transactionsLoading || expensesLoading,
  };
}
