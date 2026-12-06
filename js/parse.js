// Čitanje bankovnih izvoda: PBZ tekući račun (PDF), PBZ kreditna kartica (PDF), Revolut (CSV), opći CSV.

const AMT = /([+-])\s*([\d.]+,\d{2})\s*(EUR|HRK)\s*$/;
const DATE = /^(\d{2})\.(\d{2})\.(\d{4})\.\s*/;
const SKIP = /^(\d+\s*\/\s*\d+|DATUM VRSTA.*|IZDANO IZVR.*|TRANSAKCIJSKI RA.*|OD DO|HR\d{19}|\d{2}\.\d{2}\.\d{4} \d{2}\.\d{2}\.\d{4}|Transakcije kreditne.*)$/;
// Retci koji su nastavak opisa prethodne transakcije (PDF ih centrira oko retka s iznosom).
const POST = /^(kanala.*|štednju broj.*|#WithSave štednju.*|na #WithSave.*|broj \d+|\d{8,}|BANKARSTVO\]|kartice|bez kartice|isplata bez kartice|1944672|račun u drugoj banci.*|drugoj banci u RH.*|pravne osobe u Banci|\d, \d%|[\d.]+,\d\d \(\d+\)|[\w ]*\]$)/;
const num = (s) => parseFloat(s.replace(/\./g, '').replace(',', '.'));
const iso = (d, m, y) => `${y}-${m}-${d}`;

export function detectPbz(lines) {
  const head = lines.slice(0, 8).join(' ');
  if (/Transakcije kreditne kartice/i.test(head) || lines.some((l) => /^IZDANO IZVRŠENO/.test(l))) return 'card';
  if (/TRANSAKCIJSKI RA/i.test(head) || lines.some((l) => /^DATUM VRSTA TRANSAKCIJE/.test(l))) return 'account';
  return null;
}

export function parsePbzAccount(lines) {
  const rows = []; let pending = [];
  for (const raw of lines) {
    const l = raw.trim();
    if (!l || SKIP.test(l)) continue;
    const m = l.match(AMT), d = l.match(DATE);
    if (m && d) {
      const body = l.slice(d[0].length, m.index).trim();
      let amt = num(m[2]) * (m[1] === '+' ? 1 : -1);
      if (m[3] === 'HRK') amt = Math.round((amt / 7.5345) * 100) / 100;
      rows.push({ date: iso(d[1], d[2], d[3]), pre: pending.join(' '), body, post: '', amount: amt });
      pending = [];
    } else if (rows.length && !pending.length && POST.test(l)) {
      rows[rows.length - 1].post = (rows[rows.length - 1].post + ' ' + l).trim();
    } else pending.push(l);
  }
  return rows.map((r) => ({ date: r.date, amount: r.amount, desc: [r.pre, r.body, r.post].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(), source: 'Tekući račun' }));
}

export function parsePbzCard(lines) {
  const out = [];
  for (const raw of lines) {
    const l = raw.trim();
    if (!l || SKIP.test(l)) continue;
    const m = l.match(AMT), d = l.match(DATE);
    if (!(m && d)) continue;
    let body = l.slice(d[0].length, m.index).trim().replace(/^\d{2}\.\d{2}\.\d{4}\.\s*/, '');
    const pendingTx = /\s*u tijeku$/.test(body);
    body = body.replace(/\s*u tijeku$/, '');
    const amt = num(m[2]) * (m[1] === '+' ? 1 : -1);
    // Uplate na karticu (otplata s tekućeg računa) su prijenos.
    out.push({ date: iso(d[1], d[2], d[3]), amount: amt, desc: body, source: 'Kreditna kartica', pending: pendingTx, forceTransfer: amt > 0 && /PRIMLJENA UPLATA|UPLATA/i.test(body) });
  }
  return out;
}

// --- CSV ---
function splitCsv(text) {
  const first = text.split(/\r?\n/)[0];
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : (first.includes('\t') ? '\t' : ',');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); if (row.some((x) => x.trim())) rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}
function parseDate(s) {
  s = s.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
function parseNum(s) {
  s = String(s).trim().replace(/\s|EUR|€/g, '');
  if (/^-?[\d.]+,\d+$/.test(s)) return num(s);
  return parseFloat(s.replace(/,/g, ''));
}

export function parseCsv(text) {
  const rows = splitCsv(text.replace(/^﻿/, ''));
  if (rows.length < 2) return { kind: null, rows: [] };
  const h = rows[0].map((x) => x.trim().toLowerCase());
  const idx = (...names) => h.findIndex((x) => names.some((n) => x === n || x.includes(n)));
  // Revolut: Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance
  if (h.includes('started date') && h.includes('description') && h.includes('amount')) {
    const iT = idx('type'), iD = idx('completed date'), iS = idx('started date'), iDesc = idx('description'), iA = idx('amount'), iF = idx('fee'), iSt = idx('state');
    const out = [];
    for (const r of rows.slice(1)) {
      if (iSt >= 0 && /REVERTED|DECLINED|FAILED/i.test(r[iSt] || '')) continue;
      const date = parseDate(r[iD] || r[iS] || ''); if (!date) continue;
      const amt = parseNum(r[iA]) - (iF >= 0 ? parseNum(r[iF] || '0') || 0 : 0);
      const type = (r[iT] || '').toUpperCase();
      out.push({ date, amount: Math.round(amt * 100) / 100, desc: (r[iDesc] || '').trim(), source: 'Revolut', forceTransfer: /TOPUP|TOP-UP|EXCHANGE/.test(type) });
    }
    return { kind: 'revolut', rows: out };
  }
  const iDate = idx('datum', 'date'), iDesc = idx('opis', 'description', 'primatelj', 'naziv'), iAmt = idx('iznos', 'amount');
  const iOut = idx('isplata', 'odljev', 'duguje', 'debit'), iIn = idx('uplata', 'priljev', 'potražuje', 'credit');
  if (iDate < 0 || iDesc < 0 || (iAmt < 0 && (iOut < 0 || iIn < 0))) return { kind: null, rows: [], header: rows[0] };
  const out = [];
  for (const r of rows.slice(1)) {
    const date = parseDate(r[iDate] || ''); if (!date) continue;
    let amt = iAmt >= 0 ? parseNum(r[iAmt]) : (parseNum(r[iIn] || '0') || 0) - (parseNum(r[iOut] || '0') || 0);
    if (!isFinite(amt) || amt === 0) continue;
    out.push({ date, amount: Math.round(amt * 100) / 100, desc: (r[iDesc] || '').trim(), source: 'CSV uvoz' });
  }
  return { kind: 'csv', rows: out };
}
