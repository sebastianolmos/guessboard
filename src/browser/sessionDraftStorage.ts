import type {
  SessionDraftAsset,
  SessionDraftSnapshot,
  SessionDraftStorage,
  StoredSessionDraft,
} from '../domain/sessionDraft';

const DATABASE_NAME = 'guessboard';
const DATABASE_VERSION = 1;
const DRAFT_STORE = 'draft';
const ASSET_STORE = 'assets';
const DRAFT_KEY = 'current';

export function getDefaultSessionDraftStorage(): SessionDraftStorage | null {
  if (typeof globalThis.indexedDB === 'undefined') {
    return null;
  }

  return createIndexedDbSessionDraftStorage(globalThis.indexedDB);
}

export function createIndexedDbSessionDraftStorage(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): SessionDraftStorage {
  return {
    async load() {
      const db = await openDatabase(factory);

      try {
        return await new Promise<StoredSessionDraft | null>(
          (resolve, reject) => {
            const transaction = db.transaction(
              [DRAFT_STORE, ASSET_STORE],
              'readonly',
            );
            let draftValue: unknown;
            const assetValues: unknown[] = [];
            const draftRequest = transaction
              .objectStore(DRAFT_STORE)
              .get(DRAFT_KEY);
            draftRequest.onsuccess = () => {
              draftValue = draftRequest.result;
            };
            const assetsRequest = transaction.objectStore(ASSET_STORE).getAll();
            assetsRequest.onsuccess = () => {
              assetValues.push(...(assetsRequest.result as unknown[]));
            };
            transaction.oncomplete = () => {
              if (draftValue === undefined) {
                resolve(null);
                return;
              }

              const assets: Record<string, SessionDraftAsset> = {};

              for (const value of assetValues) {
                if (isStoredAsset(value)) {
                  assets[value.imageId] = value;
                }
              }

              resolve({
                snapshot: draftValue as SessionDraftSnapshot,
                assets,
              });
            };
            transaction.onerror = () => {
              reject(
                transaction.error ??
                  new Error('No se pudo leer el borrador guardado.'),
              );
            };
            transaction.onabort = () => {
              reject(
                transaction.error ??
                  new Error('No se pudo leer el borrador guardado.'),
              );
            };
          },
        );
      } finally {
        db.close();
      }
    },

    async saveSnapshot(snapshot) {
      await writeTransaction(factory, [DRAFT_STORE], (transaction, fail) => {
        const request = transaction
          .objectStore(DRAFT_STORE)
          .put(snapshot, DRAFT_KEY);
        request.onerror = () => fail(request.error);
      });
    },

    async putAsset(asset) {
      await writeTransaction(factory, [ASSET_STORE], (transaction, fail) => {
        const request = transaction.objectStore(ASSET_STORE).put(asset);
        request.onerror = () => fail(request.error);
      });
    },

    async deleteAssets(imageIds) {
      if (imageIds.length === 0) {
        return;
      }

      await writeTransaction(factory, [ASSET_STORE], (transaction, fail) => {
        const store = transaction.objectStore(ASSET_STORE);

        for (const imageId of imageIds) {
          const request = store.delete(imageId);
          request.onerror = () => fail(request.error);
        }
      });
    },

    async clear() {
      await writeTransaction(
        factory,
        [DRAFT_STORE, ASSET_STORE],
        (transaction, fail) => {
          const draftRequest = transaction.objectStore(DRAFT_STORE).clear();
          draftRequest.onerror = () => fail(draftRequest.error);
          const assetRequest = transaction.objectStore(ASSET_STORE).clear();
          assetRequest.onerror = () => fail(assetRequest.error);
        },
      );
    },
  };
}

function openDatabase(factory: IDBFactory | undefined): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!factory) {
      reject(new Error('IndexedDB no está disponible.'));
      return;
    }

    let request: IDBOpenDBRequest;

    try {
      request = factory.open(DATABASE_NAME, DATABASE_VERSION);
    } catch (error) {
      reject(error);
      return;
    }

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(DRAFT_STORE)) {
        database.createObjectStore(DRAFT_STORE);
      }

      if (!database.objectStoreNames.contains(ASSET_STORE)) {
        database.createObjectStore(ASSET_STORE, { keyPath: 'imageId' });
      }
    };
    request.onerror = () => {
      reject(request.error ?? new Error('No se pudo abrir el almacenamiento.'));
    };
    request.onblocked = () => {
      reject(new Error('El almacenamiento del borrador está bloqueado.'));
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
  });
}

async function writeTransaction(
  factory: IDBFactory | undefined,
  storeNames: string[],
  run: (transaction: IDBTransaction, fail: (error: unknown) => void) => void,
): Promise<void> {
  const db = await openDatabase(factory);

  try {
    await new Promise<void>((resolve, reject) => {
      let failure: unknown = null;
      const fail = (error: unknown) => {
        if (failure === null && error !== null && error !== undefined) {
          failure = error;
        }
      };
      const transaction = db.transaction(storeNames, 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onerror = (event) => {
        const target = event.target as IDBRequest | null;
        fail(target?.error ?? transaction.error);
      };
      transaction.onabort = () => {
        reject(
          failure ??
            transaction.error ??
            new Error('No se pudo guardar el borrador.'),
        );
      };

      try {
        run(transaction, fail);
      } catch (error) {
        fail(error);

        try {
          transaction.abort();
        } catch {
          // The transaction may already be aborting.
        }
      }
    });
  } finally {
    db.close();
  }
}

function isStoredAsset(value: unknown): value is SessionDraftAsset {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const asset = value as Partial<SessionDraftAsset>;

  return (
    typeof asset.imageId === 'string' &&
    asset.original instanceof Blob &&
    asset.thumbnail instanceof Blob
  );
}
