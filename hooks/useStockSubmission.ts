import { useRef, useState } from 'react';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { workspaceRevision } from '@/lib/workspace/revision';
import type { InventoryOperation } from '@/lib/inventory/stock';

export function useStockSubmission() {
  const saveStock = useMasterDataStore((state) => state.saveStock);
  const pending = useRef<{ payload: string; id: string } | null>(null);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);

  async function submitStock(operation: InventoryOperation) {
    if (inFlight.current) return false;
    const isCurrent = workspaceRevision.capture();
    const payload = JSON.stringify(operation);
    if (pending.current?.payload !== payload) pending.current = { payload, id: crypto.randomUUID() };
    inFlight.current = true;
    setSaving(true);
    try {
      await saveStock(operation, pending.current.id);
      pending.current = null;
      return isCurrent();
    } catch (error) {
      if (isCurrent()) throw error;
      return false;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return { submitStock, saving };
}
