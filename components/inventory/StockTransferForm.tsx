'use client';

import { useMemo, useState } from 'react';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { StockTransfer } from '@/types';
import { ArrowLeftRight, X, AlertTriangle } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { useStockSubmission } from '@/hooks/useStockSubmission';
import { stockAt } from '@/lib/inventory/stock';
import { catalogSearch } from '@/lib/inventory/search';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { AlternateQuantity } from '@/components/inventory/AlternateQuantity';

export function StockTransferForm({ onSuccess, onCancel }: { onSuccess?: () => void, onCancel?: () => void }) {
    const { items, godowns } = useMasterDataStore();
    const { submitStock, saving: isSubmitting } = useStockSubmission();
    const [errorStr, setErrorStr] = useState<string | null>(null);

    const { register, handleSubmit, control, reset, setValue } = useForm<Omit<StockTransfer, 'id' | 'date' | 'itemName'>>({
        defaultValues: {
            itemId: '',
            fromGodownId: '',
            toGodownId: '',
            quantity: 1,
            reason: ''
        }
    });

    const [selectedItemId, selectedFromGodownId] = useWatch({ control, name: ['itemId', 'fromGodownId'] });

    const [query, setQuery] = useState('');
    const products = useMemo(() => items.filter(item => item.type === 'product'), [items]);
    const search = useMemo(() => products.length > 100 ? catalogSearch(products) : null, [products]);
    const options = useMemo(() => search ? search(query).slice(0, 100) : products, [search, query, products]);
    const selectedItem = options.find(i => i.id === selectedItemId);
    let maxAvailable = 0;
    let invalid = false;
    if (selectedItem && selectedFromGodownId) {
        try { maxAvailable = stockAt(selectedItem, selectedFromGodownId); }
        catch { invalid = true; }
    }

    const onSubmit = async (data: Omit<StockTransfer, 'id' | 'date' | 'itemName'>) => {
        setErrorStr(null);
        if (data.fromGodownId === data.toGodownId) {
            setErrorStr("Source and destination godowns cannot be the same.");
            return;
        }

        if (!Number.isFinite(data.quantity) || data.quantity <= 0) {
            setErrorStr("Quantity must be greater than 0.");
            return;
        }

        try {
            if (!await submitStock({ kind: 'transfer', ...data })) return;

            reset();
            setQuery('');
            if (onSuccess) onSuccess();
            else alert("Transfer successful");
        } catch (error: unknown) {
            setErrorStr(error instanceof Error ? error.message : "Failed to transfer stock.");
        }
    };

    if (godowns.length < 2) {
        return (
            <div className="bg-orange-500/10 border border-orange-500/20 text-orange-400 p-5 rounded-2xl flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-orange-500" />
                <div>
                    <h4 className="font-bold text-white">Multiple Godowns Required</h4>
                    <p className="text-sm mt-1 font-semibold">You need at least 2 godowns configured to perform a stock transfer. Please add them in the Godown Manager.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-[#111] rounded-2xl shadow-sm border border-white/10 overflow-hidden flex flex-col w-full max-w-lg">
            <div className="px-6 py-5 border-b border-white/5 flex justify-between items-center bg-[#0a0a0a]">
                <h2 className="text-lg font-bold text-white flex items-center gap-3">
                    <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-400">
                        <ArrowLeftRight className="w-5 h-5" />
                    </div>
                    Transfer Stock
                </h2>
                {onCancel && (
                    <button onClick={onCancel} className="text-slate-500 hover:text-white transition-colors bg-white/5 p-1.5 rounded-lg hover:bg-white/10">
                        <X className="h-5 w-5" />
                    </button>
                )}
            </div>

            <div className="p-6">
                {errorStr && (
                    <div role="alert" className="mb-6 bg-red-500/10 text-red-500 p-4 rounded-xl text-sm font-bold border border-red-500/20">
                        {errorStr}
                    </div>
                )}

                <form id="transfer-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                    <div className="space-y-2">
                        <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Select Item *</label>
                        {search && <>
                            <input type="search" aria-label="Find product for transfer" value={query}
                                onChange={e => { setValue('itemId', ''); setQuery(e.target.value); }}
                                placeholder="Product, batch or barcode"
                                className="w-full rounded-xl border border-white/15 bg-zinc-900 p-3 text-base text-white" />
                            <p className="text-xs text-zinc-400">Showing up to 100 products. Refine the search to find more.</p>
                        </>}
                        {invalid && <p role="alert" className="text-sm text-amber-300">Check this product’s stock quantities before transferring.</p>}
                        <select aria-label="Transfer product"
                            {...register("itemId", { required: true })}
                            className="w-full px-4 py-3 bg-[#0a0a0a] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium break-words whitespace-normal break-all"
                            style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}
                        >
                            <option value="">-- Choose Item --</option>
                            {options.map(item => (
                                <option key={item.id} value={item.id}>{itemDisplayName(item)}</option>
                            ))}
                        </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div className="space-y-2 relative pb-6">
                            <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">From Godown *</label>
                            <select
                                {...register("fromGodownId", { required: true })}
                                className="w-full px-4 py-3 bg-[#0a0a0a] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
                            >
                                <option value="">-- Choose Source --</option>
                                {godowns.map(g => (
                                    <option key={g.id} value={g.id}>{g.name}</option>
                                ))}
                            </select>
                            {selectedItem && selectedFromGodownId && (
                                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase absolute bottom-0 left-0">
                                    Available: <strong className={maxAvailable > 0 ? "text-emerald-400" : "text-red-500"}>{maxAvailable}</strong>
                                </p>
                            )}
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">To Godown *</label>
                            <select
                                {...register("toGodownId", { required: true })}
                                className="w-full px-4 py-3 bg-[#0a0a0a] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
                            >
                                <option value="">-- Choose Destination --</option>
                                {godowns.map(g => (
                                    <option key={g.id} value={g.id} disabled={g.id === selectedFromGodownId}>{g.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div className="space-y-2 relative">
                            <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Quantity *</label>
                            <input
                                type="number"
                                step="any"
                                {...register("quantity", { required: true, valueAsNumber: true })}
                                placeholder="0"
                                className="w-full px-4 py-3 bg-[#0a0a0a] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
                            />
                            {selectedItem && <AlternateQuantity key={selectedItem.id} item={selectedItem}
                                onUse={quantity => setValue('quantity', quantity, { shouldValidate: true })} />}
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Reason (Optional)</label>
                            <input
                                {...register("reason")}
                                placeholder="e.g. Regular restock"
                                className="w-full px-4 py-3 bg-[#0a0a0a] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-slate-600"
                            />
                        </div>
                    </div>

                </form>
            </div>

            <div className="px-6 py-5 border-t border-white/5 bg-[#0a0a0a] flex justify-end gap-3 rounded-b-2xl mt-auto">
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        className="px-6 py-2.5 text-sm font-bold text-slate-300 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-colors disabled:opacity-50"
                        disabled={isSubmitting}
                    >
                        Cancel
                    </button>
                )}
                <button
                    type="submit"
                    form="transfer-form"
                    disabled={isSubmitting}
                    className="px-6 py-2.5 flex items-center justify-center gap-2 text-sm font-bold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 transition-colors shadow-sm disabled:opacity-50"
                >
                    {isSubmitting ? 'Transferring...' : 'Transfer Stock'}
                </button>
            </div>
        </div>
    );
}
