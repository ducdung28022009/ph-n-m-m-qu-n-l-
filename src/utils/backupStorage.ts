import type { AppData, AudienceLiveState, BackupSnapshot } from '../types/tournament';
import {
  computeDataHash,
  createSnapshotRecord,
  normalizeAppData,
  pruneSnapshots,
} from './tournamentLogic';

export const LOCAL_STORAGE_KEY = 'dnt_karate_datasport_pro';
export const AUDIENCE_STORAGE_KEY = 'dnt_karate_audience_live';
const IDB_NAME = 'dnt_karate_backup_db';
const IDB_VERSION = 1;
const STORE_LIVE = 'live_state';
const STORE_SNAPSHOTS = 'snapshots';
const SYNC_CHANNEL_NAME = 'dnt_karate_sync_channel';

export interface LocalFileBackupHandle {
  name: string;
  writable: {
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  };
}

interface FileSystemWritable {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

export interface FileSystemFileHandleLike {
  name: string;
  createWritable: () => Promise<FileSystemWritable>;
}

function openBackupDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_LIVE)) {
          db.createObjectStore(STORE_LIVE);
        }
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function readLocalStorageState(): AppData | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return normalizeAppData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalStorageState(data: AppData): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Fallback handled by IndexedDB & server disk backup
  }
}

