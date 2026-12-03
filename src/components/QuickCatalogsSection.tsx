import {Check, Laptop, Plus, ShoppingBag, Smartphone} from 'lucide-react';
import {useState} from 'react';
import {CATALOG_IMAGES, MEMBERS, OUTLET_MAP, QUICK_CATALOGS} from '../data/catalogs';
import {calculateOrlandoTotals, formatArs, formatUsd} from '../services/storage';
import type {CatalogItem, MemberId, OutletId, ProductCategory} from '../types/shopping';

type CatalogTab = 'ropa_calzado' | 'apple' | 'notebooks';

interface QuickCatalogsSectionProps {
  dolarBlueRate: number;
  onAddToWishlist: (item: {
    name: string;
    memberId: MemberId;
    outletId: OutletId;
    suggestedStore: string;
    category: ProductCategory;
    estimatedPriceUsd: number;
    tip?: string;
  }) => void;
}

const TAB_CONFIG: Record<
  CatalogTab,
  {
    label: string;
    shortLabel: string;
    headline: string;
    subline: string;
    image: string;
    defaultMember: MemberId;
  }
> = {
  ropa_calzado: {
    label: 'Outlets Ropa y Calzado',
    shortLabel: 'Ropa y Calzado',
    headline: 'Zapatillas, botines, jeans, buzos y perfumes en Orlando',
    subline:
      'Referencia directa con los mejores outlets y tiendas off-price para cada rubro.',
    image: CATALOG_IMAGES.ropa_calzado,
    defaultMember: 'maximo',
  },
  apple: {
    label: 'Apple & iPhone (para los chicos)',
    shortLabel: 'Apple & iPhone',
    headline: 'iPhone liberados, AirPods, Watch y iPad en Florida Mall y Best Buy',
    subline:
      'Precios de lista oficiales sin impuestos y dónde conviene cazar ofertas para Rena y Máximo.',
    image: CATALOG_IMAGES.apple,
    defaultMember: 'rena',
  },
  notebooks: {
    label: 'Notebooks y Computación (para Lore)',
    shortLabel: 'Notebooks (Lore)',
    headline: 'MacBook y Notebooks Windows: precio nuevo vs Open-Box Best Buy',
    subline:
      'Comparativa rápida para elegir la compu ideal de Lore aprovechando Best Buy y Best Buy Outlet.',
    image: CATALOG_IMAGES.notebooks,
    defaultMember: 'lore',
  },
};

