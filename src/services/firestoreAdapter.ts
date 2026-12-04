import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {DEFAULT_DOLAR_BLUE, DEFAULT_PROFILES, ORLANDO_TAX_RATE} from '../data/catalogs';
import type {
  AppDataState,
  AppSettings,
  MemberId,
  MemberProfile,
  OutletId,
  ProductCategory,
  PurchaseRecord,
  WishlistItem,
} from '../types/shopping';
import {db, logFirestoreError, OperationType, testFirestoreConnection} from './firebase';

/**
 * Colecciones en Firebase Firestore bajo el grupo exclusivo "grupo-lore":
 *  - groups/grupo-lore/settings/general    (dolarBlueRate, salesTaxRate)
 *  - groups/grupo-lore/profiles/{memberId} (lore, tia_celia, rena, maximo)
 *  - groups/grupo-lore/wishlist/{itemId}
 *  - groups/grupo-lore/purchases/{purchaseId}
 */
export const FIRESTORE_COLLECTION_PATHS = {
  groupRoot: 'groups/grupo-lore',
  settingsDoc: 'groups/grupo-lore/settings/general',
  profilesCol: 'groups/grupo-lore/profiles',
  wishlistCol: 'groups/grupo-lore/wishlist',
  purchasesCol: 'groups/grupo-lore/purchases',
} as const;

const VALID_MEMBERS = new Set<MemberId>(['lore', 'tia_celia', 'rena', 'maximo']);
const VALID_OUTLETS = new Set<OutletId>([
  'international',
  'vineland',
  'lake_buena_vista',
  'ross_marshalls',
  'bestbuy_apple',
]);
const VALID_CATEGORIES = new Set<ProductCategory>([
  'ropa_calzado',
  'apple',
  'notebooks',
  'accesorios',
]);

