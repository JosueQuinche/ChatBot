// Guarda las imágenes generadas en IndexedDB del navegador (el historial del chat en
// localStorage no tiene espacio para imágenes). Si IndexedDB no está disponible, se
// conservan solo en memoria durante la sesión.
const memory = new Map<string, string>();
const DB = "aria-images";

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("img");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putImage(id: string, dataUrl: string) {
  memory.set(id, dataUrl);
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction("img", "readwrite");
    tx.objectStore("img").put(dataUrl, id);
    tx.oncomplete = tx.onerror = () => resolve();
  });
}

export async function getImage(id: string): Promise<string | null> {
  if (memory.has(id)) return memory.get(id)!;
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const r = db.transaction("img").objectStore("img").get(id);
    r.onsuccess = () => {
      if (r.result) memory.set(id, r.result);
      resolve(r.result || null);
    };
    r.onerror = () => resolve(null);
  });
}
