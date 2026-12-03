import {
  AlertCircle,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import {type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState} from 'react';
import {MEMBER_MAP, MEMBERS, OUTLET_MAP, OUTLETS} from '../data/catalogs';
import {ApiRequestError, compressImageFileToBase64, readPriceTagImage} from '../services/api';
import {calculateOrlandoTotals, formatArs, formatUsd} from '../services/storage';
import type {MemberId, OutletId, PurchaseRecord, WishlistItem} from '../types/shopping';

const QUICK_DISCOUNTS = [
  {label: 'Sin desc.', value: 0},
  {label: '-15%', value: 15},
  {label: '-20%', value: 20},
  {label: '-30%', value: 30},
  {label: '-40%', value: 40},
  {label: '-50%', value: 50},
];

interface InStoreCalculatorSectionProps {
  dolarBlueRate: number;
  purchases: PurchaseRecord[];
  prefillItem: WishlistItem | null;
  onClearPrefill: () => void;
  onSavePurchase: (purchase: Omit<PurchaseRecord, 'id' | 'purchasedAt'>) => void;
  onDeletePurchase: (id: string) => void;
}

export function InStoreCalculatorSection({
  dolarBlueRate,
  purchases,
  prefillItem,
  onClearPrefill,
  onSavePurchase,
  onDeletePurchase,
}: InStoreCalculatorSectionProps) {
  const [itemName, setItemName] = useState('');
  const [memberId, setMemberId] = useState<MemberId>('lore');
  const [outletId, setOutletId] = useState<OutletId>('international');
  const [storeName, setStoreName] = useState('');
  const [basePriceInput, setBasePriceInput] = useState('');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [notes, setNotes] = useState('');

  // Camera AI price-tag reading state
  const [scanning, setScanning] = useState(false);
  const [scanPreview, setScanPreview] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [scanError, setScanError] = useState<{message: string; detail?: string} | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!prefillItem) return;
    setItemName(prefillItem.name);
    setMemberId(prefillItem.memberId);
    setOutletId(prefillItem.outletId);
    setStoreName(prefillItem.suggestedStore);
    setBasePriceInput(prefillItem.estimatedPriceUsd > 0 ? String(prefillItem.estimatedPriceUsd) : '');
    setDiscountPercent(0);
    setNotes(prefillItem.notes ?? '');
    setScanNote(null);
    setScanError(null);
    setScanPreview(null);
  }, [prefillItem]);

  const parsedBasePrice = Number.parseFloat(basePriceInput.replace(',', '.')) || 0;
  const calc = calculateOrlandoTotals(parsedBasePrice, discountPercent, dolarBlueRate);

  const handleTagFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanning(true);
    setScanError(null);
    setScanNote(null);
    try {
      const {base64, mimeType, previewUrl} = await compressImageFileToBase64(file);
      setScanPreview(previewUrl);
      const result = await readPriceTagImage(base64, mimeType);

      if (result.detectedPriceUsd > 0) {
        setBasePriceInput(String(result.detectedPriceUsd));
      }
      if (result.detectedDiscountPercent > 0) {
        const nearest = QUICK_DISCOUNTS.reduce((prev, curr) =>
          Math.abs(curr.value - result.detectedDiscountPercent) <
          Math.abs(prev.value - result.detectedDiscountPercent)
            ? curr
            : prev
        );
        setDiscountPercent(nearest.value);
      }
      if (!itemName.trim() && result.productGuess) {
        setItemName(result.productGuess);
      }
      if (!storeName.trim() && result.storeGuess) {
        setStoreName(result.storeGuess);
      }
      setScanNote(result.notes || 'Etiqueta analizada con éxito.');
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setScanError({message: err.message, detail: err.detail});
      } else {
        setScanError({
          message:
            err instanceof Error
              ? err.message
              : 'No pudimos leer el precio de la foto. Ingresalo manualmente.',
        });
      }
    } finally {
      setScanning(false);
    }
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (parsedBasePrice <= 0) return;

    onSavePurchase({
      itemName: itemName.trim() || 'Compra en Orlando',
      memberId,
      outletId,
      storeName: storeName.trim() || OUTLET_MAP[outletId].shortName,
      basePriceUsd: calc.basePriceUsd,
      discountPercent,
      subtotalUsd: calc.subtotalUsd,
      taxUsd: calc.taxUsd,
      finalPriceUsd: calc.finalPriceUsd,
      dolarBlueAtPurchase: dolarBlueRate,
      finalPriceArs: calc.finalPriceArs,
      wishlistItemId: prefillItem?.id,
      notes: notes.trim() || undefined,
    });

    setItemName('');
    setStoreName('');
    setBasePriceInput('');
    setDiscountPercent(0);
    setNotes('');
    setScanPreview(null);
    setScanNote(null);
    setScanError(null);
    onClearPrefill();
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2400);
  };

  // Expense Summary by Member & Group Total
  const expenseSummary = useMemo(() => {
    const byMember: Record<MemberId, {usd: number; ars: number; count: number}> = {
      lore: {usd: 0, ars: 0, count: 0},
      tia_celia: {usd: 0, ars: 0, count: 0},
      rena: {usd: 0, ars: 0, count: 0},
      maximo: {usd: 0, ars: 0, count: 0},
    };
    let totalUsd = 0;
    let totalArsCurrentBlue = 0;

    for (const p of purchases) {
      totalUsd += p.finalPriceUsd;
      const arsNow = p.finalPriceUsd * dolarBlueRate;
      totalArsCurrentBlue += arsNow;
      byMember[p.memberId].usd += p.finalPriceUsd;
      byMember[p.memberId].ars += arsNow;
      byMember[p.memberId].count += 1;
    }

    return {
      totalUsd,
      totalArsCurrentBlue,
      byMember,
    };
  }, [purchases, dolarBlueRate]);

  return (
    <section aria-labelledby="instore-heading" className="space-y-6">
      <div>
        <h1 id="instore-heading" className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Modo compra en el local y gastos
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Sacá foto a la etiqueta o ingresá el precio en dólares, aplicá el descuento del local, sumamos el 6,5% de tax y lo ves en pesos al instante.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Live In-Store Calculator + Camera Tag Reader */}
        <form
          onSubmit={handleSave}
          className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-7 lg:col-span-7 space-y-5"
        >
          {prefillItem && (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-orange-50 px-4 py-3 text-xs text-orange-900">
              <span>
                Registrando desde tu lista: <strong>{prefillItem.name}</strong> (para{' '}
                {MEMBER_MAP[prefillItem.memberId].name})
              </span>
              <button
                type="button"
                onClick={onClearPrefill}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-orange-700 hover:bg-orange-100 cursor-pointer"
                aria-label="Desvincular ítem de la lista"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Camera AI Scanner */}
          <div className="rounded-2xl bg-slate-50 p-4 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-950">Leer etiqueta con la cámara</h2>
                <p className="text-xs text-slate-600">
                  Apuntá al precio de la etiqueta o cartel de oferta y la IA completa el valor.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleTagFileChange(e)}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleTagFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {scanning ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{scanning ? 'Leyendo...' : 'Sacar foto'}</span>
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => galleryInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  <span>Galería</span>
                </button>
              </div>
            </div>

            {scanPreview && (
              <div className="flex items-center gap-3 pt-1">
                <img
                  src={scanPreview}
                  alt="Foto de etiqueta escaneada"
                  className="h-14 w-14 rounded-xl object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0 text-xs">
                  {scanning && (
                    <p className="font-medium text-slate-700">
                      Leyendo precio y posibles descuentos de la etiqueta...
                    </p>
                  )}
                  {scanNote && <p className="font-medium text-teal-800">{scanNote}</p>}
                </div>
              </div>
            )}

            {scanError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">{scanError.message}</p>
                  {scanError.detail && (
                    <p className="font-mono text-[10px] leading-snug text-red-700/80 break-words">
                      Detalle: {scanError.detail}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Base Price Input */}
          <div>
            <label htmlFor="tag-price-usd" className="block text-xs font-semibold text-slate-700">
              Precio de etiqueta en USD (sin impuestos)
            </label>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-base font-semibold text-slate-400">
                USD
              </span>
              <input
                id="tag-price-usd"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={basePriceInput}
                onChange={(e) => setBasePriceInput(e.target.value)}
                placeholder="0.00"
                className="min-h-[56px] w-full rounded-2xl border border-slate-300 bg-white pl-16 pr-4 font-mono text-2xl font-bold tabular-nums text-slate-950 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </div>
          </div>

          {/* Quick Discount Buttons */}
          <div>
            <p className="text-xs font-semibold text-slate-700">Descuento rápido del local</p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {QUICK_DISCOUNTS.map((disc) => {
                const active = discountPercent === disc.value;
                return (
                  <button
                    key={disc.value}
                    type="button"
                    onClick={() => setDiscountPercent(disc.value)}
                    className={`min-h-[44px] rounded-xl px-2 py-2 font-mono text-xs font-semibold tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-orange-600 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    {disc.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Price Breakdown */}
          <div className="rounded-2xl bg-slate-950 p-5 text-white">
            <div className="space-y-2 border-b border-slate-800 pb-3 font-mono text-xs tabular-nums sm:text-sm">
              <div className="flex justify-between text-slate-300">
                <span>Precio etiqueta</span>
                <span>{formatUsd(calc.basePriceUsd)}</span>
              </div>
              {discountPercent > 0 && (
                <div className="flex justify-between text-teal-300">
                  <span>Descuento (-{discountPercent}%)</span>
                  <span>- {formatUsd(calc.discountAmountUsd)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-300">
                <span>Subtotal sin tax</span>
                <span>{formatUsd(calc.subtotalUsd)}</span>
              </div>
              <div className="flex justify-between text-orange-300">
                <span>+ 6,5% Sales Tax (Orlando)</span>
                <span>+ {formatUsd(calc.taxUsd)}</span>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-baseline justify-between gap-2 font-mono tabular-nums">
              <span className="font-sans text-sm font-semibold text-slate-200">Total final USD</span>
              <span className="text-2xl font-bold text-white sm:text-3xl">
                {formatUsd(calc.finalPriceUsd)}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2 font-mono text-sm tabular-nums">
              <span className="font-sans text-xs text-slate-400">
                Equivalente en pesos (Blue ${dolarBlueRate})
              </span>
              <span className="text-lg font-bold text-teal-300">
                {formatArs(calc.finalPriceArs)}
              </span>
            </div>
          </div>

          {/* Purchase Metadata Fields */}
          <div className="space-y-4">
            <div>
              <p className="text-xs font-semibold text-slate-700">¿Para quién es esta compra?</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {MEMBERS.map((member) => {
                  const active = memberId === member.id;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => setMemberId(member.id)}
                      className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {member.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Qué compraste</span>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Ej: Botines Nike, Buzo Gap..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Shopping / Outlet</span>
                <select
                  value={outletId}
                  onChange={(e) => setOutletId(e.target.value as OutletId)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                >
                  {OUTLETS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.shortName}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Local (opcional)</span>
                <input
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="Ej: Nike Clearance, Best Buy..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Nota (opcional)</span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej: Talle 9.5, pago tarjeta..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={parsedBasePrice <= 0}
            className={`inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer ${
              savedToast ? 'bg-teal-600' : 'bg-orange-600 hover:bg-orange-700'
            }`}
          >
            {savedToast ? (
              <>
                <Check className="h-5 w-5" aria-hidden="true" />
                <span>Compra registrada en los gastos del grupo</span>
              </>
            ) : (
              <>
                <Receipt className="h-5 w-5" aria-hidden="true" />
                <span>Guardar compra ({formatUsd(calc.finalPriceUsd)})</span>
              </>
            )}
          </button>
        </form>

        {/* Right: Group Expense Control */}
        <div className="space-y-5 lg:col-span-5">
          {/* Group Totals Card */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
            <p className="text-xs font-semibold text-slate-500">
              Total general del grupo · Con 6,5% tax incluido
            </p>
            <div className="mt-2 font-mono tabular-nums">
              <p className="text-3xl font-bold tracking-tight text-slate-950">
                {formatUsd(expenseSummary.totalUsd)}
              </p>
              <p className="mt-1 text-base font-semibold text-teal-700">
                {formatArs(expenseSummary.totalArsCurrentBlue)}{' '}
                <span className="font-sans text-xs font-normal text-slate-500">
                  (Blue ${dolarBlueRate})
                </span>
              </p>
            </div>

            <div className="mt-5 space-y-3.5 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-500">Gasto por integrante</p>
              {MEMBERS.map((member) => {
                const stats = expenseSummary.byMember[member.id];
                const pct =
                  expenseSummary.totalUsd > 0
                    ? Math.round((stats.usd / expenseSummary.totalUsd) * 100)
                    : 0;
                return (
                  <div key={member.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-semibold text-slate-900">
                        {member.name}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          · {stats.count} {stats.count === 1 ? 'ítem' : 'ítems'}
                        </span>
                      </span>
                      <div className="text-right font-mono tabular-nums">
                        <span className="font-bold text-slate-950">{formatUsd(stats.usd)}</span>
                        <span className="block text-[11px] text-teal-700">
                          {formatArs(stats.ars)}
                        </span>
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${member.accentBar}`}
                        style={{width: `${pct}%`}}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Registered Purchases History */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-950">
                Compras registradas ({purchases.length})
              </h2>
            </div>

            {purchases.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                Todavía no cargaste compras. Usá la calculadora de al lado o tocá “Lo compré” en tu lista.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {purchases.map((p) => {
                  const member = MEMBER_MAP[p.memberId];
                  const currentArs = p.finalPriceUsd * dolarBlueRate;
                  return (
                    <li key={p.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">
                          <span className={`font-semibold ${member.accentText}`}>{member.name}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{p.storeName}</span>
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-950 truncate">
                          {p.itemName}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                          Base {formatUsd(p.basePriceUsd)}
                          {p.discountPercent > 0 ? ` (-${p.discountPercent}%)` : ''} + 6,5% tax
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <p className="text-sm font-bold text-slate-950">
                            {formatUsd(p.finalPriceUsd)}
                          </p>
                          <p className="text-[11px] text-teal-700">{formatArs(currentArs)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeletePurchase(p.id)}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          aria-label={`Borrar compra ${p.itemName}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