function stripUndefined<T extends object>(input: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

function normalizeMemberId(value: unknown): MemberId {
  return typeof value === 'string' && VALID_MEMBERS.has(value as MemberId)
    ? (value as MemberId)
    : 'lore';
}

function normalizeOutletId(value: unknown): OutletId {
  return typeof value === 'string' && VALID_OUTLETS.has(value as OutletId)
    ? (value as OutletId)
    : 'international';
}

function normalizeCategory(value: unknown): ProductCategory {
  return typeof value === 'string' && VALID_CATEGORIES.has(value as ProductCategory)
    ? (value as ProductCategory)
    : 'ropa_calzado';
}

function normalizeNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeWishlistItem(id: string, data: DocumentData): WishlistItem {
  const item: WishlistItem = {
    id,
    name: typeof data.name === 'string' ? data.name : 'Producto sin nombre',
    memberId: normalizeMemberId(data.memberId),
    outletId: normalizeOutletId(data.outletId),
    suggestedStore: typeof data.suggestedStore === 'string' ? data.suggestedStore : 'Orlando Outlets',
    category: normalizeCategory(data.category),
    estimatedPriceUsd: normalizeNumber(data.estimatedPriceUsd, 0),
    purchased: Boolean(data.purchased),
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date(0).toISOString(),
  };

  if (typeof data.notes === 'string' && data.notes.length > 0) {
    item.notes = data.notes;
  }
  if (typeof data.tip === 'string' && data.tip.length > 0) {
    item.tip = data.tip;
  }
  if (typeof data.purchaseId === 'string' && data.purchaseId.length > 0) {
    item.purchaseId = data.purchaseId;
  }

  return item;
}

function normalizePurchaseRecord(id: string, data: DocumentData): PurchaseRecord {
  const record: PurchaseRecord = {
    id,
    itemName: typeof data.itemName === 'string' ? data.itemName : 'Compra',
    memberId: normalizeMemberId(data.memberId),
    outletId: normalizeOutletId(data.outletId),
    storeName: typeof data.storeName === 'string' ? data.storeName : 'Orlando',
    basePriceUsd: normalizeNumber(data.basePriceUsd, 0),
    discountPercent: normalizeNumber(data.discountPercent, 0),
    subtotalUsd: normalizeNumber(data.subtotalUsd, 0),
    taxUsd: normalizeNumber(data.taxUsd, 0),
    finalPriceUsd: normalizeNumber(data.finalPriceUsd, 0),
    dolarBlueAtPurchase: normalizeNumber(data.dolarBlueAtPurchase, DEFAULT_DOLAR_BLUE),
    finalPriceArs: normalizeNumber(data.finalPriceArs, 0),
    purchasedAt:
      typeof data.purchasedAt === 'string' ? data.purchasedAt : new Date(0).toISOString(),
  };

  if (typeof data.wishlistItemId === 'string' && data.wishlistItemId.length > 0) {
    record.wishlistItemId = data.wishlistItemId;
  }
  if (typeof data.notes === 'string' && data.notes.length > 0) {
    record.notes = data.notes;
  }

  return record;
}

function normalizeMemberProfile(memberId: MemberId, data: DocumentData): MemberProfile {
  const fallback = DEFAULT_PROFILES[memberId];
  const rawSizes = (data.sizes && typeof data.sizes === 'object' ? data.sizes : {}) as Record<
    string,
    unknown
  >;

  return {
    memberId,
    sizes: {
      shoesUs: typeof rawSizes.shoesUs === 'string' ? rawSizes.shoesUs : fallback.sizes.shoesUs,
      shoesCm: typeof rawSizes.shoesCm === 'string' ? rawSizes.shoesCm : fallback.sizes.shoesCm,
      topsUs: typeof rawSizes.topsUs === 'string' ? rawSizes.topsUs : fallback.sizes.topsUs,
      topsNotes:
        typeof rawSizes.topsNotes === 'string' ? rawSizes.topsNotes : fallback.sizes.topsNotes,
      bottomsUs:
        typeof rawSizes.bottomsUs === 'string' ? rawSizes.bottomsUs : fallback.sizes.bottomsUs,
      bottomsCm:
        typeof rawSizes.bottomsCm === 'string' ? rawSizes.bottomsCm : fallback.sizes.bottomsCm,
      preferences:
        typeof rawSizes.preferences === 'string'
          ? rawSizes.preferences
          : fallback.sizes.preferences,
    },
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : fallback.updatedAt,
  };
}

function normalizeSettings(data?: DocumentData): AppSettings {
  const rate =
    data && typeof data.dolarBlueRate === 'number' && data.dolarBlueRate > 0
      ? Math.round(data.dolarBlueRate)
      : DEFAULT_DOLAR_BLUE;

  return {
    dolarBlueRate: rate,
    salesTaxRate: ORLANDO_TAX_RATE,
  };
}

function hasMeaningfulLocalData(localState: AppDataState): boolean {
  if (localState.wishlist.length > 0 || localState.purchases.length > 0) {
    return true;
  }
  if (localState.settings.dolarBlueRate !== DEFAULT_DOLAR_BLUE) {
    return true;
  }
  const memberIds: MemberId[] = ['lore', 'tia_celia', 'rena', 'maximo'];
  return memberIds.some((id) => {
    const localSizes = localState.profiles[id]?.sizes;
    const defaultSizes = DEFAULT_PROFILES[id].sizes;
    if (!localSizes) return false;
    return (
      localSizes.shoesUs !== defaultSizes.shoesUs ||
      localSizes.shoesCm !== defaultSizes.shoesCm ||
      localSizes.topsUs !== defaultSizes.topsUs ||
      localSizes.topsNotes !== defaultSizes.topsNotes ||
      localSizes.bottomsUs !== defaultSizes.bottomsUs ||
      localSizes.bottomsCm !== defaultSizes.bottomsCm ||
      localSizes.preferences !== defaultSizes.preferences
    );
  });
}

function sortDescByIsoDate<T>(items: T[], getDate: (item: T) => string): T[] {
  return [...items].sort((a, b) => getDate(b).localeCompare(getDate(a)));
}

export async function seedFullStateToCloud(state: AppDataState): Promise<void> {
  const operations: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  operations.push((batch) => {
    batch.set(
      doc(db, FIRESTORE_COLLECTION_PATHS.settingsDoc),
      {
        dolarBlueRate: state.settings.dolarBlueRate,
        salesTaxRate: ORLANDO_TAX_RATE,
        updatedAt: new Date().toISOString(),
      },
      {merge: true}
    );
  });

  const memberIds: MemberId[] = ['lore', 'tia_celia', 'rena', 'maximo'];
  for (const memberId of memberIds) {
    const profile = state.profiles[memberId] ?? DEFAULT_PROFILES[memberId];
    operations.push((batch) => {
      batch.set(doc(db, FIRESTORE_COLLECTION_PATHS.profilesCol, memberId), stripUndefined(profile));
    });
  }

  for (const item of state.wishlist) {
    operations.push((batch) => {
      batch.set(doc(db, FIRESTORE_COLLECTION_PATHS.wishlistCol, item.id), stripUndefined(item));
    });
  }

  for (const purchase of state.purchases) {
    operations.push((batch) => {
      batch.set(
        doc(db, FIRESTORE_COLLECTION_PATHS.purchasesCol, purchase.id),
        stripUndefined(purchase)
      );
    });
  }

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const applyOp of operations.slice(i, i + CHUNK_SIZE)) {
        applyOp(batch);
      }
      await batch.commit();
    }
  } catch (error) {
    logFirestoreError(error, OperationType.WRITE, FIRESTORE_COLLECTION_PATHS.groupRoot);
  }
}