export async function writeIndexedDbLiveState(data: AppData): Promise<void> {
  const db = await openBackupDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LIVE, 'readwrite');
      tx.objectStore(STORE_LIVE).put(data, 'current');
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function readIndexedDbLiveState(): Promise<AppData | null> {
  const db = await openBackupDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LIVE, 'readonly');
      const req = tx.objectStore(STORE_LIVE).get('current');
      req.onsuccess = () => {
        db.close();
        resolve(req.result ? normalizeAppData(req.result) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function listIndexedDbSnapshots(): Promise<BackupSnapshot[]> {
  const db = await openBackupDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const req = tx.objectStore(STORE_SNAPSHOTS).getAll();
      req.onsuccess = () => {
        db.close();
        const items = Array.isArray(req.result) ? (req.result as BackupSnapshot[]) : [];
        resolve(pruneSnapshots(items, 40));
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function saveIndexedDbSnapshot(
  data: AppData,
  reason: string,
  force = false
): Promise<BackupSnapshot | null> {
  const existing = await listIndexedDbSnapshots();
  const nextHash = computeDataHash(data);
  if (!force && existing.length > 0 && existing[0].hash === nextHash) {
    return null;
  }

  const snap = createSnapshotRecord(data, reason, 'local');
  const db = await openBackupDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      store.put(snap);

      // Prune excess snapshots beyond 40
      const updated = pruneSnapshots([snap, ...existing], 40);
      const keepIds = new Set(updated.map((s) => s.id));
      for (const old of existing) {
        if (!keepIds.has(old.id)) {
          store.delete(old.id);
        }
      }

      tx.oncomplete = () => {
        db.close();
        resolve(snap);
      };
      tx.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function getIndexedDbSnapshotById(id: string): Promise<BackupSnapshot | null> {
  const db = await openBackupDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const req = tx.objectStore(STORE_SNAPSHOTS).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as BackupSnapshot) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function saveServerBackup(
  data: AppData,
  reason: string,
  forceSnapshot = false,
  serverBaseUrl = '',
  secretarySync = false
): Promise<{ ok: boolean; data?: AppData; savedAt?: string; snapshotCreated?: boolean }> {
  try {
    const base = serverBaseUrl.replace(/\/+$/, '');
    const res = await fetch(`${base}/api/backup/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data, reason, forceSnapshot, secretarySync }),
    });
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as {
      ok: boolean;
      data?: unknown;
      savedAt?: string;
      snapshotCreated?: boolean;
    };
    return {
      ok: json.ok,
      data: json.data ? normalizeAppData(json.data) : undefined,
      savedAt: json.savedAt,
      snapshotCreated: json.snapshotCreated,
    };
  } catch {
    return { ok: false };
  }
}

export function sendBeaconBackup(data: AppData): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob(
        [JSON.stringify({ data, reason: 'Tự động lưu khi rời trang', forceSnapshot: false })],
        { type: 'text/plain' }
      );
      navigator.sendBeacon('/api/backup/save', blob);
    }
  } catch {
    // Best-effort beacon on unload
  }
}

export async function fetchServerLatestBackup(serverBaseUrl = ''): Promise<{
  data: AppData | null;
  lastSavedAt: string | null;
}> {
  try {
    const base = serverBaseUrl.replace(/\/+$/, '');
    const res = await fetch(`${base}/api/backup/latest`);
    if (!res.ok) return { data: null, lastSavedAt: null };
    const json = (await res.json()) as { data?: unknown; lastSavedAt?: string | null };
    return {
      data: json.data ? normalizeAppData(json.data) : null,
      lastSavedAt: json.lastSavedAt || null,
    };
  } catch {
    return { data: null, lastSavedAt: null };
  }
}

export function downloadSourceCodeZip(serverBaseUrl = ''): void {
  const base = serverBaseUrl.replace(/\/+$/, '');
  const a = document.createElement('a');
  a.href = `${base}/api/download-source`;
  a.download = 'DNT_Karate_Datasport_Source.zip';
  a.click();
}

export async function fetchServerSnapshots(): Promise<BackupSnapshot[]> {
  try {
    const res = await fetch('/api/backup/snapshots');
    if (!res.ok) return [];
    const json = (await res.json()) as { snapshots?: BackupSnapshot[] };
    return Array.isArray(json.snapshots) ? json.snapshots : [];
  } catch {
    return [];
  }
}

export async function fetchServerSnapshotById(id: string): Promise<BackupSnapshot | null> {
  try {
    const res = await fetch(`/api/backup/snapshots/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { snapshot?: BackupSnapshot };
    return json.snapshot || null;
  } catch {
    return null;
  }
}

export async function restoreServerSnapshotById(id: string): Promise<AppData | null> {
  try {
    const res = await fetch(`/api/backup/restore/${encodeURIComponent(id)}`, {
      method: 'POST',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; data?: unknown };
    return json.ok && json.data ? normalizeAppData(json.data) : null;
  } catch {
    return null;
  }
}

export function supportsFileSystemAccess(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function'
  );
}

export async function pickLocalBackupFile(
  suggestedName: string
): Promise<FileSystemFileHandleLike | null> {
  if (!supportsFileSystemAccess()) return null;
  try {
    const picker = (
      window as unknown as {
        showSaveFilePicker: (opts: unknown) => Promise<FileSystemFileHandleLike>;
      }
    ).showSaveFilePicker;
    const handle = await picker({
      suggestedName,
      types: [
        {
          description: 'JSON Backup File',
          accept: { 'application/json': ['.json'] },
        },
      ],
    });
    return handle;
  } catch {
    return null;
  }
}

export async function writeToLinkedFile(
  handle: FileSystemFileHandleLike,
  data: AppData
): Promise<boolean> {
  try {
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(data, null, 2));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export function publishAudienceState(state: AudienceLiveState): void {
  try {
    localStorage.setItem(AUDIENCE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage error
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage({ type: 'AUDIENCE_UPDATE', payload: state });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel error
  }
}

export function readAudienceState(): AudienceLiveState | null {
  try {
    const raw = localStorage.getItem(AUDIENCE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AudienceLiveState) : null;
  } catch {
    return null;
  }
}

export function subscribeAudienceState(
  onUpdate: (state: AudienceLiveState) => void
): () => void {
  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev.data?.type === 'AUDIENCE_UPDATE' && ev.data.payload) {
          onUpdate(ev.data.payload as AudienceLiveState);
        }
      };
    }
  } catch {
    // Ignore
  }

  const onStorage = (ev: StorageEvent) => {
    if (ev.key === AUDIENCE_STORAGE_KEY && ev.newValue) {
      try {
        onUpdate(JSON.parse(ev.newValue) as AudienceLiveState);
      } catch {
        // Ignore
      }
    }
  };

  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('storage', onStorage);
    if (ch) ch.close();
  };
}
