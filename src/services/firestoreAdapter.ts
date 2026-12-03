import type {AppDataState} from '../types/shopping';
import type {ShoppingRepository} from './storage';

/**
 * Esquema preparado para conectar Firebase Firestore cuando el grupo decida sincronizar en la nube.
 * Colecciones sugeridas bajo el grupo exclusivo "grupo-lore":
 *  - groups/grupo-lore/settings/general   (dolarBlueRate, salesTaxRate)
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

export function createFirestoreRepositoryStub(): ShoppingRepository {
  return {
    backend: 'firestore',
    async loadState(): Promise<AppDataState> {
      throw new Error(
        'Firestore aún no está conectado. Activalo cuando quieras sincronizar entre celulares.'
      );
    },
    async saveState(): Promise<void> {
      throw new Error(
        'Firestore aún no está conectado. Los datos se están guardando localmente en este dispositivo.'
      );
    },
  };
}
