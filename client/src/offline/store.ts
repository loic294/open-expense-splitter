export type Row = Record<string, string | number | null>;
export interface Snapshot {
  resources: Record<string, Row | null>;
  cache: Record<string, unknown>;
}
export interface Operation {
  id: string;
  resource: string;
  base: Row | null;
  value: Row | null;
  dependsOn?: string;
  label: string;
  error?: string;
  errorStatus?: number;
  conflict?: boolean;
  server?: Row | null;
}
export interface LocalData {
  snapshot: Snapshot;
  queue: Operation[];
  reads: Record<string, unknown>;
  updatedAt?: number;
  syncError?: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("expense-splitter-offline", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("accounts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      console.error("[offline] IndexedDB open failed", request.error);
      reject(new Error("Local storage could not be opened. Your change was not saved."));
    };
    request.onblocked = () => reject(new Error("Close other Expense Splitter tabs to unlock local storage."));
  });
}

export async function updateLocalData<T>(
  account: string,
  update: (data: LocalData) => T,
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      const store = tx.objectStore("accounts");
      const request = store.get(account);
      let result: T;
      request.onsuccess = () => {
        const data: LocalData = request.result || {
          snapshot: { resources: {}, cache: {} }, queue: [], reads: {},
        };
        try {
          result = update(data);
          store.put(data, account);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => {
        console.error("[offline] IndexedDB transaction failed", tx.error);
        reject(new Error("Local storage failed. Your change was not saved; free device space and retry."));
      };
    });
  } finally {
    db.close();
  }
}

export function readLocalData(account: string) {
  return updateLocalData(account, (data) => structuredClone(data));
}
