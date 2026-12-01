import { useMemo } from 'react';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import { buildPartyLedger, canViewPartyBalance, type PartyLedger } from '@/lib/parties/ledger';
import type { Transaction } from '@/types';

export function usePartyBalances() {
  const rawParties = useMasterDataStore((state) => state.parties);
  const businessId = useMasterDataStore((state) => state.businessId);
  const masterLoading = useMasterDataStore((state) => state.isLoading);
  const partyAccess = useMasterDataStore((state) => state.canViewParties);
  const { transactions, access, transactionsReady, isLoading } = useTransactionStore();

  return useMemo(() => {
    const scope = transactionsReady && Boolean(businessId) && access?.businessId === businessId ? access.scope : null;
    const byParty = new Map<string, Transaction[]>();
    if (scope) for (const row of transactions) {
      const group = byParty.get(row.partyId);
      if (group) group.push(row);
      else byParty.set(row.partyId, [row]);
    }
    const ledgers = new Map<string, PartyLedger>();
    const parties = rawParties.map((party) => {
      const available = canViewPartyBalance(party.type, scope);
      if (!available) return { ...party, currentBalance: 0, balanceAvailable: false };
      const ledger = buildPartyLedger(party, byParty.get(party.id) ?? []);
      ledgers.set(party.id, ledger);
      return { ...party, openingBalance: ledger.openingBalance, currentBalance: ledger.balance, balanceAvailable: true };
    });
    return {
      parties, ledgers, loading: masterLoading || isLoading,
      salesAvailable: partyAccess && canViewPartyBalance('customer', scope),
      purchasesAvailable: partyAccess && canViewPartyBalance('vendor', scope),
    };
  }, [access, businessId, isLoading, masterLoading, partyAccess, rawParties, transactions, transactionsReady]);
}
