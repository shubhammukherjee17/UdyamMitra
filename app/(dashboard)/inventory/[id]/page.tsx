'use client';

import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useStockSubmission } from '@/hooks/useStockSubmission';
import { locationUnits, stockScale, type ItemDetails } from '@/lib/inventory/stock';
import { useNotificationStore } from '@/store/useNotificationStore';
import { Item } from '@/types';
import { ItemCatalogFields } from '@/components/inventory/ItemCatalogFields';
import { ArrowLeft, Save, Percent, TrendingUp } from 'lucide-react';

const PRESET_MARGINS = [10, 15, 20, 25, 30, 40, 50];

export default function EditInventoryItemPage() {
  const router = useRouter();
  const params = useParams();
  const { items, godowns, isLoading } = useMasterDataStore();
  const { submitStock, saving } = useStockSubmission();
  const { addNotification } = useNotificationStore();
  const [saveError, setSaveError] = useState('');
  const [revision, setRevision] = useState(0);
  const [initLoading, setInitLoading] = useState(true);
  const [isCustomPriceMode, setIsCustomPriceMode] = useState(false);
  const [stockValues, setStockValues] = useState<{ [godownId: string]: number }>({});
  const [originalStockValues, setOriginalStockValues] = useState<{ [godownId: string]: number }>({});

  const itemId = params.id as string;

  const { register, handleSubmit, watch, setValue, reset, formState: { isSubmitting } } = useForm<Omit<Item, 'id' | 'currentStock'>>({
    defaultValues: {
      type: 'product',
      name: '',
      description: '',
      unit: 'PCS',
      purchasePrice: 0,
      salePrice: 0,
      salePercent: 20,
      taxRate: 18,
      openingStock: 0,
      lowStockAlertLimit: 5
    }
  });

  const itemType = watch('type');
  const watchPurchasePrice = watch('purchasePrice') || 0;
  const watchSalePrice = watch('salePrice') || 0;
  const watchSalePercent = watch('salePercent') ?? 20;

  const updateFromPercent = (percent: number, basePurchase?: number) => {
    const p = basePurchase !== undefined ? basePurchase : (watch('purchasePrice') || 0);
    setValue('salePercent', percent, { shouldValidate: true });
    if (p > 0) {
      const calculatedSale = Math.round(p * (1 + percent / 100) * 100) / 100;
      setValue('salePrice', calculatedSale, { shouldValidate: true });
    }
  };

  const handlePurchasePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value) || 0;
    setValue('purchasePrice', val, { shouldValidate: true });
    const percent = watch('salePercent') ?? 20;
    if (val > 0) {
      const calculatedSale = Math.round(val * (1 + percent / 100) * 100) / 100;
      setValue('salePrice', calculatedSale, { shouldValidate: true });
    } else {
      setValue('salePrice', 0, { shouldValidate: true });
    }
  };

  const handleSalePercentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const percent = parseFloat(e.target.value) || 0;
    setValue('salePercent', percent, { shouldValidate: true });
    const p = watch('purchasePrice') || 0;
    if (p > 0) {
      const calculatedSale = Math.round(p * (1 + percent / 100) * 100) / 100;
      setValue('salePrice', calculatedSale, { shouldValidate: true });
    }
  };

  const handleSalePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const sale = parseFloat(e.target.value) || 0;
    setValue('salePrice', sale, { shouldValidate: true });
    const p = watch('purchasePrice') || 0;
    if (p > 0 && sale >= 0) {
      const computedPercent = Math.round(((sale - p) / p) * 1000) / 10;
      setValue('salePercent', computedPercent, { shouldValidate: true });
    }
  };

  const unitProfit = Math.max(0, watchSalePrice - watchPurchasePrice);

  useEffect(() => {
    if (!isLoading) {
      const item = items.find(i => i.id === itemId);
      if (item) {
        let initialSalePercent = item.salePercent;
        if (initialSalePercent === undefined && item.purchasePrice > 0 && item.salePrice >= 0) {
          initialSalePercent = Math.round(((item.salePrice - item.purchasePrice) / item.purchasePrice) * 1000) / 10;
        }
        reset({
          ...item,
          salePercent: initialSalePercent ?? 20
        });
        
        let locations;
        try {
          locations = locationUnits(item);
        } catch {
          addNotification('This item has invalid stock quantities. Review the source records.', 'error');
          router.push('/inventory');
          return;
        }
        setRevision(item.stockRevision ?? 0);
        const initialStock = Object.fromEntries(
          ['', ...godowns.map(({ id }) => id)].map(id => [id, (locations.get(id) ?? 0) / stockScale]),
        );
        setStockValues(initialStock);
        setOriginalStockValues(initialStock);
        setInitLoading(false);
      } else {
        addNotification("Item not found", "error");
        router.push('/inventory');
      }
    }
  }, [isLoading, items, itemId, reset, router, addNotification, godowns]);

  const onSubmit = async (data: Omit<Item, 'id' | 'currentStock'>) => {
    const details: ItemDetails = {
      type: data.type, name: data.name, description: data.description, unit: data.unit,
      purchasePrice: data.purchasePrice, salePrice: data.salePrice, salePercent: data.salePercent ?? 20,
      taxRate: data.taxRate, lowStockAlertLimit: data.lowStockAlertLimit,
      barcode: data.barcode ?? '', variant: data.variant ?? '',
      batchNumber: data.type === 'product' ? data.batchNumber ?? '' : '',
      batchExpiry: data.type === 'product' ? data.batchExpiry ?? '' : '',
      alternateUnit: data.type === 'product' ? data.alternateUnit ?? '' : '',
      unitsPerAlternate: data.type === 'product' ? data.unitsPerAlternate ?? 0 : 0,
    };
    const counts = data.type === 'product'
      ? Object.entries(stockValues)
          .filter(([id, quantity]) => quantity !== originalStockValues[id])
          .map(([godownId, quantity]) => ({ godownId, quantity }))
      : [];
    try {
      setSaveError('');
      if (!await submitStock({ kind: 'edit', itemId, details, counts, expectedRevision: revision })) return;
      addNotification('Item updated successfully', 'success');
      router.push('/inventory');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to update item.');
    }
  };

  if (initLoading) {
    return <div className="p-8 text-center text-slate-500 font-medium">Loading item...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24">
      <div className="flex items-center gap-4">
        <button
          onClick={() => router.back()}
          className="p-2 border border-white/5 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Edit Item</h1>
        </div>
      </div>

      <form id="item-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <ItemCatalogFields register={register} product={itemType === 'product'} />
        <div className="bg-[#111315] p-6 sm:p-8 rounded-2xl shadow-sm border border-zinc-800/80 relative">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10">
            <div className="space-y-2">
              <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Item Type *</label>
              <div className="flex bg-[#0a0c0e] border border-zinc-800 p-1 rounded-xl">
                <label className={`flex-1 text-center py-2 text-sm font-semibold rounded-lg cursor-pointer transition-all ${itemType === 'product' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm' : 'text-slate-400 hover:text-white'}`}>
                  <input type="radio" value="product" {...register("type")} className="sr-only" />
                  Product
                </label>
                <label className={`flex-1 text-center py-2 text-sm font-semibold rounded-lg cursor-pointer transition-all ${itemType === 'service' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm' : 'text-slate-400 hover:text-white'}`}>
                  <input type="radio" value="service" {...register("type")} className="sr-only" />
                  Service
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Item Name *</label>
              <input
                {...register("name", { required: true })}
                placeholder="e.g. Dell Monitor 24 inch"
                className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-slate-600 shadow-sm"
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Description</label>
              <textarea
                {...register("description")}
                rows={2}
                className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-slate-600 resize-none shadow-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Unit</label>
              <select
                {...register("unit")}
                className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium shadow-sm"
              >
                <option value="PCS">Pieces (PCS)</option>
                <option value="KG">Kilograms (KG)</option>
                <option value="LTR">Liters (LTR)</option>
                <option value="BOX">Boxes (BOX)</option>
                <option value="MTR">Meters (MTR)</option>
                <option value="HRS">Hours (HRS)</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Tax Rate (GST %)</label>
              <select
                {...register("taxRate", { valueAsNumber: true })}
                className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium shadow-sm"
              >
                <option value={0}>Exempt (0%)</option>
                <option value={5}>5%</option>
                <option value={12}>12%</option>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
              </select>
            </div>

            {/* Pricing & Profit Margin Card */}
            <div className="md:col-span-2 bg-[#0a0a0a] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/5">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white tracking-wide">Pricing & Profit Margin</h3>
                    <p className="text-xs text-slate-400">Enter purchase price; sale price is auto-calculated using your sale percent.</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-400">Manual Price Override:</span>
                  <button
                    type="button"
                    onClick={() => setIsCustomPriceMode(!isCustomPriceMode)}
                    className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition-all ${
                      isCustomPriceMode 
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                        : 'bg-white/5 text-slate-400 hover:text-white border border-white/10'
                    }`}
                  >
                    {isCustomPriceMode ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* 1. Purchase Price */}
                <div className="space-y-2">
                  <label className="text-xs font-bold tracking-wider text-slate-400 uppercase flex items-center justify-between">
                    <span>Purchase Price (Cost) *</span>
                    <span className="text-[10px] text-slate-500 font-normal">What you pay</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 font-bold">₹</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      {...register("purchasePrice", { required: true, valueAsNumber: true })}
                      onChange={handlePurchasePriceChange}
                      placeholder="0.00"
                      className="w-full pl-10 pr-4 py-3 bg-[#111] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-slate-600 shadow-inner"
                    />
                  </div>
                </div>

                {/* 2. Sale Percent */}
                <div className="space-y-2">
                  <label className="text-xs font-bold tracking-wider text-slate-400 uppercase flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-emerald-400">
                      <Percent className="h-3.5 w-3.5" /> Sale Percent (Margin %) *
                    </span>
                    <span className="text-[10px] text-slate-500 font-normal">Markup on cost</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      {...register("salePercent", { valueAsNumber: true })}
                      onChange={handleSalePercentChange}
                      placeholder="20"
                      className="w-full pl-4 pr-10 py-3 bg-[#111] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-slate-600 shadow-inner"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-emerald-400 font-bold">%</span>
                  </div>

                  {/* Preset Margin Buttons */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="text-[10px] text-slate-500 self-center mr-1">Presets:</span>
                    {PRESET_MARGINS.map((margin) => {
                      const isSelected = Math.abs(watchSalePercent - margin) < 0.01;
                      return (
                        <button
                          key={margin}
                          type="button"
                          onClick={() => updateFromPercent(margin)}
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-all ${
                            isSelected
                              ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10 border border-white/5'
                          }`}
                        >
                          +{margin}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Calculated Sale Price Summary Banner & Input */}
              <div className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Calculated Sale Price</span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      +{watchSalePercent}% margin
                    </span>
                  </div>
                  <div className="flex items-baseline gap-3">
                    <span className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                      ₹{watchSalePrice.toFixed(2)}
                    </span>
                    {watchPurchasePrice > 0 && (
                      <span className="text-xs text-slate-400">
                        Profit: <span className="text-emerald-400 font-medium">+₹{unitProfit.toFixed(2)}</span> / {watch('unit') || 'unit'}
                      </span>
                    )}
                  </div>
                </div>

                {isCustomPriceMode ? (
                  <div className="w-full sm:w-56 space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Direct Sale Price (₹)</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-semibold text-sm">₹</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        {...register("salePrice", { required: true, valueAsNumber: true })}
                        onChange={handleSalePriceChange}
                        className="w-full pl-8 pr-3 py-2 bg-[#111315] border border-emerald-500/30 rounded-lg text-white font-semibold text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>
                ) : (
                  <input
                    type="hidden"
                    {...register("salePrice", { required: true, valueAsNumber: true })}
                  />
                )}
              </div>
            </div>

            {itemType === 'product' && (
              <>
                <div className="space-y-2">
                  <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Opening Stock</label>
                  <input
                    type="number"
                    {...register("openingStock", { valueAsNumber: true })}
                    placeholder="0"
                    disabled={true}
                    className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-slate-600 shadow-sm opacity-50 cursor-not-allowed"
                    title="Opening stock cannot be modified after creation."
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Low Stock Alert Limit</label>
                  <input
                    type="number"
                    {...register("lowStockAlertLimit", { valueAsNumber: true })}
                    placeholder="5"
                    className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-slate-600 shadow-sm"
                  />
                </div>

                {/* Editable Current Stock Section */}
                <div className="md:col-span-2 border-t border-zinc-800 pt-6 mt-4 space-y-4">
                  <h3 className="text-sm font-semibold tracking-wider text-zinc-300 uppercase">Current Stock Quantities</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {godowns.length > 0 ? (
                      <>
                        {godowns.map(g => (
                          <div key={g.id} className="space-y-2">
                            <label className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">{g.name} Stock</label>
                            <input
                              type="number"
                              min="0" step="any"
                              required value={Number.isNaN(stockValues[g.id]) ? '' : stockValues[g.id] ?? 0}
                              onChange={e => setStockValues(prev => ({ ...prev, [g.id]: e.target.valueAsNumber }))}
                              className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium shadow-sm"
                            />
                          </div>
                        ))}
                        <div className="space-y-2">
                          <label className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">Global Pool Stock</label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            required value={Number.isNaN(stockValues['']) ? '' : stockValues[''] ?? 0}
                            onChange={e => setStockValues(prev => ({ ...prev, '': e.target.valueAsNumber }))}
                            className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium shadow-sm"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2 col-span-2">
                        <label className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">Current Stock Level</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required value={Number.isNaN(stockValues['']) ? '' : stockValues[''] ?? 0}
                          onChange={e => setStockValues(prev => ({ ...prev, '': e.target.valueAsNumber }))}
                          className="w-full px-4 py-3 bg-[#0a0c0e] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium shadow-sm"
                        />
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-zinc-500 font-medium">Modifying these quantities will automatically log appropriate stock adjustments in the audit ledger.</p>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Action Bar */}
        <div className="fixed bottom-0 left-0 right-0 lg:left-64 bg-[#0a0c0e]/90 backdrop-blur-md border-t border-zinc-800 p-4 flex flex-col gap-2 justify-end shadow-lg z-40">
          {saveError && <p role="alert" className="mx-auto text-sm text-amber-200">{saveError}</p>}
          <div className="flex gap-4 max-w-4xl mx-auto w-full justify-end px-4">
            <button
              type="button"
              onClick={() => router.back()}
              className="px-6 py-2.5 text-sm font-semibold text-slate-300 bg-white/5 border border-zinc-800 rounded-xl hover:bg-white/10 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || saving}
              className="px-6 py-2.5 flex items-center gap-2 text-sm font-semibold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all shadow-sm active:scale-[0.98]"
            >
              <Save className="h-4 w-4" />
              {isSubmitting ? 'Saving...' : 'Update Item'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