export function QuickCatalogsSection({dolarBlueRate, onAddToWishlist}: QuickCatalogsSectionProps) {
  const [activeTab, setActiveTab] = useState<CatalogTab>('ropa_calzado');
  const [targetMember, setTargetMember] = useState<MemberId>('lore');
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [imgError, setImgError] = useState<Record<string, boolean>>({});

  const items = QUICK_CATALOGS.filter((item) => item.catalogTab === activeTab);
  const currentTabMeta = TAB_CONFIG[activeTab];

  const handleTabSwitch = (tab: CatalogTab) => {
    setActiveTab(tab);
    setTargetMember(TAB_CONFIG[tab].defaultMember);
  };

  const handleAdd = (item: CatalogItem, useOpenBox = false) => {
    const chosenPrice = useOpenBox && item.openBoxPriceUsd ? item.openBoxPriceUsd : item.estimatedPriceUsd;
    onAddToWishlist({
      name: useOpenBox ? `${item.name} (Open-Box)` : item.name,
      memberId: targetMember,
      outletId: item.outletId,
      suggestedStore: item.suggestedStore,
      category: item.category,
      estimatedPriceUsd: chosenPrice,
      tip: item.tip,
    });
    const feedbackKey = useOpenBox ? `${item.id}-openbox` : item.id;
    setRecentlyAddedId(feedbackKey);
    window.setTimeout(() => {
      setRecentlyAddedId((prev) => (prev === feedbackKey ? null : prev));
    }, 1800);
  };

  return (
    <section aria-labelledby="catalogs-heading" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="catalogs-heading" className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
            Catálogos rápidos de Orlando
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Elegí para quién agregás y sumá productos con un solo toque, con tax del 6,5% incluido.
          </p>
        </div>

        {/* Member Quick Selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0 mr-1">
            Agregar para:
          </span>
          {MEMBERS.map((member) => {
            const active = targetMember === member.id;
            return (
              <button
                key={member.id}
                type="button"
                onClick={() => setTargetMember(member.id)}
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
      </div>

      {/* Category Tabs */}
      <div
        role="tablist"
        aria-label="Categorías de catálogos rápidos"
        className="grid grid-cols-1 gap-2 rounded-2xl bg-slate-200/70 p-1.5 sm:grid-cols-3"
      >
        {(Object.keys(TAB_CONFIG) as CatalogTab[]).map((tabKey) => {
          const isActive = activeTab === tabKey;
          const Icon =
            tabKey === 'ropa_calzado' ? ShoppingBag : tabKey === 'apple' ? Smartphone : Laptop;
          return (
            <button
              key={tabKey}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleTabSwitch(tabKey)}
              className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? 'text-orange-600' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              <span className="truncate">{TAB_CONFIG[tabKey].shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Visual Editorial Banner for Active Catalog */}
      <div className="relative overflow-hidden rounded-3xl bg-slate-900">
        {!imgError[activeTab] ? (
          <img
            src={currentTabMeta.image}
            alt={currentTabMeta.headline}
            referrerPolicy="no-referrer"
            onError={() => setImgError((prev) => ({...prev, [activeTab]: true}))}
            className="h-44 w-full object-cover sm:h-52"
          />
        ) : (
          <div className="h-44 w-full bg-gradient-to-br from-slate-800 to-slate-950 sm:h-52" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
          <p className="text-xs font-semibold text-orange-300">{currentTabMeta.label}</p>
          <h3 className="mt-1 text-lg font-bold text-white text-balance sm:text-xl">
            {currentTabMeta.headline}
          </h3>
          <p className="mt-1 max-w-2xl text-xs text-slate-200 sm:text-sm">
            {currentTabMeta.subline}
          </p>
        </div>
      </div>

      {/* Product Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const newTotals = calculateOrlandoTotals(item.estimatedPriceUsd, 0, dolarBlueRate);
          const openBoxTotals = item.openBoxPriceUsd
            ? calculateOrlandoTotals(item.openBoxPriceUsd, 0, dolarBlueRate)
            : null;
          const isAddedNew = recentlyAddedId === item.id;
          const isAddedOpenBox = recentlyAddedId === `${item.id}-openbox`;

          return (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 transition-colors hover:border-slate-300"
            >
              <div>
                <p className="text-xs font-medium text-slate-500">
                  {OUTLET_MAP[item.outletId]?.shortName} · {item.brandHint}
                </p>
                <h3 className="mt-1.5 text-base font-bold leading-snug text-slate-950">
                  {item.name}
                </h3>
                <p className="mt-1 text-xs font-semibold text-orange-700">{item.suggestedStore}</p>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{item.tip}</p>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3.5">
                {openBoxTotals ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                      <div>
                        <p className="font-sans text-[11px] font-medium text-slate-500">
                          Nuevo (+6,5% tax)
                        </p>
                        <p className="text-sm font-bold text-slate-950">
                          {formatUsd(newTotals.finalPriceUsd)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Base {formatUsd(newTotals.basePriceUsd)}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-[11px] font-semibold text-teal-700">
                          Open-Box Best Buy
                        </p>
                        <p className="text-sm font-bold text-teal-700">
                          {formatUsd(openBoxTotals.finalPriceUsd)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Base {formatUsd(openBoxTotals.basePriceUsd)}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleAdd(item, false)}
                        className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          isAddedNew
                            ? 'bg-teal-600 text-white'
                            : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                        }`}
                      >
                        {isAddedNew ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sumado</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Nuevo</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdd(item, true)}
                        className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white transition-colors cursor-pointer ${
                          isAddedOpenBox
                            ? 'bg-teal-700'
                            : 'bg-orange-600 hover:bg-orange-700'
                        }`}
                      >
                        {isAddedOpenBox ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sumado</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Open-Box</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-end justify-between gap-3">
                    <div className="font-mono tabular-nums">
                      <p className="font-sans text-[11px] text-slate-500">
                        Base {formatUsd(newTotals.basePriceUsd)} + 6,5% tax
                      </p>
                      <p className="text-base font-bold text-slate-950">
                        {formatUsd(newTotals.finalPriceUsd)}
                      </p>
                      <p className="text-[11px] text-teal-700">{formatArs(newTotals.finalPriceArs)}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAdd(item, false)}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isAddedNew ? 'bg-teal-600' : 'bg-orange-600 hover:bg-orange-700'
                      }`}
                    >
                      {isAddedNew ? (
                        <>
                          <Check className="h-4 w-4" aria-hidden="true" />
                          <span>Agregado</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          <span>Agregar</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
