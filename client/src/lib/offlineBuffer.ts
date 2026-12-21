/**
 * Offline IndexedDB unsaved-edit buffer (EC-001), resilient localStorage wrapper (EC-089),
 * viewport layout clamping (EC-090), and BroadcastChannel multi-tab workspace sync (EC-049).
 */

export interface OfflineEditEntry {
  fileId: string;
  projectId: string;
  content: string;
  baseVersion: number;
  updatedAt: number;
}

const DB_NAME = 'codeorbit-offline-v1';
const STORE_NAME = 'pending_edits';
const memoryFallback = new Map<string, OfflineEditEntry>();
const localStorageFallback = new Map<string, string>();

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'fileId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putOfflineEdit(entry: OfflineEditEntry): Promise<void> {
  memoryFallback.set(entry.fileId, entry);
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteOfflineEdit(fileId: string): Promise<void> {
  memoryFallback.delete(fileId);
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listOfflineEditsForProject(projectId: string): Promise<OfflineEditEntry[]> {
  const db = await openOfflineDb();
  if (!db) {
    return [...memoryFallback.values()]
      .filter((e) => e.projectId === projectId)
      .sort((a, b) => a.updatedAt - b.updatedAt);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const all = (req.result as OfflineEditEntry[]) ?? [];
        resolve(
          all.filter((e) => e.projectId === projectId).sort((a, b) => a.updatedAt - b.updatedAt)
        );
      };
      req.onerror = () =>
        resolve([...memoryFallback.values()].filter((e) => e.projectId === projectId));
    } catch {
      resolve([...memoryFallback.values()].filter((e) => e.projectId === projectId));
    }
  });
}

/**
 * Safe localStorage wrapper with in-memory fallback when storage is disabled or full (EC-089).
 */
export function safeStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return localStorageFallback.get(key) ?? null;
  }
}

export function safeStorageSet(key: string, value: string): void {
  localStorageFallback.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Graceful fallback already persisted in memory
  }
}

/**
 * Clamps persisted panel widths to current viewport so layouts saved on wide monitors
 * never hide panes on smaller screens (EC-090).
 */
export function clampExplorerWidth(widthPx: number, viewportWidth: number): number {
  const maxAllowed = Math.max(200, Math.floor(viewportWidth * 0.4));
  return Math.min(Math.max(180, widthPx), Math.min(420, maxAllowed));
}

export interface WorkspaceSyncMessage {
  type: 'FILE_UPDATED' | 'FILE_DELETED' | 'FILE_CREATED';
  projectId: string;
  fileId: string;
  version?: number;
}

const WORKSPACE_CHANNEL = 'codeorbit:workspace';

export function createWorkspaceChannel(onMessage: (msg: WorkspaceSyncMessage) => void): {
  post: (msg: WorkspaceSyncMessage) => void;
  close: () => void;
} {
  if (typeof BroadcastChannel === 'undefined') {
    return { post: () => {}, close: () => {} };
  }
  const channel = new BroadcastChannel(WORKSPACE_CHANNEL);
  channel.onmessage = (event: MessageEvent<WorkspaceSyncMessage>) => {
    if (event.data && typeof event.data.type === 'string') {
      onMessage(event.data);
    }
  };
  return {
    post: (msg) => channel.postMessage(msg),
    close: () => channel.close()
  };
}
