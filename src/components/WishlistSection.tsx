import {CheckCircle2, Plus, ShoppingCart, Trash2, X} from 'lucide-react';
import {type FormEvent, useMemo, useState} from 'react';
import {MEMBER_MAP, MEMBERS, OUTLET_MAP, OUTLETS} from '../data/catalogs';
import {calculateOrlandoTotals, formatArs, formatUsd} from '../services/storage';
import type {MemberId, OutletId, ProductCategory, WishlistItem} from '../types/shopping';

interface WishlistSectionProps {
  items: WishlistItem[];
  dolarBlueRate: number;
  onAddManualItem: (item: {
    name: string;
    memberId: MemberId;
    outletId: OutletId;
    suggestedStore: string;
    category: ProductCategory;
    estimatedPriceUsd: number;
    notes?: string;
  }) => void;
  onDeleteItem: (id: string) => void;
  onStartPurchaseFromItem: (item: WishlistItem) => void;
}

export function WishlistSection({
  items,
  dolarBlueRate,
  onAddManualItem,
  onDeleteItem,
  onStartPurchaseFromItem,
}: WishlistSectionProps) {
  const [memberFilter, setMemberFilter] = useState<'all' | MemberId>('all');
  const [outletFilter, setOutletFilter] = useState<'all' | OutletId>('all');
  const [showPurchased, setShowPurchased] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);

  // Manual form state
  const [manualName, setManualName] = useState('');
  const [manualMember, setManualMember] = useState<MemberId>('lore');
  const [manualOutlet, setManualOutlet] = useState<OutletId>('international');
  const [manualStore, setManualStore] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualNotes, setManualNotes] = useState('');

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (!showPurchased && item.purchased) return false;
      if (memberFilter !== 'all' && item.memberId !== memberFilter) return false;
      if (outletFilter !== 'all' && item.outletId !== outletFilter) return false;
      return true;
    });
  }, [items, memberFilter, outletFilter, showPurchased]);

  const pendingCountsByOutlet = useMemo(() => {
    const counts: Record<string, number> = {all: 0};
    for (const outlet of OUTLETS) counts[outlet.id] = 0;
    for (const item of items) {
      if (item.purchased) continue;
      if (memberFilter !== 'all' && item.memberId !== memberFilter) continue;
      counts.all += 1;
      counts[item.outletId] = (counts[item.outletId] ?? 0) + 1;
    }
    return counts;
  }, [items, memberFilter]);

  const estimatedSummary = useMemo(() => {
    const pendingInView = filteredItems.filter((i) => !i.purchased);
    const totalBase = pendingInView.reduce((sum, i) => sum + (i.estimatedPriceUsd || 0), 0);
    return {
      count: pendingInView.length,
      ...calculateOrlandoTotals(totalBase, 0, dolarBlueRate),
    };
  }, [filteredItems, dolarBlueRate]);

  const purchasedTotalCount = useMemo(() => items.filter((i) => i.purchased).length, [items]);

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = manualName.trim();
    if (!trimmedName) return;
    const parsedPrice = Number.parseFloat(manualPrice.replace(',', '.')) || 0;
    onAddManualItem({
      name: trimmedName,
      memberId: manualMember,
      outletId: manualOutlet,
      suggestedStore: manualStore.trim() || OUTLET_MAP[manualOutlet].shortName,
      category: manualOutlet === 'bestbuy_apple' ? 'apple' : 'ropa_calzado',
      estimatedPriceUsd: parsedPrice,
      notes: manualNotes.trim() || undefined,
    });
    setManualName('');
    setManualStore('');
    setManualPrice('');
    setManualNotes('');
    setShowManualForm(false);
  };

  return (
    <section aria-labelledby="wishlist-heading" className="space-y-5">
      {/* Header + Manual Add Trigger */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 id="wishlist-heading" className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Lo que busco en Orlando
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Filtrá por integrante y por shopping apenas entrás al outlet para no olvidarte nada.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowManualForm((prev) => !prev)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {showManualForm ? (
            <>
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Cerrar formulario</span>
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Agregar ítem manual</span>
            </>
          )}
        </button>
      </div>

      {/* Expandable Manual Add Form */}
      {showManualForm && (
        <form
          onSubmit={handleManualSubmit}
          className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
        >
          <h2 className="text-base font-bold text-slate-950">Sumar producto a la lista</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Producto</span>
              <input
                type="text"
                required
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Ej: Campera Columbia liviana"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Para quién</span>
              <select
                value={manualMember}
                onChange={(e) => setManualMember(e.target.value as MemberId)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              >
                {MEMBERS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Lugar de compra</span>
              <select
                value={manualOutlet}
                onChange={(e) => setManualOutlet(e.target.value as OutletId)}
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
              <span className="text-xs font-semibold text-slate-700">Tienda sugerida (opcional)</span>
              <input
                type="text"
                value={manualStore}
                onChange={(e) => setManualStore(e.target.value)}
                placeholder="Ej: Nike Clearance, Gap Factory..."
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Precio estimado USD (sin tax)</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="Ej: 45"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm tabular-nums text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Nota / Talle (opcional)</span>
              <input
                type="text"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Ej: Talle M, color negro"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-orange-600 px-5 py-2 text-xs font-semibold text-white hover:bg-orange-700 cursor-pointer"
            >
              Guardar en la lista
            </button>
          </div>
        </form>
      )}

      {/* Dual Filter Controls: Person + Outlet/Shopping */}
      <div className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-4 sm:p-5">
        <div>
          <p className="text-xs font-semibold text-slate-500">1. Filtrar por persona</p>
          <div className="mt-2 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setMemberFilter('all')}
              className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                memberFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Todos
            </button>
            {MEMBERS.map((member) => {
              const active = memberFilter === member.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setMemberFilter(member.id)}
                  className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

        <div className="border-t border-slate-100 pt-3.5">
          <p className="text-xs font-semibold text-slate-500">
            2. Filtrar por lugar de compra (¿en qué shopping estás?)
          </p>
          <div className="mt-2 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setOutletFilter('all')}
              className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                outletFilter === 'all'
                  ? 'bg-orange-600 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Todos ({pendingCountsByOutlet.all ?? 0})
            </button>
            {OUTLETS.map((outlet) => {
              const active = outletFilter === outlet.id;
              const count = pendingCountsByOutlet[outlet.id] ?? 0;
              return (
                <button
                  key={outlet.id}
                  type="button"
                  onClick={() => setOutletFilter(outlet.id)}
                  className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-orange-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {outlet.shortName} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter Summary Strip */}
        <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-3.5 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span>
              <strong className="font-semibold text-slate-900">{estimatedSummary.count}</strong>{' '}
              {estimatedSummary.count === 1 ? 'pendiente' : 'pendientes'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Estimado con 6,5% tax:{' '}
              <strong className="font-semibold text-slate-950">
                {formatUsd(estimatedSummary.finalPriceUsd)}
              </strong>{' '}
              ({formatArs(estimatedSummary.finalPriceArs)})
            </span>
          </div>

          {purchasedTotalCount > 0 && (
            <button
              type="button"
              onClick={() => setShowPurchased((prev) => !prev)}
              className="self-start text-xs font-semibold text-orange-700 underline-offset-4 hover:underline sm:self-auto cursor-pointer"
            >
              {showPurchased
                ? 'Ocultar comprados'
                : `Ver ya comprados (${purchasedTotalCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-base font-semibold text-slate-900">
            No hay productos pendientes con este filtro
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Probá cambiar el shopping o buscá algo nuevo en la pestaña Explorar para sumarlo al toque.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredItems.map((item) => {
            const member = MEMBER_MAP[item.memberId];
            const outlet = OUTLET_MAP[item.outletId];
            const totals = calculateOrlandoTotals(item.estimatedPriceUsd, 0, dolarBlueRate);

            return (
              <article
                key={item.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                  item.purchased
                    ? 'border-teal-200 bg-teal-50/40'
                    : 'border-slate-200/90 bg-white'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">
                        <span className={`font-semibold ${member.accentText}`}>{member.name}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{outlet.shortName}</span>
                        {item.purchased && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="font-semibold text-teal-700">Comprado</span>
                          </>
                        )}
                      </p>
                      <h3
                        className={`mt-1 text-base font-bold leading-snug ${
                          item.purchased ? 'text-slate-600 line-through' : 'text-slate-950'
                        }`}
                      >
                        {item.name}
                      </h3>
                      <p className="mt-0.5 text-xs font-medium text-orange-700">
                        {item.suggestedStore}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      aria-label={`Eliminar ${item.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {item.notes && (
                    <p className="mt-2 text-xs text-slate-700">{item.notes}</p>
                  )}
                  {item.tip && (
                    <p className="mt-1.5 text-xs text-slate-500">{item.tip}</p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-slate-100 pt-3.5">
                  <div className="font-mono tabular-nums">
                    {item.estimatedPriceUsd > 0 ? (
                      <>
                        <p className="font-sans text-[11px] text-slate-500">
                          Est. {formatUsd(totals.basePriceUsd)} + 6,5% tax
                        </p>
                        <p className="text-base font-bold text-slate-950">
                          {formatUsd(totals.finalPriceUsd)}
                        </p>
                        <p className="text-[11px] text-teal-700">
                          {formatArs(totals.finalPriceArs)}
                        </p>
                      </>
                    ) : (
                      <p className="font-sans text-xs text-slate-500">Sin precio estimado aún</p>
                    )}
                  </div>

                  {item.purchased ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Ya registrado en gastos</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartPurchaseFromItem(item)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                      <span>Lo compré</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
