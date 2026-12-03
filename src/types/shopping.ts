export type MemberId = 'lore' | 'tia_celia' | 'rena' | 'maximo';

export type OutletId =
  | 'international'
  | 'vineland'
  | 'lake_buena_vista'
  | 'ross_marshalls'
  | 'bestbuy_apple';

export type ProductCategory = 'ropa_calzado' | 'apple' | 'notebooks' | 'accesorios';

export interface MemberMeta {
  id: MemberId;
  name: string;
  shortRole: string;
  accentBg: string;
  accentText: string;
  accentBar: string;
}

export interface OutletMeta {
  id: OutletId;
  name: string;
  shortName: string;
  area: string;
  specialty: string;
}

export interface MemberSizes {
  shoesUs: string;
  shoesCm: string;
  topsUs: string;
  topsNotes: string;
  bottomsUs: string;
  bottomsCm: string;
  preferences: string;
}

export interface MemberProfile {
  memberId: MemberId;
  sizes: MemberSizes;
  updatedAt: string;
}

export interface WishlistItem {
  id: string;
  name: string;
  memberId: MemberId;
  outletId: OutletId;
  suggestedStore: string;
  category: ProductCategory;
  estimatedPriceUsd: number;
  notes?: string;
  tip?: string;
  purchased: boolean;
  purchaseId?: string;
  createdAt: string;
}

export interface PurchaseRecord {
  id: string;
  itemName: string;
  memberId: MemberId;
  outletId: OutletId;
  storeName: string;
  basePriceUsd: number;
  discountPercent: number;
  subtotalUsd: number;
  taxUsd: number;
  finalPriceUsd: number;
  dolarBlueAtPurchase: number;
  finalPriceArs: number;
  wishlistItemId?: string;
  notes?: string;
  purchasedAt: string;
}

export interface CatalogItem {
  id: string;
  catalogTab: 'ropa_calzado' | 'apple' | 'notebooks';
  name: string;
  brandHint: string;
  category: ProductCategory;
  outletId: OutletId;
  suggestedStore: string;
  estimatedPriceUsd: number;
  openBoxPriceUsd?: number;
  recommendedFor?: MemberId;
  tip: string;
}

export interface SearchAlternative {
  outletId: OutletId;
  storeName: string;
  estimatedPriceUsd: number;
  note: string;
}

export interface RecommendedModel {
  modelName: string;
  specsSummary: string;
  estimatedPriceUsd: number;
  recommendedStore?: string;
}

export interface OrlandoSearchResult {
  productName: string;
  category: ProductCategory;
  bestOutletId: OutletId;
  bestStoreName: string;
  whyBest: string;
  estimatedPriceUsd: number;
  priceRangeMinUsd: number;
  priceRangeMaxUsd: number;
  openBoxOrDealTip: string;
  recommendedModels: RecommendedModel[];
  alternatives: SearchAlternative[];
}

export interface PriceTagReadResult {
  detectedPriceUsd: number;
  detectedDiscountPercent: number;
  productGuess: string;
  storeGuess: string;
  confidence: 'alta' | 'media' | 'baja';
  notes: string;
}

export interface AppSettings {
  dolarBlueRate: number;
  salesTaxRate: number;
}

export interface AppDataState {
  wishlist: WishlistItem[];
  purchases: PurchaseRecord[];
  profiles: Record<MemberId, MemberProfile>;
  settings: AppSettings;
}
