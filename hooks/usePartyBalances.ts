import { useMemo } from 'react';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import { partyBalance, canViewPartyBalance } from '@/lib/parties/ledger';
import type { Transaction } from '@/types';

export function usePartyBalances(enabled = true) {
  const rawParties = useMasterDataStore((state) => state.parties);
  const businessId = useMasterDataStore((state) => state.businessId);
  const masterLoading = useMasterDataStore((state) => state.isLoading);
  const partyAccess = useMasterDataStore((state) => state.canViewParties);
  const { transactions, access, transactionsReady, isLoading } = useTransactionStore();

  return useMemo(() => {
    const scope = transactionsReady && Boolean(businessId) && access?.businessId === businessId ? access.scope : null;
    const byParty = new Map<string, Transaction[]>();
    if (enabled && scope) for (const row of transactions) {
      const group = byParty.get(row.partyId);
      if (group) group.push(row);
      else byParty.set(row.partyId, [row]);
    }
    const parties = enabled ? rawParties.map((party) => {
      const available = canViewPartyBalance(party.type, scope);
      if (!available) return { ...party, currentBalance: 0, balanceAvailable: false };
      const ledger = partyBalance(party, byParty.get(party.id) ?? []);
      return { ...party, openingBalance: ledger.openingBalance, currentBalance: ledger.balance, balanceAvailable: true };
    }) : [];
    return {
      parties, loading: masterLoading || isLoading,
      salesAvailable: partyAccess && canViewPartyBalance('customer', scope),
      purchasesAvailable: partyAccess && canViewPartyBalance('vendor', scope),
    };
  }, [access, businessId, enabled, isLoading, masterLoading, partyAccess, rawParties, transactions, transactionsReady]);
}
