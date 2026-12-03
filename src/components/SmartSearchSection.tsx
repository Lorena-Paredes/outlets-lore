import {AlertCircle, ArrowRight, Check, Loader2, MapPin, Plus, Search, Store} from 'lucide-react';
import {type FormEvent, useState} from 'react';
import {MEMBERS, OUTLET_MAP} from '../data/catalogs';
import {ApiRequestError, searchOrlandoBestPrice} from '../services/api';
import {calculateOrlandoTotals, formatArs, formatUsd} from '../services/storage';
import type {MemberId, OrlandoSearchResult, OutletId, ProductCategory} from '../types/shopping';

interface SmartSearchSectionProps {
  dolarBlueRate: number;
  onAddToWishlist: (item: {
    name: string;
    memberId: MemberId;
    outletId: OutletId;
    suggestedStore: string;
    category: ProductCategory;
    estimatedPriceUsd: number;
    notes?: string;
    tip?: string;
  }) => void;
}

const EXAMPLE_QUERIES = [
  'Botines Nike Mercurial',
  'iPhone 16 Pro liberado',
  'MacBook Air M4',
  'Notebook Lenovo 16GB',
  'Buzo Gap Hoodie',
  'Zapatillas Nike Air Max',
];

export function SmartSearchSection({dolarBlueRate, onAddToWishlist}: SmartSearchSectionProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{message: string; detail?: string} | null>(null);
  const [result, setResult] = useState<OrlandoSearchResult | null>(null);
  const [selectedModelIndex, setSelectedModelIndex] = useState<number>(0);
  const [selectedMember, setSelectedMember] = useState<MemberId>('lore');
  const [addedFeedback, setAddedFeedback] = useState(false);

  const runSearch = async (searchTerm: string) => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setError({message: 'Escribí qué producto querés buscar en Orlando.'});
      return;
    }
    setLoading(true);
    setError(null);
    setAddedFeedback(false);
    try {
      const data = await searchOrlandoBestPrice(trimmed);
      setResult(data);
      setSelectedModelIndex(0);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError({message: err.message, detail: err.detail});
      } else {
        setError({
          message:
            err instanceof Error
              ? err.message
              : 'No pudimos consultar la sugerencia de precio. Probá otra vez.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  const models = result?.recommendedModels ?? [];
  const activeModel = models.length > 0 ? models[selectedModelIndex] ?? models[0] : null;

  const handleQuickAdd = () => {
    if (!result) return;
    const validOutlet: OutletId = OUTLET_MAP[result.bestOutletId]
      ? result.bestOutletId
      : 'international';
    onAddToWishlist({
      name: activeModel ? activeModel.modelName : result.productName,
      memberId: selectedMember,
      outletId: validOutlet,
      suggestedStore: activeModel?.recommendedStore || result.bestStoreName,
      category: result.category || 'ropa_calzado',
      estimatedPriceUsd: activeModel ? activeModel.estimatedPriceUsd : result.estimatedPriceUsd,
      notes: activeModel ? activeModel.specsSummary : undefined,
      tip: result.openBoxOrDealTip,
    });
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 2600);
  };

  const activeBasePriceUsd = activeModel
    ? activeModel.estimatedPriceUsd
    : result?.estimatedPriceUsd ?? 0;
  const bestTotals = result
    ? calculateOrlandoTotals(activeBasePriceUsd, 0, dolarBlueRate)
    : null;

  return (
    <section aria-labelledby="smart-search-heading" className="space-y-5">
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-7">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold text-orange-700">
            Comparador Multi-Outlet · International · Vineland · Lake Buena Vista · Ross · Best Buy &amp; Apple
          </p>
          <h1
            id="smart-search-heading"
            className="mt-2 text-2xl font-bold tracking-tight text-slate-950 text-balance sm:text-3xl"
          >
            Encontrá dónde conviene comprar cada cosa en Orlando
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
            Evaluamos todos los outlets, tiendas off-price y casas de tecnología para mostrarte el mejor precio estimado con el 6,5% de tax ya calculado.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="¿Qué querés buscar? (Ej: Botines Nike, iPhone, Notebook HP/Lenovo, MacBook, Buzo Gap...)"
              className="min-h-[52px] w-full rounded-2xl border border-slate-300 bg-slate-50/70 pl-12 pr-4 text-sm text-slate-900 placeholder:text-slate-500 transition-colors focus:border-orange-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 sm:text-base"
              aria-label="Producto a buscar en Orlando"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-orange-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-orange-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Analizando outlets...</span>
              </>
            ) : (
              <>
                <span>Buscar mejor precio en Orlando</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
            Ideas rápidas:
          </span>
          {EXAMPLE_QUERIES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setQuery(example);
                void runSearch(example);
              }}
              className="min-h-[36px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {example}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/80 p-4 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <p className="font-medium">{error.message}</p>
              {error.detail && (
                <p className="font-mono text-[11px] leading-snug text-red-700/80 break-words">
                  Detalle: {error.detail}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div
          aria-live="polite"
          className="rounded-3xl border border-slate-200/80 bg-white p-6"
        >
          <div className="flex items-center gap-3 text-sm font-medium text-slate-700">
            <Loader2 className="h-5 w-5 animate-spin text-orange-600" aria-hidden="true" />
            <span>Comparando International, Vineland, Lake Buena Vista, Ross y Best Buy / Apple...</span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        </div>
      )}

      {result && bestTotals && !loading && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7">
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start">
            {/* Recommendation Details */}
            <div className="space-y-4 lg:col-span-7">
              <div>
                <p className="text-xs font-semibold text-teal-700">
                  Sugerencia de Mejor Precio · {OUTLET_MAP[result.bestOutletId]?.shortName ?? 'Orlando'}
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-950 sm:text-2xl">
                  {result.productName}
                </h2>
              </div>

              <div className="flex items-start gap-3 rounded-2xl bg-slate-50 p-4">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Conviene buscar primero en: {result.bestStoreName}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{result.whyBest}</p>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-slate-700">
                <strong className="font-semibold text-slate-900">Dato clave del grupo: </strong>
                {result.openBoxOrDealTip}
              </p>

              {/* 3-4 Concrete Selectable Models */}
              {models.length > 0 && (
                <div className="border-t border-slate-100 pt-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">
                      Modelos concretos recomendados (tocá uno para elegirlo)
                    </p>
                    <span className="text-xs text-slate-500">
                      {models.length} opciones
                    </span>
                  </div>

                  <div className="mt-3 space-y-2.5" role="radiogroup" aria-label="Elegir modelo concreto">
                    {models.map((model, index) => {
                      const isSelected = index === selectedModelIndex;
                      const modelTotals = calculateOrlandoTotals(
                        model.estimatedPriceUsd,
                        0,
                        dolarBlueRate
                      );
                      return (
                        <button
                          key={`${model.modelName}-${index}`}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => {
                            setSelectedModelIndex(index);
                            setAddedFeedback(false);
                          }}
                          className={`w-full rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-orange-500 bg-orange-50/50 ring-1 ring-orange-500'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                    isSelected
                                      ? 'border-orange-600 bg-orange-600 text-white'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                  aria-hidden="true"
                                >
                                  {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
                                </span>
                                <h3 className="text-sm font-bold text-slate-950 leading-snug">
                                  {model.modelName}
                                </h3>
                              </div>
                              <p className="mt-1.5 pl-7 text-xs leading-relaxed text-slate-600">
                                {model.specsSummary}
                              </p>
                              {model.recommendedStore && (
                                <p className="mt-1 pl-7 text-[11px] font-medium text-orange-700">
                                  Dónde buscarlo: {model.recommendedStore}
                                </p>
                              )}
                            </div>

                            <div className="text-right font-mono tabular-nums shrink-0">
                              <p className="text-[11px] text-slate-500">
                                Sin tax: {formatUsd(modelTotals.basePriceUsd)}
                              </p>
                              <p className="mt-0.5 text-sm font-bold text-slate-950">
                                {formatUsd(modelTotals.finalPriceUsd)}
                              </p>
                              <p className="text-[10px] font-medium text-teal-700">
                                con 6,5% tax · {formatArs(modelTotals.finalPriceArs)}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Alternatives Comparison */}
              {result.alternatives && result.alternatives.length > 0 && (
                <div className="border-t border-slate-100 pt-4">
                  <p className="text-xs font-semibold text-slate-500">
                    Otras opciones en Orlando para comparar
                  </p>
                  <ul className="mt-3 divide-y divide-slate-100">
                    {result.alternatives.map((alt, index) => {
                      const altTotals = calculateOrlandoTotals(alt.estimatedPriceUsd, 0, dolarBlueRate);
                      return (
                        <li
                          key={`${alt.storeName}-${index}`}
                          className="flex flex-col justify-between gap-1 py-2.5 sm:flex-row sm:items-center sm:gap-4"
                        >
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                              <Store className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                              <span className="truncate">{alt.storeName}</span>
                            </p>
                            <p className="text-xs text-slate-600">{alt.note}</p>
                          </div>
                          <div className="text-left font-mono text-xs tabular-nums sm:text-right shrink-0">
                            <span className="text-slate-500">{formatUsd(altTotals.basePriceUsd)} + tax</span>
                            <span className="mx-1.5 text-slate-300">·</span>
                            <span className="font-semibold text-slate-900">
                              {formatUsd(altTotals.finalPriceUsd)}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>

            {/* Price Breakdown & Quick Add */}
            <div className="space-y-5 rounded-2xl bg-slate-50 p-5 lg:col-span-5 lg:sticky lg:top-6">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  {activeModel
                    ? 'Modelo elegido · Cálculo con 6,5% Sales Tax'
                    : 'Cálculo estimado en Orlando (6,5% Sales Tax)'}
                </p>
                {activeModel && (
                  <p className="mt-1.5 text-sm font-bold text-slate-950 leading-snug">
                    {activeModel.modelName}
                  </p>
                )}
                <div className="mt-3 space-y-2 border-b border-slate-200 pb-3 font-mono text-sm tabular-nums">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Precio estimado (sin tax)</span>
                    <span>{formatUsd(bestTotals.basePriceUsd)}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>+ 6,5% Tax (Orange County)</span>
                    <span>+ {formatUsd(bestTotals.taxUsd)}</span>
                  </div>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2 font-mono tabular-nums">
                  <span className="font-sans text-sm font-semibold text-slate-900">Total final USD</span>
                  <span className="text-2xl font-bold text-slate-950">
                    {formatUsd(bestTotals.finalPriceUsd)}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2 font-mono text-xs tabular-nums text-slate-600">
                  <span className="font-sans">Equivalente en pesos (Blue ${dolarBlueRate})</span>
                  <span className="font-semibold text-teal-700">{formatArs(bestTotals.finalPriceArs)}</span>
                </div>
                <p className="mt-2 font-mono text-xs tabular-nums text-slate-500">
                  Rango general del rubro sin tax: {formatUsd(result.priceRangeMinUsd)} a{' '}
                  {formatUsd(result.priceRangeMaxUsd)}
                </p>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold text-slate-700">¿Para quién agregamos este modelo?</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {MEMBERS.map((member) => {
                    const active = selectedMember === member.id;
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setSelectedMember(member.id)}
                        className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {member.name}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleQuickAdd}
                  className={`mt-3 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-colors cursor-pointer ${
                    addedFeedback
                      ? 'bg-teal-600 hover:bg-teal-700'
                      : 'bg-orange-600 hover:bg-orange-700'
                  }`}
                >
                  {addedFeedback ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Guardado en “Lo que busco”</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {activeModel ? 'Agregar modelo elegido a mi lista' : 'Agregar a mi lista'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
