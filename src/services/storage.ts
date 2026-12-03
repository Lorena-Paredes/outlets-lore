import type {AppDataState, MemberId, MemberProfile, PurchaseRecord, WishlistItem} from '../types/shopping';
import {DEFAULT_DOLAR_BLUE, DEFAULT_PROFILES, INITIAL_WISHLIST, ORLANDO_TAX_RATE} from '../data/catalogs';

export const STORAGE_KEY = 'compras_orlando_grupo_lore_v1';
const SEED_CLEANUP_FLAG_KEY = 'compras_orlando_seed_cleared_v1';
const LEGACY_SEED_IDS = new Set(['seed-1', 'seed-2', 'seed-3', 'seed-4']);

/**
 * Interfaz agnóstica de persistencia.
 * Actualmente usa LocalStorageRepository y queda lista para enchufar FirestoreRepository
 * sin cambiar ningún componente de React.
 */
export interface ShoppingRepository {
  readonly backend: 'localStorage' | 'firestore';
  loadState(): Promise<AppDataState>;
  saveState(state: AppDataState): Promise<void>;
  subscribe?(onChange: (state: AppDataState) => void): () => void;
}

export function getDefaultAppState(): AppDataState {
  return {
    wishlist: INITIAL_WISHLIST,
    purchases: [],
    profiles: DEFAULT_PROFILES,
    settings: {
      dolarBlueRate: DEFAULT_DOLAR_BLUE,
      salesTaxRate: ORLANDO_TAX_RATE,
    },
  };
}

class LocalStorageShoppingRepository implements ShoppingRepository {
  readonly backend = 'localStorage' as const;

  async loadState(): Promise<AppDataState> {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const initial = getDefaultAppState();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
        window.localStorage.setItem(SEED_CLEANUP_FLAG_KEY, '1');
        return initial;
      }
      const parsed = JSON.parse(raw) as Partial<AppDataState>;
      const fallback = getDefaultAppState();
      let wishlist = Array.isArray(parsed.wishlist) ? parsed.wishlist : fallback.wishlist;

      // Limpieza única de los ítems de ejemplo iniciales (incluida la MacBook de ejemplo)
      if (!window.localStorage.getItem(SEED_CLEANUP_FLAG_KEY)) {
        wishlist = wishlist.filter((item) => !LEGACY_SEED_IDS.has(item.id));
        window.localStorage.setItem(SEED_CLEANUP_FLAG_KEY, '1');
      }

      const nextState: AppDataState = {
        wishlist,
        purchases: Array.isArray(parsed.purchases) ? parsed.purchases : fallback.purchases,
        profiles: {
          lore: parsed.profiles?.lore ?? fallback.profiles.lore,
          tia_celia: parsed.profiles?.tia_celia ?? fallback.profiles.tia_celia,
          rena: parsed.profiles?.rena ?? fallback.profiles.rena,
          maximo: parsed.profiles?.maximo ?? fallback.profiles.maximo,
        },
        settings: {
          dolarBlueRate:
            typeof parsed.settings?.dolarBlueRate === 'number' && parsed.settings.dolarBlueRate > 0
              ? parsed.settings.dolarBlueRate
              : fallback.settings.dolarBlueRate,
          salesTaxRate: ORLANDO_TAX_RATE,
        },
      };

      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      return nextState;
    } catch {
      return getDefaultAppState();
    }
  }

  async saveState(state: AppDataState): Promise<void> {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('No se pudo guardar en localStorage:', err);
    }
  }
}

export const shoppingRepository: ShoppingRepository = new LocalStorageShoppingRepository();

export function calculateOrlandoTotals(
  basePriceUsd: number,
  discountPercent: number,
  dolarBlueRate: number,
  taxRate = ORLANDO_TAX_RATE
) {
  const safeBase = Number.isFinite(basePriceUsd) && basePriceUsd > 0 ? basePriceUsd : 0;
  const safeDiscount = Math.min(Math.max(discountPercent, 0), 95);
  const discountAmountUsd = safeBase * (safeDiscount / 100);
  const subtotalUsd = Math.max(0, safeBase - discountAmountUsd);
  const taxUsd = subtotalUsd * taxRate;
  const finalPriceUsd = subtotalUsd + taxUsd;
  const finalPriceArs = finalPriceUsd * Math.max(0, dolarBlueRate);

  return {
    basePriceUsd: round2(safeBase),
    discountAmountUsd: round2(discountAmountUsd),
    subtotalUsd: round2(subtotalUsd),
    taxUsd: round2(taxUsd),
    finalPriceUsd: round2(finalPriceUsd),
    finalPriceArs: Math.round(finalPriceArs),
  };
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(amount)
    .replace('US$', 'USD ')
    .replace('USD  ', 'USD ');
}

export function formatArs(amount: number): string {
  return (
    '$ ' +
    new Intl.NumberFormat('es-AR', {
      maximumFractionDigits: 0,
    }).format(Math.round(amount))
  );
}

export type {MemberId, MemberProfile, PurchaseRecord, WishlistItem};
