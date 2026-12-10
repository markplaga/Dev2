// Music files live in the browser's IndexedDB on the TV computer.
export class Library {
  constructor() {
    this.db = new Promise((res, rej) => {
      let req; try { req = indexedDB.open('rubens-tube', 1); } catch (e) { return rej(e); }
      req.onupgradeneeded = () => req.result.createObjectStore('tracks', { keyPath: 'id' });
      req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error);
    });
    this.db.catch(() => {});
    this.mem = new Map();   // fallback when storage is unavailable (private windows, some TV browsers)
  }
  async tx(mode, fn) {
    const db = await this.db;
    return new Promise((res, rej) => { const t = db.transaction('tracks', mode), r = fn(t.objectStore('tracks')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); });
  }
  async list() {
    try { const all = await this.tx('readonly', s => s.getAll()); return (all || []).sort((a, b) => a.added - b.added).map(({ id, name, added }) => ({ id, name, added })); }
    catch (e) { return []; }
  }
  async add(blob, name) {
    const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name, added: Date.now(), blob };
    try { await this.tx('readwrite', s => s.put(rec)); } catch (e) { this.mem.set(rec.id, blob); }
    return { id: rec.id, name, added: rec.added };
  }
  async blob(id) {
    if (this.mem.has(id)) return this.mem.get(id);
    const rec = await this.tx('readonly', s => s.get(id)); return rec && rec.blob;
  }
  async remove(id) { this.mem.delete(id); try { await this.tx('readwrite', s => s.delete(id)); } catch (e) {} }
}
