import {API, getToken, hasApi} from '@/lib/api';
// Document files live in IndexedDB on this device; their details live in the account store.
const DB = 'fleet-files';
const STORE = 'files';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(request?.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export const saveFile = (id, blob) => run('readwrite', store => store.put(blob, id));
export const loadFile = id => run('readonly', store => store.get(id));
export const deleteFile = id => run('readwrite', store => store.delete(id));

// Optional cloud backup (Account → Back up documents). Needs the Fleet server and a sign-in.

const authed = () => hasApi && Boolean(getToken());
const headers = extra => ({Authorization: `Bearer ${getToken()}`, ...extra});

export async function backupFile(id, blob) {
  if (!authed() || !blob) return false;
  try {
    const response = await fetch(`${API}/documents/${encodeURIComponent(id)}`, {method: 'PUT', headers: headers({'Content-Type': blob.type || 'application/octet-stream'}), body: blob});
    return response.ok;
  } catch {
    return false;
  }
}

export async function removeBackup(id) {
  if (!authed()) return;
  try { await fetch(`${API}/documents/${encodeURIComponent(id)}`, {method: 'DELETE', headers: headers()}); } catch { /* best effort */ }
}

// The file from this phone, or from the backup (then kept on this phone again).
export async function loadOrRestore(id) {
  const local = await loadFile(id).catch(() => null);
  if (local || !authed()) return local;
  try {
    const response = await fetch(`${API}/documents/${encodeURIComponent(id)}`, {headers: headers()});
    if (!response.ok) return null;
    const blob = await response.blob();
    await saveFile(id, blob).catch(() => {});
    return blob;
  } catch {
    return null;
  }
}

// Uploads every document that's on this phone. Resolves how many were backed up.
export async function backupAll(documents) {
  let done = 0;
  for (const doc of documents || []) {
    const blob = await loadFile(doc.id).catch(() => null);
    if (blob && await backupFile(doc.id, blob)) done += 1;
  }
  return done;
}