export async function addWishlistItemToCloud(item: WishlistItem): Promise<void> {
  const path = `${FIRESTORE_COLLECTION_PATHS.wishlistCol}/${item.id}`;
  try {
    await setDoc(doc(db, FIRESTORE_COLLECTION_PATHS.wishlistCol, item.id), stripUndefined(item));
  } catch (error) {
    logFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteWishlistItemFromCloud(itemId: string): Promise<void> {
  const path = `${FIRESTORE_COLLECTION_PATHS.wishlistCol}/${itemId}`;
  try {
    await deleteDoc(doc(db, FIRESTORE_COLLECTION_PATHS.wishlistCol, itemId));
  } catch (error) {
    logFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePurchaseToCloud(purchase: PurchaseRecord): Promise<void> {
  const path = `${FIRESTORE_COLLECTION_PATHS.purchasesCol}/${purchase.id}`;
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, FIRESTORE_COLLECTION_PATHS.purchasesCol, purchase.id),
      stripUndefined(purchase)
    );
    if (purchase.wishlistItemId) {
      batch.set(
        doc(db, FIRESTORE_COLLECTION_PATHS.wishlistCol, purchase.wishlistItemId),
        {
          purchased: true,
          purchaseId: purchase.id,
        },
        {merge: true}
      );
    }
    await batch.commit();
  } catch (error) {
    logFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePurchaseFromCloud(
  purchaseId: string,
  linkedWishlistItemIds: string[]
): Promise<void> {
  const path = `${FIRESTORE_COLLECTION_PATHS.purchasesCol}/${purchaseId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, FIRESTORE_COLLECTION_PATHS.purchasesCol, purchaseId));
    for (const wishlistId of linkedWishlistItemIds) {
      batch.set(
        doc(db, FIRESTORE_COLLECTION_PATHS.wishlistCol, wishlistId),
        {
          purchased: false,
          purchaseId: deleteField(),
        },
        {merge: true}
      );
    }
    await batch.commit();
  } catch (error) {
    logFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateProfileInCloud(profile: MemberProfile): Promise<void> {
  const path = `${FIRESTORE_COLLECTION_PATHS.profilesCol}/${profile.memberId}`;
  try {
    await setDoc(
      doc(db, FIRESTORE_COLLECTION_PATHS.profilesCol, profile.memberId),
      stripUndefined(profile),
      {merge: true}
    );
  } catch (error) {
    logFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSettingsInCloud(settings: AppSettings): Promise<void> {
  try {
    await setDoc(
      doc(db, FIRESTORE_COLLECTION_PATHS.settingsDoc),
      {
        dolarBlueRate: settings.dolarBlueRate,
        salesTaxRate: ORLANDO_TAX_RATE,
        updatedAt: new Date().toISOString(),
      },
      {merge: true}
    );
  } catch (error) {
    logFirestoreError(error, OperationType.UPDATE, FIRESTORE_COLLECTION_PATHS.settingsDoc);
  }
}

export function subscribeToGroupState(
  initialLocalState: AppDataState,
  onStateChange: (state: AppDataState) => void
): () => void {
  void testFirestoreConnection();

  let wishlist: WishlistItem[] = initialLocalState.wishlist;
  let purchases: PurchaseRecord[] = initialLocalState.purchases;
  let profiles: Record<MemberId, MemberProfile> = {...initialLocalState.profiles};
  let settings: AppSettings = {...initialLocalState.settings};

  const ready = {
    wishlist: false,
    purchases: false,
    profiles: false,
    settings: false,
  };

  const fromServer = {
    wishlist: false,
    purchases: false,
    profiles: false,
    settings: false,
  };

  let remoteProfileDocsCount = 0;
  let remoteSettingsExists = false;
  let hasServerConfirmed = false;
  let migrationTriggered = false;

  const emitIfReady = () => {
    if (!ready.wishlist || !ready.purchases || !ready.profiles || !ready.settings) {
      return;
    }

    const remoteHasAnyData =
      wishlist.length > 0 ||
      purchases.length > 0 ||
      remoteProfileDocsCount > 0 ||
      remoteSettingsExists;

    const allConfirmedFromServer =
      fromServer.wishlist && fromServer.purchases && fromServer.profiles && fromServer.settings;

    if (allConfirmedFromServer) {
      hasServerConfirmed = true;
    }

    // Si es la primera vez y la nube está vacía pero este celular ya tenía datos en localStorage,
    // subimos esos datos una sola vez para no perder nada.
    if (
      allConfirmedFromServer &&
      !remoteHasAnyData &&
      !migrationTriggered &&
      hasMeaningfulLocalData(initialLocalState)
    ) {
      migrationTriggered = true;
      void seedFullStateToCloud(initialLocalState);
      return;
    }

    // Si estamos sin conexión en el primer arranque y todavía no confirmó el servidor,
    // mantenemos el respaldo de localStorage intacto para no perder datos locales.
    if (!hasServerConfirmed && hasMeaningfulLocalData(initialLocalState)) {
      return;
    }

    onStateChange({
      wishlist,
      purchases,
      profiles: {
        lore: profiles.lore ?? DEFAULT_PROFILES.lore,
        tia_celia: profiles.tia_celia ?? DEFAULT_PROFILES.tia_celia,
        rena: profiles.rena ?? DEFAULT_PROFILES.rena,
        maximo: profiles.maximo ?? DEFAULT_PROFILES.maximo,
      },
      settings,
    });
  };

  const unsubWishlist = onSnapshot(
    collection(db, FIRESTORE_COLLECTION_PATHS.wishlistCol),
    (snapshot) => {
      wishlist = sortDescByIsoDate(
        snapshot.docs.map((d) => normalizeWishlistItem(d.id, d.data())),
        (item) => item.createdAt
      );
      ready.wishlist = true;
      if (!snapshot.metadata.fromCache) {
        fromServer.wishlist = true;
      }
      emitIfReady();
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, FIRESTORE_COLLECTION_PATHS.wishlistCol);
    }
  );

  const unsubPurchases = onSnapshot(
    collection(db, FIRESTORE_COLLECTION_PATHS.purchasesCol),
    (snapshot) => {
      purchases = sortDescByIsoDate(
        snapshot.docs.map((d) => normalizePurchaseRecord(d.id, d.data())),
        (item) => item.purchasedAt
      );
      ready.purchases = true;
      if (!snapshot.metadata.fromCache) {
        fromServer.purchases = true;
      }
      emitIfReady();
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, FIRESTORE_COLLECTION_PATHS.purchasesCol);
    }
  );

  const unsubProfiles = onSnapshot(
    collection(db, FIRESTORE_COLLECTION_PATHS.profilesCol),
    (snapshot) => {
      remoteProfileDocsCount = snapshot.size;
      const merged: Record<MemberId, MemberProfile> = {
        lore: DEFAULT_PROFILES.lore,
        tia_celia: DEFAULT_PROFILES.tia_celia,
        rena: DEFAULT_PROFILES.rena,
        maximo: DEFAULT_PROFILES.maximo,
      };
      for (const docSnap of snapshot.docs) {
        const id = docSnap.id as MemberId;
        if (VALID_MEMBERS.has(id)) {
          merged[id] = normalizeMemberProfile(id, docSnap.data());
        }
      }
      profiles = merged;
      ready.profiles = true;
      if (!snapshot.metadata.fromCache) {
        fromServer.profiles = true;
      }
      emitIfReady();
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, FIRESTORE_COLLECTION_PATHS.profilesCol);
    }
  );

  const unsubSettings = onSnapshot(
    doc(db, FIRESTORE_COLLECTION_PATHS.settingsDoc),
    (snapshot) => {
      remoteSettingsExists = snapshot.exists();
      settings = snapshot.exists()
        ? normalizeSettings(snapshot.data())
        : normalizeSettings(undefined);
      ready.settings = true;
      if (!snapshot.metadata.fromCache) {
        fromServer.settings = true;
      }
      emitIfReady();
    },
    (error) => {
      logFirestoreError(error, OperationType.GET, FIRESTORE_COLLECTION_PATHS.settingsDoc);
    }
  );

  return () => {
    unsubWishlist();
    unsubPurchases();
    unsubProfiles();
    unsubSettings();
  };
}
