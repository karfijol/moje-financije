// Pohrana: lokalno u pregledniku + (opcionalno) sinkronizacija s PRIVATNIM GitHub repozitorijem.
// Kao kod aplikacije za pivovaru: kod je u javnom repozitoriju, podaci u privatnom.

const KEY = 'osobne-financije-v1';
const CFG = 'osobne-financije-github';

export const emptyData = () => ({
  version: 1,
  transactions: [],
  rules: [],          // {pattern, category, sign}
  budgets: {},        // kategorija -> mjesečni limit
  plans: [],          // {id, name, amount, due, saved, category, yearly}
  investments: [],    // {id, type, name, invested, value, quantity, unit, date, note}
  reports: [],
  receipts: [],      // skenirani računi s pojedinačnim stavkama
  itemRules: {},     // naučene vrste artikala (naziv -> potkategorija)
  updatedAt: null,
});

export function loadLocal() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.transactions) return { ...emptyData(), ...d }; } catch (e) {}
  return emptyData();
}
export function saveLocal(data) {
  data.updatedAt = new Date().toISOString();
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function getGithubCfg() {
  try { return JSON.parse(localStorage.getItem(CFG)) || null; } catch (e) { return null; }
}
export function setGithubCfg(cfg) {
  if (cfg) localStorage.setItem(CFG, JSON.stringify(cfg)); else localStorage.removeItem(CFG);
}

function toB64(str) {
  const bytes = new TextEncoder().encode(str); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromB64(b64) {
  const bin = atob(b64.replace(/\n/g, '')); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function gh(cfg, path, opts = {}) {
  const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export async function pullGithub(cfg) {
  const f = await gh(cfg, cfg.path || 'financije.json');
  if (!f) return { data: null, sha: null };
  let b64 = f.content;
  // datoteke veće od 1 MB GitHub vraća bez sadržaja – tada se čitaju preko git blob API-ja (do 100 MB)
  if (!b64 || f.encoding === 'none') {
    const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/blobs/${f.sha}`, { headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
    if (!res.ok) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 200)}`);
    b64 = (await res.json()).content;
  }
  return { data: JSON.parse(fromB64(b64)), sha: f.sha };
}

export async function pushGithub(cfg, data, sha) {
  const body = { message: `Ažuriranje podataka ${new Date().toISOString().slice(0, 16)}`, content: toB64(JSON.stringify(data, null, 1)) };
  if (sha) body.sha = sha;
  const r = await gh(cfg, cfg.path || 'financije.json', { method: 'PUT', body: JSON.stringify(body) });
  return r.content.sha;
}

// Mjesečni izvještaji o investicijama koje u privatni repozitorij sprema zakazani zadatak (mapa reports/).
export async function pullReports(cfg) {
  const list = await gh(cfg, 'reports');
  if (!Array.isArray(list)) return [];
  const files = list.filter((f) => f.name.endsWith('.md')).sort((a, b) => b.name.localeCompare(a.name)).slice(0, 24);
  const out = [];
  for (const f of files) {
    const c = await gh(cfg, f.path);
    if (c) out.push({ id: f.name, date: f.name.slice(0, 7), title: f.name.replace(/\.md$/, ''), body: fromB64(c.content) });
  }
  return out;
}
