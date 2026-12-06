// Automatska dnevna sigurnosna kopija u mapu na računalu (npr. D:\Budget).
// Radi u Chromeu i Edgeu na računalu (File System Access API). Mapa se odabere jednom,
// a aplikacija svaki dan kad je otvorena spremi datoteku financije-GGGG-MM-DD.json
// u podmapu „Sigurnosne kopije”. Tijekom dana ista se datoteka osvježava nakon izmjena.
// Čuva se zadnjih KEEP dnevnih kopija.

const DB = 'moje-financije-kopije', STORE = 'h', KEY = 'mapa';
const META = 'osobne-financije-kopija';
const SUB = 'Sigurnosne kopije';
const KEEP = 60;          // dnevnih kopija podataka
const KEEP_APP = 10;      // verzija aplikacije

// Postavke s ovog uređaja koje idu u kopiju. Tajni ključevi (GitHub token, Claude API ključ) se NE spremaju.
export function devicePrefs() {
  const out = {};
  try { out.tema = localStorage.getItem('osobne-financije-tema') || 'auto'; out.stil = localStorage.getItem('osobne-financije-stil') || 'minimal'; } catch (e) {}
  try { const g = JSON.parse(localStorage.getItem('osobne-financije-github')); if (g) out.github = { owner: g.owner, repo: g.repo, path: g.path }; } catch (e) {}
  return out;
}
export function restorePrefs(p) {
  if (!p) return;
  if (p.tema) localStorage.setItem('osobne-financije-tema', p.tema);
  if (p.stil) localStorage.setItem('osobne-financije-stil', p.stil);
}

export const backupSupported = () => typeof window.showDirectoryPicker === 'function';

function idb(mode, fn) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction(STORE, mode); const st = tx.objectStore(STORE);
      const q = fn(st); tx.oncomplete = () => res(q?.result); tx.onerror = () => rej(tx.error);
    };
  });
}
const getHandle = () => idb('readonly', (s) => s.get(KEY)).catch(() => null);
const setHandle = (h) => idb('readwrite', (s) => s.put(h, KEY));
const delHandle = () => idb('readwrite', (s) => s.delete(KEY));

export function backupMeta() { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch (e) { return {}; } }
function setMeta(m) { localStorage.setItem(META, JSON.stringify({ ...backupMeta(), ...m })); }

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function permission(h, ask) {
  if (!h.queryPermission) return 'granted';
  let p = await h.queryPermission({ mode: 'readwrite' });
  if (p !== 'granted' && ask) p = await h.requestPermission({ mode: 'readwrite' });
  return p;
}

// Korisnik odabire mapu (mora biti klik).
export async function chooseFolder() {
  const h = await window.showDirectoryPicker({ id: 'moje-financije-kopija', mode: 'readwrite', startIn: 'documents' });
  await setHandle(h); setMeta({ folder: h.name, enabled: true });
  return h;
}
export async function disableBackup() { await delHandle(); setMeta({ enabled: false, folder: '' }); }

// Zapiše današnju kopiju. ask=true smije tražiti dopuštenje (samo nakon klika).
// Vraća {ok, reason, file}.
let appVersion = '';
export async function writeBackup(data, { ask = false, version = '', files = null } = {}) {
  appVersion = version;
  const h = await getHandle();
  if (!h) return { ok: false, reason: 'nema-mape' };
  if ((await permission(h, ask)) !== 'granted') return { ok: false, reason: 'dopustenje' };
  const dir = await h.getDirectoryHandle(SUB, { create: true });
  const name = `financije-${today()}.json`;
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify({ ...data, _kopija: { spremljeno: new Date().toISOString(), verzija: appVersion, postavke: devicePrefs() } }, null, 1));
  await w.close();
  setMeta({ last: new Date().toISOString(), lastFile: name, folder: h.name, enabled: true });
  // Brisanje starih kopija (zadržava zadnjih KEEP).
  try {
    const names = [];
    for await (const [n, e] of dir.entries()) if (e.kind === 'file' && /^financije-\d{4}-\d{2}-\d{2}\.json$/.test(n)) names.push(n);
    names.sort().reverse().slice(KEEP).forEach((n) => dir.removeEntry(n).catch(() => {}));
  } catch (e) {}
  let app = null;
  if (files && version) app = await writeAppCopy(dir, version, files).catch((e) => ({ ok: false, error: e.message }));
  return { ok: true, file: name, app };
}

// Kopija same aplikacije (svih datoteka) u podmapu „aplikacija-vX.Y.Z”. Sprema se jednom po verziji.
async function writeAppCopy(dir, version, files) {
  const folder = `aplikacija-v${version}`;
  const m = backupMeta();
  if (m.appSaved === version) {
    try { await dir.getDirectoryHandle(folder); return { ok: true, skipped: true, folder }; } catch (e) { /* mapa obrisana – spremi ponovno */ }
  }
  const tmp = await dir.getDirectoryHandle(folder, { create: true });
  const put = async (rel, body) => {
    const parts = rel.split('/'); let d = tmp;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
    await w.write(body); await w.close();
  };
  let n = 0; const missing = [];
  for (const rel of files) {
    let res = null;
    try { res = await fetch(rel, { cache: 'no-cache' }); } catch (e) {}
    if (!res || !res.ok) { missing.push(rel); continue; }
    await put(rel, await res.blob()); n++;
  }
  await put('.nojekyll', ''); n++; // prazna datoteka potrebna za GitHub Pages (preglednik je ne može preuzeti)
  if (n < 5) throw new Error('aplikacija nije dostupna s poslužitelja');
  setMeta({ appSaved: version, appFolder: folder, appSavedAt: new Date().toISOString() });
  try {
    const vers = [];
    for await (const [nm, e] of dir.entries()) if (e.kind === 'directory' && /^aplikacija-v[\d.]+$/.test(nm)) vers.push(nm);
    const key = (s) => s.replace('aplikacija-v', '').split('.').map((x) => x.padStart(4, '0')).join('.');
    vers.sort((a, b) => (key(a) < key(b) ? 1 : -1)).slice(KEEP_APP).forEach((nm) => dir.removeEntry(nm, { recursive: true }).catch(() => {}));
  } catch (e) {}
  return { ok: true, folder, count: n, missing };
}

export const backedUpToday = () => (backupMeta().last || '').slice(0, 10) === today() || (backupMeta().lastFile || '').includes(today());
export const hasFolder = async () => !!(await getHandle());
export { SUB as BACKUP_SUBFOLDER, KEEP as BACKUP_KEEP };
