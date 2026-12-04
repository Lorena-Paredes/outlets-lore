import {Calculator, ClipboardList, Compass, DollarSign, Users} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {GroupProfilesSection} from './components/GroupProfilesSection';
import {InStoreCalculatorSection} from './components/InStoreCalculatorSection';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import {QuickCatalogsSection} from './components/QuickCatalogsSection';
import {SmartSearchSection} from './components/SmartSearchSection';
import {WishlistSection} from './components/WishlistSection';
import {CATALOG_IMAGES, ORLANDO_TAX_RATE} from './data/catalogs';
import {
  addWishlistItemToCloud,
  deletePurchaseFromCloud,
  deleteWishlistItemFromCloud,
  savePurchaseToCloud,
  subscribeToGroupState,
  updateProfileInCloud,
  updateSettingsInCloud,
} from './services/firestoreAdapter';
import {formatArs, formatUsd, getDefaultAppState, shoppingRepository} from './services/storage';
import type {
  AppDataState,
  MemberId,
  MemberSizes,
  OutletId,
  ProductCategory,
  PurchaseRecord,
  WishlistItem,
} from './types/shopping';

type MainTab = 'explorar' | 'lista' | 'local' | 'grupo';

export default function App() {
  const [state, setState] = useState<AppDataState>(() => getDefaultAppState());
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('explorar');
  const [prefillPurchaseItem, setPrefillPurchaseItem] = useState<WishlistItem | null>(null);
  const [blueInput, setBlueInput] = useState<string>(String(getDefaultAppState().settings.dolarBlueRate));
  const [toast, setToast] = useState<string | null>(null);
  const blueInputRef = useRef<HTMLInputElement | null>(null);
  const blueSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    let unsubscribeCloud: (() => void) | null = null;

    shoppingRepository.loadState().then((loaded) => {
      if (!mounted) return;
      setState(loaded);
      setBlueInput(String(loaded.settings.dolarBlueRate));
      setHydrated(true);

      unsubscribeCloud = subscribeToGroupState(loaded, (remoteState) => {
        if (!mounted) return;
        setState(remoteState);
        if (document.activeElement !== blueInputRef.current) {
          setBlueInput(String(remoteState.settings.dolarBlueRate));
        }
      });
    });

    return () => {
      mounted = false;
      if (unsubscribeCloud) {
        unsubscribeCloud();
      }
      if (blueSyncTimerRef.current !== null) {
        window.clearTimeout(blueSyncTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void shoppingRepository.saveState(state);
  }, [state, hydrated]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const handleBlueRateChange = (rawValue: string) => {
    setBlueInput(rawValue);
    const parsed = Number.parseFloat(rawValue.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) {
      const nextRate = Math.round(parsed);
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          dolarBlueRate: nextRate,
        },
      }));
      if (blueSyncTimerRef.current !== null) {
        window.clearTimeout(blueSyncTimerRef.current);
      }
      blueSyncTimerRef.current = window.setTimeout(() => {
        void updateSettingsInCloud({
          dolarBlueRate: nextRate,
          salesTaxRate: ORLANDO_TAX_RATE,
        });
      }, 500);
    }
  };

  const handleAddToWishlist = (item: {
    name: string;
    memberId: MemberId;
    outletId: OutletId;
    suggestedStore: string;
    category: ProductCategory;
    estimatedPriceUsd: number;
    notes?: string;
    tip?: string;
  }) => {
    const newItem: WishlistItem = {
      id: `wish-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: item.name,
      memberId: item.memberId,
      outletId: item.outletId,
      suggestedStore: item.suggestedStore,
      category: item.category,
      estimatedPriceUsd: item.estimatedPriceUsd,
      notes: item.notes,
      tip: item.tip,
      purchased: false,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      wishlist: [newItem, ...prev.wishlist],
    }));
    void addWishlistItemToCloud(newItem);
    showToast(`Agregado a “Lo que busco”: ${item.name}`);
  };

  const handleDeleteWishlistItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      wishlist: prev.wishlist.filter((item) => item.id !== id),
    }));
    void deleteWishlistItemFromCloud(id);
  };

  const handleStartPurchaseFromItem = (item: WishlistItem) => {
    setPrefillPurchaseItem(item);
    setActiveTab('local');
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleSavePurchase = (purchaseData: Omit<PurchaseRecord, 'id' | 'purchasedAt'>) => {
    const newPurchase: PurchaseRecord = {
      ...purchaseData,
      id: `buy-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      purchasedAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      purchases: [newPurchase, ...prev.purchases],
      wishlist: purchaseData.wishlistItemId
        ? prev.wishlist.map((w) =>
            w.id === purchaseData.wishlistItemId
              ? {...w, purchased: true, purchaseId: newPurchase.id}
              : w
          )
        : prev.wishlist,
    }));
    void savePurchaseToCloud(newPurchase);
    showToast(`Compra guardada: ${newPurchase.itemName}`);
  };

  const handleDeletePurchase = (purchaseId: string) => {
    const linkedWishlistItemIds = state.wishlist
      .filter((w) => w.purchaseId === purchaseId)
      .map((w) => w.id);

    setState((prev) => ({
      ...prev,
      purchases: prev.purchases.filter((p) => p.id !== purchaseId),
      wishlist: prev.wishlist.map((w) =>
        w.purchaseId === purchaseId ? {...w, purchased: false, purchaseId: undefined} : w
      ),
    }));
    void deletePurchaseFromCloud(purchaseId, linkedWishlistItemIds);
  };

  const handleUpdateProfile = (memberId: MemberId, sizes: MemberSizes) => {
    const updatedProfile = {
      memberId,
      sizes,
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      profiles: {
        ...prev.profiles,
        [memberId]: updatedProfile,
      },
    }));
    void updateProfileInCloud(updatedProfile);
    showToast('Talles actualizados correctamente');
  };

  const pendingWishlistCount = useMemo(
    () => state.wishlist.filter((i) => !i.purchased).length,
    [state.wishlist]
  );

  const groupTotalUsd = useMemo(
    () => state.purchases.reduce((sum, p) => sum + p.finalPriceUsd, 0),
    [state.purchases]
  );
  const groupTotalArs = groupTotalUsd * state.settings.dolarBlueRate;

  const navItems: {id: MainTab; label: string; mobileLabel: string}[] = [
    {id: 'explorar', label: 'Explorar', mobileLabel: 'Explorar'},
    {id: 'lista', label: 'Lo que busco', mobileLabel: 'Mi lista'},
    {id: 'local', label: 'En el local', mobileLabel: 'En el local'},
    {id: 'grupo', label: 'Grupo y talles', mobileLabel: 'Talles'},
  ];

  const handleTabSelect = (tab: MainTab) => {
    setActiveTab(tab);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 pb-24 md:pb-12">
      {/* Desktop Top Bar Contract (3 zones, single-line) + Compact Mobile Header (non-sticky so mobile sticky cap <= 15%) */}
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single text brand wordmark */}
          <a
            href="#inicio"
            onClick={(e) => {
              e.preventDefault();
              handleTabSelect('explorar');
            }}
            className="flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 sm:text-lg"
          >
            <img
              src={CATALOG_IMAGES.appIcon}
              alt="Outlets Lore"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg object-cover"
            />
            <span>Compras Orlando</span>
          </a>

          {/* Zone 2: 4 clean single-line text nav links (Desktop) */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabSelect(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'font-semibold text-orange-700 underline decoration-2 underline-offset-8'
                      : 'hover:text-slate-950'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setPrefillPurchaseItem(null);
                handleTabSelect('local');
              }}
              className="min-h-[40px] rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cargar compra
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Utility Strip: Editable Dólar Blue + Group Spend Summary + PWA Install */}
      <div className="border-b border-slate-200/70 bg-white/70">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <DollarSign className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">Dólar Blue:</span>
              <div className="relative flex items-center">
                <span className="pointer-events-none absolute left-2.5 font-mono text-xs text-slate-500">
                  $
                </span>
                <input
                  ref={blueInputRef}
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={blueInput}
                  onChange={(e) => handleBlueRateChange(e.target.value)}
                  aria-label="Cotización Dólar Blue en pesos argentinos"
                  className="min-h-[36px] w-24 rounded-lg border border-slate-300 bg-white pl-6 pr-2 font-mono text-xs font-bold tabular-nums text-slate-950 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>
            </label>

            <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
              ·
            </span>

            <p className="text-xs text-slate-600">
              Grupo Lore · <span className="font-mono font-semibold tabular-nums text-slate-900">6,5% Tax Orlando</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => handleTabSelect('local')}
              className="text-left font-mono text-xs tabular-nums text-slate-700 hover:text-slate-950 cursor-pointer"
            >
              <span className="font-sans text-slate-500">Gastado: </span>
              <strong className="font-bold text-slate-950">{formatUsd(groupTotalUsd)}</strong>
              <span className="mx-1 text-slate-300">/</span>
              <span className="font-semibold text-teal-700">{formatArs(groupTotalArs)}</span>
            </button>

            <PWAInstallButton />
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main id="inicio" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {activeTab === 'explorar' && (
          <div className="space-y-10">
            <SmartSearchSection
              dolarBlueRate={state.settings.dolarBlueRate}
              onAddToWishlist={handleAddToWishlist}
            />
            <QuickCatalogsSection
              dolarBlueRate={state.settings.dolarBlueRate}
              onAddToWishlist={handleAddToWishlist}
            />
          </div>
        )}

        {activeTab === 'lista' && (
          <WishlistSection
            items={state.wishlist}
            dolarBlueRate={state.settings.dolarBlueRate}
            onAddManualItem={handleAddToWishlist}
            onDeleteItem={handleDeleteWishlistItem}
            onStartPurchaseFromItem={handleStartPurchaseFromItem}
          />
        )}

        {activeTab === 'local' && (
          <InStoreCalculatorSection
            dolarBlueRate={state.settings.dolarBlueRate}
            purchases={state.purchases}
            prefillItem={prefillPurchaseItem}
            onClearPrefill={() => setPrefillPurchaseItem(null)}
            onSavePurchase={handleSavePurchase}
            onDeletePurchase={handleDeletePurchase}
          />
        )}

        {activeTab === 'grupo' && (
          <GroupProfilesSection
            profiles={state.profiles}
            wishlist={state.wishlist}
            purchases={state.purchases}
            dolarBlueRate={state.settings.dolarBlueRate}
            onUpdateProfile={handleUpdateProfile}
          />
        )}
      </main>

      {/* Quiet Footer (Desktop & Mobile end-of-page) */}
      <footer className="mx-auto max-w-7xl border-t border-slate-200/80 px-4 py-6 text-xs text-slate-500 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <p>Compras Orlando — Grupo Lore (Lore, Tía Celia, Rena y Máximo)</p>
          <p>Sincronizado en tiempo real con Firebase Firestore · Respaldo local sin conexión</p>
        </div>
      </footer>

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-slate-950 px-4 py-2.5 text-xs font-semibold text-white shadow-lg md:bottom-6 whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* Offline PWA Banner */}
      <OfflineIndicator />

      {/* Mobile Fixed Bottom Tab Bar (Thumb-Zone Ergonomics, h-16 <= 10% viewport) */}
      <nav
        aria-label="Navegación móvil"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center pb-safe">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const Icon =
              item.id === 'explorar'
                ? Compass
                : item.id === 'lista'
                  ? ClipboardList
                  : item.id === 'local'
                    ? Calculator
                    : Users;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabSelect(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-orange-600' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                  {item.id === 'lista' && pendingWishlistCount > 0 ? ` (${pendingWishlistCount})` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
