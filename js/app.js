import { versionLabel, checkForUpdate, APP_VERSION } from './version.js';
import * as pdfjs from '../vendor/pdf.min.mjs';
import { pdfLines } from './pdflines.js';
import { detectPbz, parsePbzAccount, parsePbzCard, parseCsv } from './parse.js';
import { EXPENSE_CATS, INCOME_CATS, TRANSFER_CAT, ALL_CATS, catColor, catIcon, categorize, merchantOf } from './categories.js';
import { ocrReceipt, itemKeyNorm, parseReceiptText } from './ocr.js';
import { installFeatures } from './features.js';
import { installMeters } from './meters.js';
import { ICON_PATHS, watchIcons } from './icons.js';
watchIcons();
import { backupSupported, chooseFolder, disableBackup, writeBackup as writeBackupRaw, backupMeta, backedUpToday, hasFolder, restorePrefs, BACKUP_SUBFOLDER, BACKUP_KEEP } from './backup.js';
import { APP_FILES } from './files.js';
const writeBackup = (d, o = {}) => writeBackupRaw(d, { ...o, version: APP_VERSION, files: APP_FILES });
import { getClaudeCfg, setClaudeCfg, prepareImage, readReceipt, testKey, ITEM_SUBCATS } from './receipts.js';
import { loadLocal, saveLocal, emptyData, getGithubCfg, setGithubCfg, pullGithub, pushGithub, pullReports } from './store.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;

// ---------- stanje ----------
let data = loadLocal();
let ghSha = null;
let pushTimer = null;
const MONTHS = ['Siječanj', 'Veljača', 'Ožujak', 'Travanj', 'Svibanj', 'Lipanj', 'Srpanj', 'Kolovoz', 'Rujan', 'Listopad', 'Studeni', 'Prosinac'];
const MSHORT = ['sij', 'velj', 'ožu', 'tra', 'svi', 'lip', 'srp', 'kol', 'ruj', 'lis', 'stu', 'pro'];
const COVER_SRC = { card: 'Kreditna kartica', revolut: 'Revolut' };
const COVER_LABEL = { card: 'Kreditna kartica – bez detalja', revolut: 'Revolut – bez detalja' };
const INV_TYPES = ['Zlato', 'Trezorski zapisi', 'Državne obveznice', 'ETF / fondovi', '3. mirovinski stup', 'Štednja / depozit', 'Dionice', 'Ostalo'];
const INV_COLORS = ['#f5b544', '#7c9cff', '#60a5fa', '#34d399', '#a78bfa', '#22d3ee', '#fb7185', '#94a3b8'];
let curMonth = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
let view = 'pregled';
let txDay = null; // filtar transakcija po danu (iz kalendara potrošnje)
let FX = null; // dodatne mogućnosti (features.js)
let MT = null;
let txLimit = 150;
const charts = {};

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const eur = (v, d = 0) => new Intl.NumberFormat('hr-HR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v) + ' €';
const eur2 = (v) => eur(v, 2);
const pct = (v) => new Intl.NumberFormat('hr-HR', { maximumFractionDigits: 1 }).format(v) + ' %';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const ym = (date) => date.slice(0, 7);
const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
const mLabel = (m) => `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
const mShort = (m) => `${MSHORT[+m.slice(5) - 1]} ${m.slice(2, 4)}`;
const fmtDate = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}.`;

let bkTimer;
function save() {
  saveLocal(data);
  if (backupSupported()) { clearTimeout(bkTimer); bkTimer = setTimeout(() => autoBackup(), 8000); }
  const cfg = getGithubCfg();
  if (cfg) { clearTimeout(pushTimer); pushTimer = setTimeout(() => syncPush(true), 2500); }
}
function toast(html, ms = 4000) {
  const t = $('#toast'); t.innerHTML = html; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), ms);
  return t;
}

// ---------- izračuni ----------
function coverageMonths() {
  const cov = { card: new Set(), revolut: new Set() };
  for (const t of data.transactions) {
    if (t.source === 'Kreditna kartica') cov.card.add(ym(t.date));
    if (t.source === 'Revolut') cov.revolut.add(ym(t.date));
  }
  return cov;
}
// Vraća transakcije koje se broje kao prihod/rashod, s efektivnom kategorijom.
function effective(txs, cov) {
  const out = [];
  for (const t of txs) {
    if (t.category !== TRANSFER_CAT) {
      if (t.split && t.split.length && t.amount < 0) for (const s of t.split) out.push({ ...t, amount: s.amount, ecat: s.category });
      else out.push({ ...t, ecat: t.category });
      continue;
    }
    if (t.covered && t.amount < 0) {
      const m = ym(t.date), src = cov[t.covered];
      if (!src.has(m) && !src.has(addMonths(m, -1))) out.push({ ...t, ecat: COVER_LABEL[t.covered] });
    }
  }
  return out;
}
function monthTx(m) { return data.transactions.filter((t) => t.date.startsWith(m)); }
function monthStats(m, cov) {
  const eff = effective(monthTx(m), cov);
  const inc = eff.filter((t) => t.amount > 0), exp = eff.filter((t) => t.amount < 0);
  const income = inc.reduce((s, t) => s + t.amount, 0), expense = -exp.reduce((s, t) => s + t.amount, 0);
  const byCat = {}, byInc = {}, byMerchant = {};
  for (const t of exp) { byCat[t.ecat] = (byCat[t.ecat] || 0) - t.amount; const mm = merchantOf(t.desc); byMerchant[mm] = (byMerchant[mm] || 0) - t.amount; }
  for (const t of inc) byInc[t.ecat] = (byInc[t.ecat] || 0) + t.amount;
  // Račun plaćen gotovinom pokazuje na što je otišla podignuta gotovina: ne broji se dvaput.
  let expenseAdj = expense;
  const cashRec = -exp.filter((t) => t.cashReceipt).reduce((s, t) => s + t.amount, 0);
  if (cashRec > 0 && byCat['Gotovina']) {
    const adj = Math.min(cashRec, byCat['Gotovina']);
    byCat['Gotovina'] -= adj; if (byCat['Gotovina'] < 0.01) delete byCat['Gotovina'];
    if (byMerchant['Bankomat']) byMerchant['Bankomat'] = Math.max(0, byMerchant['Bankomat'] - adj);
    expenseAdj -= adj;
  }
  return { income, expense: expenseAdj, net: income - expenseAdj, byCat, byInc, byMerchant, count: eff.length };
}
function lastMonths(n, end = curMonth) { return Array.from({ length: n }, (_, i) => addMonths(end, i - n + 1)); }

// ---------- navigacija ----------
function go(v) {
  view = v;
  $$('#nav a, #bnav a').forEach((a) => a.classList.toggle('active', a.dataset.view === v));
  $$('.view').forEach((s) => (s.hidden = s.id !== 'v-' + v));
  $('.month-pick').style.visibility = ['pregled', 'transakcije', 'planiranje', 'racuni'].includes(v) ? 'visible' : 'hidden';
  const vEl = document.getElementById('v-' + v); if (vEl) { vEl.classList.remove('fade-in'); void vEl.offsetWidth; vEl.classList.add('fade-in'); }
  render();
  window.scrollTo({ top: 0 });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-view],[data-go]');
  if (a) { e.preventDefault(); go(a.dataset.view || a.dataset.go); }
});
$('#mPrev').onclick = () => { curMonth = addMonths(curMonth, -1); txLimit = 150; render(); };
$('#mNext').onclick = () => { curMonth = addMonths(curMonth, 1); txLimit = 150; render(); };

function render() {
  $('#mLabel').textContent = mLabel(curMonth);
  if (view === 'pregled') renderDashboard();
  if (view === 'transakcije') renderTx();
  if (view === 'racuni') renderReceipts();
  if (view === 'uvoz') renderCoverage();
  if (view === 'planiranje') renderPlanning();
  if (view === 'investicije') renderInvest();
  if (view === 'postavke') renderSettings();
  if (FX) FX.afterRender(view);
  if (MT) { if (view === 'brojila') MT.render(); if (view === 'danas') MT.todayCard(); }
}

// ---------- Chart.js zajedničke postavke ----------
const cv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function applyChartTheme() {
  const cs = getComputedStyle(document.documentElement);
  Chart.defaults.color = cs.getPropertyValue('--muted').trim() || '#8e9bbd';
  Chart.defaults.borderColor = cs.getPropertyValue('--grid').trim() || 'rgba(38,48,79,.6)';
  Chart.defaults.plugins.tooltip.backgroundColor = cs.getPropertyValue('--panel2').trim() || '#1a2340';
  Chart.defaults.plugins.tooltip.borderColor = cs.getPropertyValue('--line').trim() || '#26304f';
  Chart.defaults.plugins.tooltip.titleColor = cs.getPropertyValue('--fg').trim() || '#fff';
  Chart.defaults.plugins.tooltip.bodyColor = cs.getPropertyValue('--fg').trim() || '#fff';
  Chart.defaults.font.family = cs.getPropertyValue('--font').trim() || Chart.defaults.font.family;
}
applyChartTheme();
Chart.defaults.font.family = cv('--font') || getComputedStyle(document.documentElement).fontFamily;
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.padding = 10;
Chart.defaults.animation.duration = 450;
function chart(id, cfg) { if (charts[id]) charts[id].destroy(); charts[id] = new Chart(document.getElementById(id), cfg); return charts[id]; }
const tickEur = (v) => new Intl.NumberFormat('hr-HR', { notation: Math.abs(v) >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(v) + ' €';

// ---------- PREGLED ----------
function renderDashboard() {
  const cov = coverageMonths();
  $('#emptyHint').hidden = data.transactions.length > 0;
  const s = monthStats(curMonth, cov), prev = monthStats(addMonths(curMonth, -1), cov);
  const avgMonths = lastMonths(12, addMonths(curMonth, -1)).map((m) => monthStats(m, cov)).filter((x) => x.count);
  const avg = (k) => avgMonths.length ? avgMonths.reduce((a, x) => a + x[k], 0) / avgMonths.length : 0;
  const rate = s.income > 0 ? (s.net / s.income) * 100 : 0;
  const delta = (cur, p, goodUp) => {
    if (!p) return '<span class="muted">nema usporedbe</span>';
    const d = ((cur - p) / Math.abs(p)) * 100, good = goodUp ? d >= 0 : d <= 0;
    return `<span class="${good ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${pct(Math.abs(d))}</span> u odnosu na prošli mjesec`;
  };
  $('#kpis').innerHTML = `
    <div class="kpi" style="--glow:rgba(52,211,153,.15)"><div class="l">Prihodi</div><div class="v">${eur(s.income)}</div><div class="d">${delta(s.income, prev.income, true)}</div></div>
    <div class="kpi" style="--glow:rgba(248,113,113,.15)"><div class="l">Rashodi</div><div class="v">${eur(s.expense)}</div><div class="d">${delta(s.expense, prev.expense, false)}</div></div>
    <div class="kpi" style="--glow:${s.net >= 0 ? 'rgba(52,211,153,.18)' : 'rgba(248,113,113,.18)'}"><div class="l">${s.net >= 0 ? 'Višak' : 'Manjak'} u mjesecu</div><div class="v ${s.net >= 0 ? 'up' : 'down'}">${s.net >= 0 ? '+' : ''}${eur(s.net)}</div><div class="d">prosjek 12 mj: ${eur(avg('net'))}</div></div>
    <div class="kpi" style="--glow:rgba(245,181,68,.15)"><div class="l">Stopa štednje</div><div class="v">${s.income ? pct(rate) : '—'}</div><div class="d">cilj: 15 % ili više</div></div>`;

  // uvidi
  const ins = [];
  const cats = Object.entries(s.byCat).sort((a, b) => b[1] - a[1]);
  if (s.count) {
    if (s.net < 0) ins.push(['bad', `Rashodi su veći od prihoda za <b>${eur(-s.net)}</b>. Razlika se pokriva minusom ili ušteđevinom.`]);
    else if (s.income) ins.push([rate >= 15 ? 'good' : '', `Ostalo vam je <b>${eur(s.net)}</b> (${pct(rate)} prihoda).${rate < 10 ? ' Pokušajte doći na barem 10–15 %.' : ''}`]);
    if (cats[0]) ins.push(['', `Najviše novca otišlo je na <b>${esc(cats[0][0])}</b>: ${eur(cats[0][1])} (${pct((cats[0][1] / s.expense) * 100)} rashoda).`]);
    // kategorija najviše iznad prosjeka
    const prior = lastMonths(6, addMonths(curMonth, -1)).map((m) => monthStats(m, cov)).filter((x) => x.count);
    if (prior.length >= 3) {
      let best = null;
      for (const [c, v] of cats) {
        const a = prior.reduce((x, p) => x + (p.byCat[c] || 0), 0) / prior.length;
        if (a > 30 && v - a > 60 && (!best || v - a > best[2])) best = [c, a, v - a];
      }
      if (best) ins.push(['bad', `<b>${esc(best[0])}</b> je ${eur(best[2])} iznad prosjeka zadnjih 6 mjeseci (${eur(best[1])}).`]);
    }
    const unc = (s.byCat['Gotovina'] || 0) + (s.byCat[COVER_LABEL.revolut] || 0) + (s.byCat[COVER_LABEL.card] || 0);
    if (unc > s.expense * 0.15) ins.push(['', `${eur(unc)} rashoda je bez detalja (gotovina, Revolut ili kartica bez učitanog izvoda). Učitajte izvode ili upišite ručno da vidite kamo ide.`]);
  }
  $('#insights').innerHTML = ins.map(([c, t]) => `<div class="insight ${c}">${t}</div>`).join('');

  // trend
  const ms = lastMonths(12);
  const st = ms.map((m) => monthStats(m, cov));
  chart('chTrend', {
    data: {
      labels: ms.map(mShort),
      datasets: [
        { type: 'bar', label: 'Prihodi', data: st.map((x) => x.income), backgroundColor: cv('--good') + 'c0', borderRadius: 6, order: 2 },
        { type: 'bar', label: 'Rashodi', data: st.map((x) => x.expense), backgroundColor: cv('--bad') + 'c0', borderRadius: 6, order: 2 },
        { type: 'line', label: 'Saldo', data: st.map((x) => x.net), borderColor: cv('--accent'), backgroundColor: cv('--accent'), tension: 0, pointRadius: 3, order: 1 },
      ],
    },
    options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { y: { ticks: { callback: tickEur } }, x: { grid: { display: false } } },
      plugins: { legend: { labels: { boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${eur(c.raw)}` } } } },
  });

  // donut
  $('#donutSub').textContent = s.expense ? eur(s.expense) : '';
  chart('chDonut', {
    type: 'doughnut',
    data: { labels: cats.map((c) => c[0]), datasets: [{ data: cats.map((c) => c[1]), backgroundColor: cats.map((c) => catColor(c[0])), borderColor: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(), borderWidth: 2 }] },
    options: { maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.label}: ${eur(c.raw)} (${pct((c.raw / s.expense) * 100)})` } } } },
  });
  $('#catList').innerHTML = cats.length ? cats.map(([c, v]) => `<li><i style="background:${catColor(c)}"></i>${catIcon(c)} ${esc(c)}<span class="amt">${eur(v)}</span><span class="pct">${pct((v / s.expense) * 100)}</span></li>`).join('') : '<li class="empty">Nema rashoda u ovom mjesecu.</li>';

  // izvori prihoda
  const incCats = INCOME_CATS.map((c) => c.id);
  chart('chIncome', {
    type: 'bar',
    data: { labels: ms.map(mShort), datasets: incCats.map((c) => ({ label: c, data: st.map((x) => x.byInc[c] || 0), backgroundColor: catColor(c), borderRadius: 4 })).filter((d) => d.data.some((v) => v)) },
    options: { maintainAspectRatio: false, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: tickEur } } },
      plugins: { legend: { labels: { boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${eur(c.raw)}` } } } },
  });

  // trgovci
  const mer = Object.entries(s.byMerchant).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const mx = mer[0]?.[1] || 1;
  $('#topMerchants').innerHTML = mer.length ? mer.map(([n, v]) => `<div class="bar-row"><span class="name">${esc(n)}</span><div class="track"><div class="fill" style="width:${(v / mx) * 100}%"></div></div><span class="val">${eur(v)}</span></div>`).join('') : '<div class="empty">Nema podataka.</div>';

  // budžeti
  const bud = Object.entries(data.budgets).filter(([, v]) => v > 0);
  $('#budgetBars').innerHTML = bud.length ? bud.map(([c, lim]) => {
    const v = s.byCat[c] || 0, p = (v / lim) * 100;
    return `<div class="budget-row"><div class="top"><span>${catIcon(c)} ${esc(c)}</span><span>${eur(v)} / ${eur(lim)}</span></div><div class="track"><div class="fill ${p > 100 ? 'over' : p > 85 ? 'warn' : ''}" style="width:${Math.min(100, p)}%"></div></div></div>`;
  }).join('') : '<div class="empty">Još nema postavljenih budžeta. Postavite mjesečne limite u odjeljku <a data-go="planiranje">Planiranje</a>.</div>';

  // nadolazeće
  const today = new Date().toISOString().slice(0, 10);
  const up = data.plans.filter((p) => p.due >= today).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 5);
  if (FX) FX.dashboard(s, cov);
  $('#upcoming').innerHTML = up.length ? up.map((p) => `<div class="up-item"><span>${esc(p.name)}<br><small class="muted">${fmtDate(p.due)} · ušteđeno ${eur(p.saved || 0)}</small></span><b>${p.amount ? eur(p.amount) : '<span class="muted">upiši iznos</span>'}</b></div>`).join('') : '<div class="empty">Nema planiranih troškova.</div>';
}

// ---------- TRANSAKCIJE ----------
function catOptions(sel, amount) {
  const groups = amount > 0 ? [['Prihodi', INCOME_CATS], ['Ostalo', [{ id: TRANSFER_CAT }]]] : [['Rashodi', EXPENSE_CATS], ['Ostalo', [{ id: TRANSFER_CAT }]]];
  return groups.map(([g, list]) => `<optgroup label="${g}">${list.map((c) => `<option ${c.id === sel ? 'selected' : ''}>${esc(c.id)}</option>`).join('')}</optgroup>`).join('');
}
function fillFilterOptions() {
  const fc = $('#fCat'), v = fc.value;
  fc.innerHTML = '<option value="">Sve kategorije</option>' + ALL_CATS.map((c) => `<option>${esc(c.id)}</option>`).join('');
  fc.value = v;
  const fs = $('#fSrc'), sv = fs.value;
  const srcs = [...new Set(data.transactions.map((t) => t.source))].sort();
  fs.innerHTML = '<option value="">Svi izvori</option>' + srcs.map((s) => `<option>${esc(s)}</option>`).join('');
  fs.value = sv;
  const ft = $('#fTag'), tv = ft.value;
  const tags = [...new Set(data.transactions.flatMap((t) => t.tags || []))].sort();
  ft.innerHTML = '<option value="">Sve oznake</option>' + tags.map((x) => `<option value="${esc(x)}">#${esc(x)}</option>`).join('');
  ft.value = tv;
}
function renderTx() {
  fillFilterOptions();
  const q = $('#fText').value.trim().toLowerCase(), scope = $('#fScope').value, type = $('#fType').value, cat = $('#fCat').value, src = $('#fSrc').value, tag = $('#fTag').value;
  $('#dayChip').innerHTML = txDay ? `<span class="chip ok">Dan: ${fmtDate(txDay)} <a id="dayClear">✕</a></span>` : '';
  if (txDay) $('#dayClear').onclick = () => { txDay = null; renderTx(); };
  let list = data.transactions.filter((t) => (!txDay || t.date === txDay) && (!tag || (t.tags || []).includes(tag)) &&
    (scope === 'all' || t.date.startsWith(curMonth)) && (!q || t.desc.toLowerCase().includes(q) || (t.note || '').toLowerCase().includes(q)) &&
    (!cat || t.category === cat) && (!src || t.source === src) &&
    (!type || (type === 'tr' ? t.category === TRANSFER_CAT : t.category !== TRANSFER_CAT && (type === 'in' ? t.amount > 0 : t.amount < 0))));
  list.sort((a, b) => b.date.localeCompare(a.date) || a.amount - b.amount);
  const counted = list.filter((t) => t.category !== TRANSFER_CAT);
  const inn = counted.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0), out = -counted.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
  $('#txSum').innerHTML = `<span><b>${list.length}</b> transakcija</span><span>Prihodi <b class="pos">${eur2(inn)}</b></span><span>Rashodi <b>${eur2(out)}</b></span>`;
  $('#txBody').innerHTML = list.slice(0, txLimit).map((t) => `
    <tr class="${t.category === TRANSFER_CAT ? 'tr-row' : ''}" data-id="${t.id}">
      <td>${fmtDate(t.date)}</td>
      <td class="desc" title="${esc(t.desc)}">${esc(t.desc)}${(t.tags || []).map((x) => `<span class="tag">#${esc(x)}</span>`).join('')}${t.awaitingCard ? '<span class="tag wait">čeka izvod</span>' : ''}${t.cashReceipt ? '<span class="tag">💶</span>' : ''}${t.receiptId ? `<span class="rcbadge" data-rc="${t.receiptId}">🧾 ${(t.split || []).length} kat.</span>` : ''}${t.note ? `<br><small class="muted">${esc(t.note)}</small>` : ''}</td>
      <td><span class="src">${esc(t.source)}</span></td>
      <td><select data-cat>${catOptions(t.category, t.amount)}</select></td>
      <td class="r ${t.amount > 0 ? 'pos' : 'neg'}">${t.amount > 0 ? '+' : ''}${eur2(t.amount)}</td>
      <td class="r"><button class="row-act" data-edit title="Uredi">✎</button><button class="row-act" data-del title="Obriši">🗑</button></td>
    </tr>`).join('') || '<tr><td colspan="6" class="empty">Nema transakcija za ovaj odabir.</td></tr>';
  $('#txMore').innerHTML = list.length > txLimit ? `<button class="btn ghost sm" id="moreBtn">Prikaži još (${list.length - txLimit})</button>` : '';
  const mb = $('#moreBtn'); if (mb) mb.onclick = () => { txLimit += 300; renderTx(); };
}
['#fText', '#fScope', '#fType', '#fCat', '#fSrc', '#fTag'].forEach((s) => $(s).addEventListener('input', () => { txLimit = 150; renderTx(); }));
$('#txBody').addEventListener('change', (e) => {
  const sel = e.target.closest('[data-cat]'); if (!sel) return;
  const t = data.transactions.find((x) => x.id === sel.closest('tr').dataset.id);
  t.category = sel.value; t.manualCat = true; save();
  const pattern = merchantOf(t.desc);
  const similar = data.transactions.filter((x) => x.id !== t.id && x.desc.toLowerCase().includes(pattern.toLowerCase()) && Math.sign(x.amount) === Math.sign(t.amount) && x.category !== t.category).length;
  if (similar) {
    const el = toast(`Promijeniti i ${similar} sličnih („${esc(pattern)}”) i zapamtiti pravilo? <button class="btn sm" id="ruleYes">Da</button>`, 8000);
    el.querySelector('#ruleYes').onclick = () => { addRule(pattern, t.category, Math.sign(t.amount)); $('#toast').hidden = true; };
  }
  renderTx();
});
$('#txBody').addEventListener('click', (e) => {
  const tr = e.target.closest('tr'); if (!tr) return;
  const t = data.transactions.find((x) => x.id === tr.dataset.id);
  if (e.target.closest('[data-rc]')) { const r = data.receipts.find((x) => x.id === t.receiptId); if (r) openReceiptEditor(r, null); return; }
  if (e.target.closest('[data-del]')) {
    const idx = data.transactions.indexOf(t);
    data.transactions.splice(idx, 1); save(); renderTx();
    const el = toast('Transakcija obrisana. <button class="btn sm ghost" id="undoDel">Poništi</button>', 6000);
    el.querySelector('#undoDel').onclick = () => { data.transactions.splice(idx, 0, t); save(); renderTx(); el.hidden = true; };
  } else if (e.target.closest('[data-edit]')) openTxDialog(t.amount > 0 ? 'in' : 'out', t);
});
function addRule(pattern, category, sign) {
  data.rules = data.rules.filter((r) => r.pattern.toLowerCase() !== pattern.toLowerCase() || r.sign !== sign);
  data.rules.unshift({ pattern, category, sign });
  let n = 0;
  for (const x of data.transactions) if (x.desc.toLowerCase().includes(pattern.toLowerCase()) && Math.sign(x.amount) === sign) { x.category = category; n++; }
  save(); render(); toast(`Pravilo spremljeno, promijenjeno ${n} transakcija.`);
}

// ---------- dijalozi ----------
function openDialog(html, onSubmit) {
  const dlg = $('#dlg'), f = $('#dlgForm');
  f.innerHTML = html;
  f.onsubmit = (e) => {
    if (e.submitter && e.submitter.value === 'cancel') return;
    e.preventDefault();
    if (onSubmit(new FormData(f)) !== false) dlg.close();
  };
  dlg.showModal();
}
function openTxDialog(kind, t = null) {
  const today = new Date().toISOString().slice(0, 10);
  const amount = t ? Math.abs(t.amount) : '';
  openDialog(`
    <h3>${t ? 'Uredi transakciju' : kind === 'in' ? 'Novi prihod' : 'Novi trošak'}</h3>
    <div class="seg"><label><input type="radio" name="kind" value="out" ${kind === 'out' ? 'checked' : ''}>Trošak</label><label><input type="radio" name="kind" value="in" ${kind === 'in' ? 'checked' : ''}>Prihod</label></div>
    <div class="two"><label>Iznos (€)<input name="amount" type="number" step="0.01" min="0.01" required value="${amount}" inputmode="decimal"></label>
    <label>Datum<input name="date" type="date" required value="${t ? t.date : today}"></label></div>
    <label>Opis<input name="desc" required value="${t ? esc(t.desc) : ''}" placeholder="npr. Najam photo bootha – vjenčanje"></label>
    <label>Kategorija<select name="category" id="dlgCat">${catOptions(t ? t.category : kind === 'in' ? 'Plaća' : 'Ostalo', kind === 'in' ? 1 : -1)}</select></label>
    <label>Bilješka<input name="note" value="${t ? esc(t.note || '') : ''}"></label>
    <label>Oznake<input name="tags" value="${t ? esc((t.tags || []).map((x) => '#' + x).join(' ')) : ''}" placeholder="npr. #amsterdam #karanac-kuca"></label>
    ${!t ? `<label id="payWrap">Plaćeno<select name="pay"><option value="card">💳 Karticom – povezat će se s izvodom kartice</option><option value="cash">💶 Gotovinom – oduzima se od podignute gotovine</option><option value="other">Ostalo – ne povezuj (npr. trošak kojeg nema na izvodima)</option></select></label>` : ''}
    <div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`,
  (fd) => {
    const sign = fd.get('kind') === 'in' ? 1 : -1;
    const rec = { date: fd.get('date'), amount: sign * Math.abs(parseFloat(fd.get('amount'))), desc: fd.get('desc').trim(), category: fd.get('category'), note: fd.get('note').trim(), tags: parseTags(fd.get('tags')) };
    if (t) Object.assign(t, rec, { manualCat: true });
    else {
      const pay = sign < 0 ? fd.get('pay') : 'other';
      data.transactions.push({ id: uid(), source: 'Ručni unos', key: 'manual-' + uid(), ...rec, manualCat: true, awaitingCard: pay === 'card', cashReceipt: pay === 'cash', createdAt: new Date().toISOString() });
    }
    save(); render(); toast('Spremljeno.');
  });
  $$('#dlgForm input[name=kind]').forEach((r) => r.onchange = () => {
    const k = $('#dlgForm input[name=kind]:checked').value;
    $('#dlgCat').innerHTML = catOptions(k === 'in' ? 'Plaća' : 'Ostalo', k === 'in' ? 1 : -1);
    const pw = $('#payWrap'); if (pw) pw.hidden = k === 'in';
  });
}
function parseTags(s) { return [...new Set(String(s || '').toLowerCase().split(/[\s,;]+/).map((x) => x.replace(/^#/, '').replace(/[^\p{L}\p{N}_-]/gu, '')).filter(Boolean))]; }
$('#btnIncome').onclick = () => openTxDialog('in');


// ---------- UVOZ ----------
const drop = $('#drop');
['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', (e) => { e.preventDefault(); importFiles([...e.dataTransfer.files]); });
$('#fileIn').onchange = (e) => { importFiles([...e.target.files]); e.target.value = ''; };

async function importFiles(files) {
  const log = $('#importLog');
  for (const f of files) {
    const row = document.createElement('div'); row.className = 'log-item'; row.innerHTML = `<span>⏳ ${esc(f.name)}</span><span class="muted">čitam…</span>`; log.prepend(row);
    try {
      let rows = [], kind = '';
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        const lines = await pdfLines(pdfjs, new Uint8Array(await f.arrayBuffer()));
        const k = detectPbz(lines);
        if (k === 'card') { rows = parsePbzCard(lines); kind = 'PBZ kreditna kartica'; }
        else if (k === 'account') { rows = parsePbzAccount(lines); kind = 'PBZ tekući račun'; }
        else throw new Error('Ne prepoznajem format PDF-a (podržani su PBZ izvodi tekućeg računa i kreditne kartice).');
      } else {
        const r = parseCsv(await f.text());
        if (!r.kind) throw new Error('U CSV-u nisam našao stupce za datum, opis i iznos.');
        rows = r.rows; kind = r.kind === 'revolut' ? 'Revolut' : 'CSV';
      }
      const res = mergeRows(rows);
      const months = rows.length ? `${fmtDate(rows.reduce((a, r) => (r.date < a ? r.date : a), '9999')).slice(3)} – ${fmtDate(rows.reduce((a, r) => (r.date > a ? r.date : a), '0000')).slice(3)}` : '';
      row.innerHTML = `<span>✅ <b>${esc(f.name)}</b> · ${kind} · ${months}</span><span><b class="pos">${res.added} novih</b> · ${res.dup} već postoji${res.updated ? ` · ${res.updated} ažurirano` : ''}</span>`;
    } catch (err) {
      console.error(err);
      row.innerHTML = `<span>⚠️ <b>${esc(f.name)}</b></span><span class="down">${esc(err.message)}</span>`;
    }
  }
  const rl = relinkReceipts();
  const waiting = data.transactions.filter((t) => (t.source === 'Račun' || t.source === 'Ručni unos') && t.awaitingCard && statementCovers(data.receipts.find((r) => r.id === t.receiptId) || { date: t.date })).length;
  const toReview = FX ? FX.reviewQueue().length : 0;
  if (rl || waiting || toReview) toast(`${rl ? `${rl} računa i unosa povezano s plaćanjima s izvoda.` : ''}${waiting ? ` ${waiting} nije pronađeno na izvodu (drugi iznos?) – povežite ih ručno.` : ''}${toReview ? ` ${toReview} plaćanja bez računa čeka provjeru u odjeljku Računi.` : ''}`, 9000);
  save(); renderCoverage();
  const latest = data.transactions.reduce((a, t) => (t.date > a ? t.date : a), '');
  if (latest && !data.transactions.some((t) => t.date.startsWith(curMonth))) curMonth = ym(latest);
}

function mergeRows(rows) {
  const keys = new Map(data.transactions.map((t) => [t.key, t]));
  const seen = {};
  let added = 0, dup = 0, updated = 0;
  for (const r of rows) {
    const base = `${r.source}|${r.date}|${r.amount.toFixed(2)}|${r.desc.toLowerCase().replace(/\s+/g, ' ').slice(0, 60)}`;
    seen[base] = (seen[base] || 0) + 1;
    const key = `${base}#${seen[base]}`;
    const ex = keys.get(key);
    if (ex) { dup++; if (ex.pending && !r.pending) { ex.pending = false; updated++; } continue; }
    const c = categorize(r.desc, r.amount, data.rules);
    const t = { id: uid(), key, date: r.date, amount: r.amount, desc: r.desc, source: r.source, category: r.forceTransfer ? TRANSFER_CAT : c.category, covered: r.forceTransfer ? null : c.covered, forced: !!r.forceTransfer, pending: !!r.pending };
    data.transactions.push(t); keys.set(key, t); added++;
  }
  // kartica "u tijeku" se kasnije pojavljuje kao izvršena s istim podacima -> ista je, pa se preskače
  return { added, dup, updated };
}

function renderCoverage() {
  const by = {};
  for (const t of data.transactions) { const m = ym(t.date); (by[m] ||= new Set()).add(t.source); }
  const months = Object.keys(by).sort().reverse();
  const srcs = ['Tekući račun', 'Kreditna kartica', 'Revolut', 'Ručni unos', 'CSV uvoz'];
  $('#coverage').innerHTML = months.length ? months.map((m) => `<div class="cov"><b>${mShort(m)}</b>${srcs.filter((s) => s !== 'CSV uvoz' || by[m].has(s)).map((s) => `<span class="${by[m].has(s) ? 'on' : ''}">${{ 'Tekući račun': 'račun', 'Kreditna kartica': 'kartica', Revolut: 'Revolut', 'Ručni unos': 'ručno', 'CSV uvoz': 'CSV' }[s]}</span>`).join('')}</div>`).join('') : '<div class="empty">Još nema učitanih podataka.</div>';
}

// ---------- PLANIRANJE ----------
const SEED_PLANS = ['Registracija – auto 1', 'Registracija – auto 2', 'Osiguranje – auto 1', 'Osiguranje – auto 2', 'Putovanje'];
function monthsUntil(due) {
  const now = new Date(), d = new Date(due);
  return Math.max(1, (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth());
}
function seedPlans() {
  if (!data.plans.length && !data._seeded) {
    const y = new Date().getFullYear() + 1;
    data.plans = SEED_PLANS.map((n, i) => ({ id: uid(), name: n, amount: 0, due: `${y}-${String(3 + i * 2).padStart(2, '0')}-01`, saved: 0, yearly: !n.startsWith('Putovanje'), category: n.startsWith('Putovanje') ? 'Putovanja' : n.startsWith('Osig') ? 'Osiguranja' : 'Gorivo i auto' }));
    data._seeded = true; save();
  }
}
function renderPlanning() {
  seedPlans();
  const plans = [...data.plans].sort((a, b) => a.due.localeCompare(b.due));
  let monthlyTotal = 0, totalLeft = 0;
  $('#plans').innerHTML = plans.map((p) => {
    const left = Math.max(0, (p.amount || 0) - (p.saved || 0)), mths = monthsUntil(p.due), per = left / mths;
    monthlyTotal += per; totalLeft += left;
    const prog = p.amount ? Math.min(100, ((p.saved || 0) / p.amount) * 100) : 0;
    return `<div class="plan ${p.amount ? '' : 'todo'}" data-id="${p.id}">
      <div class="h"><div><b>${esc(p.name)}</b><div class="due">📅 ${fmtDate(p.due)}${p.yearly ? ' · svake godine' : ''} · za ${mths} mj</div></div><button class="row-act" data-pedit title="Uredi">✎</button></div>
      ${p.amount ? `<div class="track"><div class="fill" style="width:${prog}%"></div></div>
      <div class="meta"><span>${eur(p.saved || 0)} od ${eur(p.amount)}</span><span>${pct(prog)}</span></div>
      <div class="need">${left > 0 ? `Odvajajte ${eur(per)} mjesečno` : '✓ Novac je spreman'}</div>` : '<div class="muted small">Upišite očekivani iznos da izračunam mjesečnu uštedu.</div>'}
      <div class="btns"><button class="btn sm ghost" data-padd>+ Uplati u fond</button>${p.amount && left <= 0 ? '<button class="btn sm ghost" data-pdone>Plaćeno</button>' : ''}</div>
    </div>`;
  }).join('');
  $('#planTotal').innerHTML = `<div>Mjesečno odvajati za sve planove<b>${eur(monthlyTotal)}</b></div><div>Ukupno još nedostaje<b>${eur(totalLeft)}</b></div><div>Ukupno ušteđeno u fondovima<b>${eur(data.plans.reduce((s, p) => s + (p.saved || 0), 0))}</b></div>`;

  // budžeti
  const cov = coverageMonths();
  const prior = lastMonths(3, addMonths(curMonth, -1)).map((m) => monthStats(m, cov));
  const cur = monthStats(curMonth, cov);
  $('#budgetBody').innerHTML = EXPENSE_CATS.map((c) => {
    const avg = prior.reduce((s, p) => s + (p.byCat[c.id] || 0), 0) / 3;
    return `<tr><td>${c.icon} ${esc(c.id)}</td><td class="r">${eur(avg)}</td><td class="r">${eur(cur.byCat[c.id] || 0)}</td><td class="r"><input type="number" min="0" step="10" data-bud="${esc(c.id)}" value="${data.budgets[c.id] || ''}" placeholder="—"></td></tr>`;
  }).join('');
}
$('#budgetBody').addEventListener('change', (e) => {
  const i = e.target.closest('[data-bud]'); if (!i) return;
  const v = parseFloat(i.value); if (v > 0) data.budgets[i.dataset.bud] = v; else delete data.budgets[i.dataset.bud];
  save(); toast('Budžet spremljen.', 1500);
});
function openPlanDialog(p = null) {
  const y = new Date().getFullYear();
  openDialog(`
    <h3>${p ? 'Uredi plan' : 'Novi planirani trošak'}</h3>
    <label>Naziv<input name="name" required value="${p ? esc(p.name) : ''}" placeholder="npr. Ljetovanje 2027"></label>
    <div class="two"><label>Iznos (€)<input name="amount" type="number" step="1" min="0" value="${p ? p.amount || '' : ''}"></label>
    <label>Rok<input name="due" type="date" required value="${p ? p.due : `${y}-12-31`}"></label></div>
    <div class="two"><label>Već ušteđeno (€)<input name="saved" type="number" step="1" min="0" value="${p ? p.saved || 0 : 0}"></label>
    <label>Kategorija<select name="category">${EXPENSE_CATS.map((c) => `<option ${p && p.category === c.id ? 'selected' : ''}>${esc(c.id)}</option>`).join('')}</select></label></div>
    <label class="chk"><input type="checkbox" name="yearly" ${p && p.yearly ? 'checked' : ''}> Ponavlja se svake godine (nakon plaćanja rok se pomiče za godinu dana)</label>
    <div class="act">${p ? '<button class="btn danger ghost" value="delete" formnovalidate>Obriši</button>' : ''}<button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`,
  (fd) => {
    const rec = { name: fd.get('name').trim(), amount: parseFloat(fd.get('amount')) || 0, due: fd.get('due'), saved: parseFloat(fd.get('saved')) || 0, category: fd.get('category'), yearly: fd.get('yearly') === 'on' };
    if (p) Object.assign(p, rec); else data.plans.push({ id: uid(), ...rec });
    save(); render();
  });
  const del = $('#dlgForm [value=delete]');
  if (del) del.onclick = (e) => { e.preventDefault(); data.plans = data.plans.filter((x) => x.id !== p.id); save(); $('#dlg').close(); render(); };
}
$('#btnPlan').onclick = () => openPlanDialog();
$('#plans').addEventListener('click', (e) => {
  const el = e.target.closest('.plan'); if (!el) return;
  const p = data.plans.find((x) => x.id === el.dataset.id);
  if (e.target.closest('[data-pedit]')) openPlanDialog(p);
  if (e.target.closest('[data-padd]')) openDialog(`<h3>Uplata u fond: ${esc(p.name)}</h3><label>Iznos (€)<input name="v" type="number" step="1" min="1" required autofocus></label><div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Dodaj</button></div>`,
    (fd) => { p.saved = (p.saved || 0) + parseFloat(fd.get('v')); save(); render(); });
  if (e.target.closest('[data-pdone]')) {
    if (p.yearly) { const d = new Date(p.due); d.setFullYear(d.getFullYear() + 1); p.due = d.toISOString().slice(0, 10); p.saved = 0; }
    else data.plans = data.plans.filter((x) => x.id !== p.id);
    save(); render(); toast(p.yearly ? 'Označeno kao plaćeno, novi rok je za godinu dana.' : 'Plan završen.');
  }
});

// ---------- INVESTICIJE ----------
function renderInvest() {
  const inv = data.investments;
  const invested = inv.reduce((s, i) => s + (i.invested || 0), 0), value = inv.reduce((s, i) => s + (i.value ?? i.invested ?? 0), 0);
  const gain = value - invested;
  $('#invKpis').innerHTML = `
    <div class="kpi" style="--glow:rgba(124,156,255,.15)"><div class="l">Ukupno uloženo</div><div class="v">${eur(invested)}</div><div class="d">${inv.length} ulaganja</div></div>
    <div class="kpi" style="--glow:rgba(245,181,68,.15)"><div class="l">Trenutna vrijednost</div><div class="v">${eur(value)}</div><div class="d">prema zadnjem upisu</div></div>
    <div class="kpi" style="--glow:${gain >= 0 ? 'rgba(52,211,153,.15)' : 'rgba(248,113,113,.15)'}"><div class="l">Zarada / gubitak</div><div class="v ${gain >= 0 ? 'up' : 'down'}">${gain >= 0 ? '+' : ''}${eur(gain)}</div><div class="d">${invested ? pct((gain / invested) * 100) : '—'}</div></div>
    <div class="kpi"><div class="l">Fondovi za planove</div><div class="v">${eur(data.plans.reduce((s, p) => s + (p.saved || 0), 0))}</div><div class="d">registracije, osiguranja, putovanja</div></div>`;
  $('#invBody').innerHTML = inv.length ? inv.map((i) => {
    const v = i.value ?? i.invested, g = v - i.invested;
    return `<tr data-id="${i.id}"><td><span class="src">${esc(i.type)}</span></td><td>${esc(i.name)}<br><small class="muted">${i.date ? fmtDate(i.date) : ''} ${esc(i.note || '')}</small></td><td class="r">${i.quantity ? `${i.quantity} ${esc(i.unit || '')}` : '—'}</td><td class="r">${eur2(i.invested)}</td><td class="r">${eur2(v)}</td><td class="r ${g >= 0 ? 'up' : 'down'}">${g >= 0 ? '+' : ''}${pct(i.invested ? (g / i.invested) * 100 : 0)}</td><td class="r"><button class="row-act" data-iedit>✎</button></td></tr>`;
  }).join('') : '<tr><td colspan="7" class="empty">Još nema ulaganja. Dodajte npr. trezorske zapise, zlato ili uplate u 3. stup.</td></tr>';
  const byType = {}; for (const i of inv) byType[i.type] = (byType[i.type] || 0) + (i.value ?? i.invested);
  const types = Object.keys(byType);
  chart('chInv', { type: 'doughnut', data: { labels: types, datasets: [{ data: types.map((t) => byType[t]), backgroundColor: types.map((t) => INV_COLORS[INV_TYPES.indexOf(t)] || '#94a3b8'), borderColor: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(), borderWidth: 2 }] },
    options: { maintainAspectRatio: false, cutout: '65%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: (c) => `${c.label}: ${eur(c.raw)}` } } } } });
  renderCalc();
  renderReports();
}
function openInvDialog(i = null) {
  openDialog(`
    <h3>${i ? 'Uredi ulaganje' : 'Novo ulaganje'}</h3>
    <div class="two"><label>Vrsta<select name="type">${INV_TYPES.map((t) => `<option ${i && i.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Datum<input name="date" type="date" value="${i ? i.date || '' : new Date().toISOString().slice(0, 10)}"></label></div>
    <label>Naziv<input name="name" required value="${i ? esc(i.name) : ''}" placeholder="npr. Zlatna poluga 20 g, Trezorski zapis 364 dana, VWCE"></label>
    <div class="two"><label>Uloženo (€)<input name="invested" type="number" step="0.01" min="0" required value="${i ? i.invested : ''}"></label>
    <label>Trenutna vrijednost (€)<input name="value" type="number" step="0.01" min="0" value="${i && i.value != null ? i.value : ''}" placeholder="isto kao uloženo"></label></div>
    <div class="two"><label>Količina<input name="quantity" type="number" step="any" value="${i ? i.quantity || '' : ''}"></label>
    <label>Jedinica<input name="unit" value="${i ? esc(i.unit || '') : ''}" placeholder="g, kom, udjela"></label></div>
    <label>Bilješka<input name="note" value="${i ? esc(i.note || '') : ''}" placeholder="npr. dospijeće 25.2.2027."></label>
    <div class="act">${i ? '<button class="btn danger ghost" value="delete" formnovalidate>Obriši</button>' : ''}<button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`,
  (fd) => {
    const rec = { type: fd.get('type'), date: fd.get('date'), name: fd.get('name').trim(), invested: parseFloat(fd.get('invested')) || 0, value: fd.get('value') === '' ? null : parseFloat(fd.get('value')), quantity: parseFloat(fd.get('quantity')) || null, unit: fd.get('unit').trim(), note: fd.get('note').trim() };
    if (i) Object.assign(i, rec); else data.investments.push({ id: uid(), ...rec });
    save(); render();
  });
  const del = $('#dlgForm [value=delete]');
  if (del) del.onclick = (e) => { e.preventDefault(); data.investments = data.investments.filter((x) => x.id !== i.id); save(); $('#dlg').close(); render(); };
}
$('#btnInv').onclick = () => openInvDialog();
$('#invBody').addEventListener('click', (e) => { if (e.target.closest('[data-iedit]')) openInvDialog(data.investments.find((x) => x.id === e.target.closest('tr').dataset.id)); });

function renderCalc() {
  const mon = +$('#cMonthly').value || 0, start = +$('#cStart').value || 0, yrs = Math.min(40, Math.max(1, +$('#cYears').value || 1)), r = +$('#cRate').value / 100;
  const labels = [], paid = [], val = [];
  let v = start, p = start;
  for (let y = 0; y <= yrs; y++) {
    labels.push(String(new Date().getFullYear() + y)); paid.push(Math.round(p)); val.push(Math.round(v));
    for (let m = 0; m < 12; m++) { v = v * (1 + r / 12) + mon; p += mon; }
  }
  const fv = val.at(-1), fp = paid.at(-1);
  $('#calcOut').innerHTML = `<div>Uplaćeno ukupno<b>${eur(fp)}</b></div><div>Procijenjena vrijednost<b>${eur(fv)}</b></div><div>Zarada od prinosa<b class="up">+${eur(fv - fp)}</b></div>`;
  chart('chCalc', { type: 'line', data: { labels, datasets: [
    { label: 'Vrijednost ulaganja', data: val, borderColor: cv('--good'), backgroundColor: cv('--good') + '26', fill: true, tension: 0, pointRadius: 0 },
    { label: 'Uplaćeno', data: paid, borderColor: '#7c9cff', borderDash: [5, 4], tension: 0, pointRadius: 0 } ] },
    options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { y: { ticks: { callback: tickEur } }, x: { grid: { display: false } } },
      plugins: { legend: { labels: { boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${eur(c.raw)}` } } } } });
}
['#cMonthly', '#cStart', '#cYears', '#cRate'].forEach((s) => $(s).addEventListener('input', renderCalc));

function md(s) {
  const lines = esc(s).split('\n'); let html = '', inList = false;
  for (let l of lines) {
    l = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    if (/^\s*[-*] /.test(l)) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${l.replace(/^\s*[-*] /, '')}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    const h = l.match(/^(#{1,3}) (.*)/);
    if (h) html += `<h${h[1].length + 1}>${h[2]}</h${h[1].length + 1}>`; else if (l.trim()) html += `<p>${l}</p>`;
  }
  return html + (inList ? '</ul>' : '');
}
function renderReports() {
  const r = data.reports || [];
  $('#reports').innerHTML = r.length ? r.map((x, i) => `<details class="report" ${i === 0 ? 'open' : ''}><summary>${esc(x.title)}</summary><div class="body">${md(x.body)}</div></details>`).join('')
    : `<div class="empty">Još nema izvještaja. Kad povežete privatni GitHub repozitorij, mjesečni izvještaji (koje priprema Claude u mapi <code>reports/</code>) pojavit će se ovdje.</div>`;
}
$('#btnReports').onclick = async () => {
  const cfg = getGithubCfg(); if (!cfg) { toast('Najprije povežite GitHub u Postavkama.'); return; }
  try { data.reports = await pullReports(cfg); saveLocal(data); renderReports(); toast(`Učitano izvještaja: ${data.reports.length}`); } catch (e) { toast('Greška: ' + esc(e.message), 6000); }
};

// ---------- POSTAVKE ----------
function renderSettings() {
  const cfg = getGithubCfg() || {};
  $('#ghOwner').value = cfg.owner || ''; $('#ghRepo').value = cfg.repo || ''; $('#ghPath').value = cfg.path || 'financije.json'; $('#ghToken').value = cfg.token || '';
  const cc = getClaudeCfg() || {}; $('#clKey').value = cc.key || ''; $('#clModel').value = cc.model || 'claude-haiku-5-5'; $('#clMode').value = cc.mode === 'claude' && cc.key ? 'claude' : 'ocr';
  $('#rulesList').innerHTML = data.rules.length ? data.rules.map((r, i) => `<div class="rule"><span>„${esc(r.pattern)}” → ${esc(r.category)}</span><button class="row-act" data-rdel="${i}">🗑</button></div>`).join('') : '<div class="empty">Nema vlastitih pravila.</div>';
}
$('#rulesList').addEventListener('click', (e) => { const b = e.target.closest('[data-rdel]'); if (b) { data.rules.splice(+b.dataset.rdel, 1); save(); renderSettings(); } });
$('#reCat').onclick = () => {
  let n = 0;
  for (const t of data.transactions) {
    if (t.manualCat || t.forced || t.source === 'Ručni unos') continue;
    const c = categorize(t.desc, t.amount, data.rules);
    if (c.category !== t.category) { t.category = c.category; n++; }
    t.covered = c.covered;
  }
  save(); toast(`Ponovno razvrstano: ${n} promjena.`);
};
$('#bkExport').onclick = () => {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `financije-kopija-${new Date().toISOString().slice(0, 10)}.json`; a.click();
};
$('#bkImport').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (!d.transactions) throw new Error('Nije ispravna kopija.');
    const meta = d._kopija; delete d._kopija;
    if (meta?.postavke) { restorePrefs(meta.postavke); FX.init(); }
    data = { ...emptyData(), ...d }; save(); render();
    toast(`Kopija učitana${meta?.spremljeno ? ` (spremljena ${new Date(meta.spremljeno).toLocaleString('hr-HR')})` : ''}.`);
  }
  catch (err) { toast('Greška: ' + esc(err.message)); }
};
$('#wipe').onclick = () => {
  openDialog(`<h3>Obrisati sve podatke?</h3><p class="muted">Brišu se sve transakcije, planovi i ulaganja s ovog uređaja. Podaci na GitHubu ostaju.</p><div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn danger">Obriši</button></div>`,
    () => { data = emptyData(); saveLocal(data); render(); toast('Podaci obrisani.'); });
};
function ghMsg(t, ok = true) { $('#ghMsg').innerHTML = `<span class="${ok ? 'up' : 'down'}">${t}</span>`; }
$('#ghSave').onclick = async () => {
  const cfg = { owner: $('#ghOwner').value.trim(), repo: $('#ghRepo').value.trim(), path: $('#ghPath').value.trim() || 'financije.json', token: $('#ghToken').value.trim() };
  if (!cfg.owner || !cfg.repo || !cfg.token) return ghMsg('Upišite vlasnika, repozitorij i token.', false);
  setGithubCfg(cfg); ghMsg('Povezujem…');
  try {
    const r = await pullGithub(cfg);
    if (r.data && r.data.transactions && (!data.transactions.length || (r.data.updatedAt || '') > (data.updatedAt || ''))) {
      const added = data.transactions.length ? mergeInto(r.data, data) : 0;
      data = { ...emptyData(), ...r.data }; saveLocal(data); ghSha = r.sha;
      if (added) await syncPush(true);
      ghMsg(`Povezano. Preuzeto ${data.transactions.length} transakcija${data.meters?.readings?.length ? ` i ${data.meters.readings.length} očitanja brojila` : ''}${added ? `; ${added} unosa s ovog uređaja je sačuvano` : ''}.`);
    }
    else { if (r.data) mergeMeters(r.data); saveLocal(data); ghSha = r.sha; await syncPush(); ghMsg('Povezano. Podaci su poslani u privatni repozitorij.'); }
    updateSyncState(); render();
  } catch (e) { ghMsg(esc(e.message), false); }
};
$('#ghPull').onclick = async () => {
  const cfg = getGithubCfg(); if (!cfg) return ghMsg('Najprije spremite postavke.', false);
  try { const r = await pullGithub(cfg); if (!r.data) return ghMsg('U repozitoriju još nema podataka.', false); data = { ...emptyData(), ...r.data }; ghSha = r.sha; saveLocal(data); render(); ghMsg('Podaci preuzeti s GitHuba.'); } catch (e) { ghMsg(esc(e.message), false); }
};
$('#ghPush').onclick = () => syncPush();
$('#ghOff').onclick = () => { setGithubCfg(null); ghSha = null; updateSyncState(); renderSettings(); ghMsg('Odspojeno. Podaci ostaju na ovom uređaju.'); };
// Spajanje: u `base` (GitHub) dodaje sve iz `extra` (uređaj) što u njemu ne postoji. Vraća broj dodanih unosa.
function mergeInto(base, extra) {
  let n = 0;
  const keyOf = (x) => (x && typeof x === 'object' ? x.id || x.key || x.date || JSON.stringify(x) : String(x));
  for (const [k, v] of Object.entries(extra)) {
    if (Array.isArray(v)) {
      base[k] ||= [];
      const have = new Set(base[k].map(keyOf));
      for (const it of v) if (!have.has(keyOf(it))) { base[k].push(it); n++; }
    } else if (k === 'meters' && v) {
      base.meters ||= {}; base.meters.readings ||= [];
      const have = new Set(base.meters.readings.map((x) => x.date));
      for (const it of v.readings || []) if (!have.has(it.date)) { base.meters.readings.push(it); n++; }
      if (!base.meters.cfg && v.cfg) base.meters.cfg = v.cfg;
      if (!base.meters.tariffs && v.tariffs) base.meters.tariffs = v.tariffs;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
      for (const [kk, vv] of Object.entries(v)) if (!(kk in base[k])) base[k][kk] = vv;
    } else if (!(k in base)) base[k] = v;
  }
  return n;
}
// Očitanja brojila s GitHuba koja nisu na ovom uređaju dodaju se (ništa se ne prepisuje).
function mergeMeters(remote) {
  const rm = remote.meters; if (!rm || !rm.readings?.length) return false;
  data.meters ||= {}; data.meters.readings ||= [];
  const have = new Set(data.meters.readings.map((x) => x.date));
  const add = rm.readings.filter((x) => !have.has(x.date));
  if (!data.meters.cfg && rm.cfg) data.meters.cfg = rm.cfg;
  if (!data.meters.tariffs && rm.tariffs) data.meters.tariffs = rm.tariffs;
  if (!add.length) return false;
  data.meters.readings.push(...add);
  return true;
}
async function syncPush(silent = false) {
  const cfg = getGithubCfg(); if (!cfg) return;
  try {
    if (!ghSha) { const r = await pullGithub(cfg); ghSha = r.sha; }
    ghSha = await pushGithub(cfg, data, ghSha);
    $('#syncState').textContent = 'Sinkronizirano s GitHubom ' + new Date().toLocaleTimeString('hr-HR', { hour: '2-digit', minute: '2-digit' });
    if (!silent) ghMsg('Podaci poslani na GitHub.');
  } catch (e) {
    if (/409|422/.test(e.message)) { ghSha = null; }
    $('#syncState').textContent = '⚠️ Sinkronizacija nije uspjela';
    if (!silent) ghMsg(esc(e.message), false);
  }
}
function updateSyncState() {
  const cfg = getGithubCfg(), el = $('#syncState');
  el.classList.toggle('on', !!cfg);
  el.textContent = cfg ? `Sinkronizacija: ${cfg.owner}/${cfg.repo}` : 'Podaci: samo na ovom uređaju';
}

// ---------- RAČUNI (skeniranje) ----------
const SUBS = Object.keys(ITEM_SUBCATS);
const SUB_COLORS = ['#ef4444', '#60a5fa', '#84cc16', '#f59e0b', '#a3a3a3', '#22d3ee', '#f472b6', '#34d399', '#92400e', '#fbbf24', '#fb7185', '#94a3b8', '#818cf8', '#a78bfa', '#65a30d', '#d97706', '#e879f9', '#2dd4bf', '#c084fc', '#38bdf8', '#f97316', '#facc15', '#3b82f6', '#64748b', '#fb923c', '#eab308', '#0ea5e9', '#ec4899', '#475569', '#334155'];
const subColor = (s) => SUB_COLORS[SUBS.indexOf(s) % SUB_COLORS.length] || '#64748b';
const r2 = (v) => Math.round(v * 100) / 100;

let preferTxId = null;
$('#receiptIn').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) startReceipt(f); };
$('#receiptPick').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) startReceipt(f); };
function chooseReceipt(txId = null) {
  preferTxId = txId;
  openDialog(`<h3>Dodaj račun</h3>
    <p class="muted small">Papirnati račun uslikajte. Račun iz aplikacije trgovine (npr. Lidl Plus, Kaufland Card) spremite kao snimku zaslona ili PDF i odaberite ga ovdje.</p>
    <div class="pick-grid">
      <button class="btn big" value="x" id="pkCam">📷<span>Uslikaj račun</span></button>
      <button class="btn big ghost" value="x" id="pkPick">🖼️<span>Screenshot ili slika iz galerije</span></button>
      <button class="btn big ghost" value="x" id="pkPdf">📄<span>PDF e-račun</span></button>
    </div>
    <div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button></div>`, () => false);
  $('#dlgForm').onsubmit = (e) => { e.preventDefault(); if (e.submitter && e.submitter.value === 'cancel') { preferTxId = null; $('#dlg').close(); } };
  $('#pkCam').onclick = (e) => { e.preventDefault(); $('#dlg').close(); $('#receiptIn').click(); };
  $('#pkPick').onclick = (e) => { e.preventDefault(); $('#dlg').close(); $('#receiptPick').accept = 'image/*'; $('#receiptPick').click(); };
  $('#pkPdf').onclick = (e) => { e.preventDefault(); $('#dlg').close(); $('#receiptPick').accept = 'application/pdf,.pdf'; $('#receiptPick').click(); };
}
$('#btnReceipt').onclick = () => chooseReceipt();

async function pdfReceipt(f) {
  const buf = new Uint8Array(await f.arrayBuffer());
  const lines = await pdfLines(pdfjs, buf.slice());
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1.5 });
  const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  const preview = c.toDataURL('image/jpeg', 0.8);
  const t = document.createElement('canvas'); const ts = 160 / Math.max(c.width, c.height);
  t.width = Math.round(c.width * ts); t.height = Math.round(c.height * ts); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
  const r = parseReceiptText(lines.join('\n'), data.itemRules || {});
  r.ocrText = lines.join('\n');
  return { r, img: { preview, thumb: t.toDataURL('image/jpeg', 0.6) } };
}

async function startReceipt(f) {
  const isPdf = /\.pdf$/i.test(f.name || '') || f.type === 'application/pdf';
  const cc = getClaudeCfg();
  const useClaude = !isPdf && !!(cc && cc.key && cc.mode === 'claude');
  const dlg = $('#dlg'); dlg.classList.add('wide');
  $('#dlgForm').innerHTML = `<h3>Čitam račun…</h3><div class="spinner"></div><p class="muted" style="text-align:center" id="ocrProg">${useClaude ? 'Claude čita stavke, obično 5–15 sekundi.' : 'Čitam na ovom uređaju, besplatno. Prvi put se učitava hrvatski rječnik (~2 MB).'}</p>`;
  dlg.showModal();
  try {
    let img, r;
    if (isPdf) ({ r, img } = await pdfReceipt(f));
    else img = await prepareImage(f);
    if (isPdf) { /* tekst je već u PDF-u */ }
    else if (useClaude) {
      r = await readReceipt(img.base64);
      r.items = (r.items || []).map((i) => ({ raw: i.raw, name: i.name, quantity: i.quantity, amount: i.amount, sub: i.subcategory }));
      r.discount = r.discount_total || 0;
    } else {
      r = await ocrReceipt(f, data.itemRules || {}, (m) => {
        const p = $('#ocrProg'); if (!p) return;
        if (m.status === 'recognizing text') p.textContent = `Prepoznajem tekst… ${Math.round(m.progress * 100)} %`;
        else if (/load/.test(m.status)) p.textContent = `Pripremam čitač… ${Math.round((m.progress || 0) * 100)} %`;
      });
    }
    if (!r.is_receipt) throw new Error('Na slici nisam prepoznao račun. Uslikajte ga ravno, cijelog, uz dobro svjetlo i bez sjene.');
    const rec = {
      id: uid(), date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : new Date().toISOString().slice(0, 10), time: r.time || '', store: r.store || 'Nepoznato',
      address: r.store_address || '', total: r2(r.total || 0), payment: r.payment, discount: r2(r.discount || 0), notes: r.notes || '',
      items: (r.items || []).map((i) => ({ raw: i.raw, name: i.name, quantity: i.quantity, amount: r2(i.amount), sub: SUBS.includes(i.sub) ? i.sub : 'Ostalo' })),
      thumb: img.thumb, method: isPdf ? 'pdf' : useClaude ? (cc.model || 'claude-haiku-5-5') : 'ocr', createdAt: new Date().toISOString(),
    };
    openReceiptEditor(rec, img.preview, r.ocrText);
  } catch (err) {
    console.error(err);
    $('#dlgForm').innerHTML = `<h3>Čitanje nije uspjelo</h3><p class="down">${esc(err.message)}</p><div class="act"><button class="btn" value="cancel">Zatvori</button></div>`;
    $('#dlgForm').onsubmit = () => dlg.classList.remove('wide');
  }
}

// Točno podudaranje: isti iznos (±0,05 €) i datum od dan prije do 5 dana nakon računa (kartica se knjiži s odgodom).
function matchCandidates(rec) {
  const d0 = new Date(rec.date);
  return data.transactions.filter((t) => {
    if (t.amount >= 0 || t.category === TRANSFER_CAT || t.source === 'Račun' || t.source === 'Ručni unos' || (t.receiptId && t.receiptId !== rec.id)) return false;
    const days = (new Date(t.date) - d0) / 864e5;
    return days >= -1 && days <= 5 && Math.abs(Math.abs(t.amount) - rec.total) <= 0.05;
  }).sort((a, b) => Math.abs(new Date(a.date) - d0) - Math.abs(new Date(b.date) - d0));
}
// Približno podudaranje za ručni odabir (napojnica, plaćanje u stranoj valuti, djelomično plaćanje):
// isti datumski raspon i ili ista trgovina u opisu ili iznos unutar 15 %.
const normTxt = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function looseCandidates(rec) {
  const d0 = new Date(rec.date), store = normTxt(rec.store).split(/[\s.,-]+/).find((w) => w.length >= 3) || '#';
  const exact = new Set(matchCandidates(rec).map((t) => t.id));
  return data.transactions.filter((t) => {
    if (exact.has(t.id) || t.amount >= 0 || t.category === TRANSFER_CAT || t.source === 'Račun' || t.source === 'Ručni unos' || (t.receiptId && t.receiptId !== rec.id)) return false;
    const days = (new Date(t.date) - d0) / 864e5;
    if (days < -1 || days > 5) return false;
    return normTxt(t.desc).includes(store) || Math.abs(Math.abs(t.amount) - rec.total) <= rec.total * 0.15;
  }).sort((a, b) => Math.abs(Math.abs(a.amount) - rec.total) - Math.abs(Math.abs(b.amount) - rec.total)).slice(0, 8);
}
// Je li izvod za razdoblje računa već učitan, a plaćanje nije pronađeno?
function statementCovers(rec) {
  const lim = new Date(new Date(rec.date).getTime() + 5 * 864e5).toISOString().slice(0, 10);
  return data.transactions.some((t) => (t.source === 'Kreditna kartica' || t.source === 'Tekući račun') && t.date >= lim);
}

function buildSplit(rec, txAmount) {
  const by = {};
  for (const i of rec.items) { const c = ITEM_SUBCATS[i.sub] || 'Ostalo'; by[c] = (by[c] || 0) + i.amount; }
  const sum = Object.values(by).reduce((s, v) => s + v, 0);
  if (!sum) return null;
  const f = Math.abs(txAmount) / sum;
  const ents = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([category, v]) => ({ category, amount: -r2(v * f) }));
  const diff = r2(txAmount - ents.reduce((s, e) => s + e.amount, 0));
  ents[0].amount = r2(ents[0].amount + diff);
  return ents;
}

function unlinkReceipt(rec) {
  const t = data.transactions.find((x) => x.receiptId === rec.id);
  if (!t) return;
  if (t.source === 'Račun') data.transactions = data.transactions.filter((x) => x !== t);
  else { delete t.receiptId; delete t.split; }
}

function openReceiptEditor(rec, preview, ocrText = '') {
  const dlg = $('#dlg'); dlg.classList.add('wide');
  const existing = data.receipts.some((x) => x.id === rec.id);
  const linked = data.transactions.find((t) => t.receiptId === rec.id);
  const cands = matchCandidates(rec);
  const loose = looseCandidates(rec);
  const pref = preferTxId && !linked ? data.transactions.find((t) => t.id === preferTxId) : null;
  preferTxId = null;
  if (pref) { [cands, loose].forEach((l) => { const i = l.findIndex((t) => t.id === pref.id); if (i >= 0) l.splice(i, 1); }); }
  const opts = [
    ...(pref ? [`<option value="${pref.id}" selected>${fmtDate(pref.date)} · ${esc(pref.source)} · ${esc(pref.desc.slice(0, 40))} · ${eur2(pref.amount)}</option>`] : []),
    ...cands.map((t) => `<option value="${t.id}" ${linked && linked.id === t.id ? 'selected' : ''}>${fmtDate(t.date)} · ${esc(t.source)} · ${esc(t.desc.slice(0, 40))} · ${eur2(t.amount)}</option>`),
    ...loose.map((t) => `<option value="${t.id}" ${linked && linked.id === t.id ? 'selected' : ''}>≈ ${fmtDate(t.date)} · ${esc(t.source)} · ${esc(t.desc.slice(0, 40))} · ${eur2(t.amount)} (drugi iznos)</option>`),
    `<option value="new-card" ${(!linked && !cands.length && rec.payment !== 'gotovina') || (linked && linked.source === 'Račun' && !linked.cashReceipt) ? 'selected' : ''}>Novi trošak – kartica/račun (izvod još nije učitan)</option>`,
    `<option value="new-cash" ${(!pref && !linked && rec.payment === 'gotovina') || (linked && linked.cashReceipt) ? 'selected' : ''}>Novi trošak – plaćeno gotovinom</option>`,
  ].join('');
  $('#dlgForm').innerHTML = `
    <h3>${esc(rec.store)} <span class="muted">· ${fmtDate(rec.date)} ${esc(rec.time)}</span></h3>
    <div class="rc-edit">
      <img src="${preview || rec.thumb}" alt="Račun">
      <div>
        <div class="rc-head">
          <label>Trgovina<input name="store" value="${esc(rec.store)}"></label>
          <label>Datum<input name="date" type="date" value="${rec.date}"></label>
          <label>Ukupno (€)<input name="total" type="number" step="0.01" value="${rec.total}"></label>
        </div>
        <div class="items-wrap"><table class="items"><thead><tr><th>Stavka</th><th>Vrsta</th><th class="r">€</th><th></th></tr></thead><tbody id="itBody"></tbody></table></div>
        <div class="row-btns"><button class="btn sm ghost" id="itAdd" value="x" formnovalidate>+ Stavka</button></div>
        <div class="rc-sum" id="itSum"></div>
        ${rec.notes ? `<p class="muted small">Napomena: ${esc(rec.notes)}</p>` : ''}
        ${rec.method === 'ocr' && !existing ? `<p class="muted small">Besplatno čitanje na uređaju: provjerite nazive, iznose i vrste. Vrste koje ispravite aplikacija zapamti za sljedeće račune.</p>` : ''}
        ${ocrText ? `<details class="small muted"><summary>Prepoznati tekst</summary><pre style="white-space:pre-wrap;font-size:11px">${esc(ocrText)}</pre></details>` : ''}
        <p class="small" style="margin:8px 0 0">Način plaćanja prepoznat s računa: <b>${rec.payment === 'gotovina' ? '💶 gotovina' : rec.payment === 'kartica' ? '💳 kartica' : 'nije prepoznat'}</b></p>
        <label style="margin-top:6px">Poveži s plaćanjem<select name="link">${opts}</select></label>
      </div>
    </div>
    <div class="act">${existing ? '<button class="btn danger ghost" value="delete" formnovalidate>Obriši račun</button>' : ''}<button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi račun</button></div>`;
  const items = rec.items.map((i) => ({ ...i }));
  const drawItems = () => {
    $('#itBody').innerHTML = items.map((i, k) => `<tr data-k="${k}"><td><input data-f="name" value="${esc(i.name)}"><div class="raw">${esc(i.raw || '')}${i.quantity && i.quantity !== 1 ? ` · ${i.quantity}×` : ''}</div></td>
      <td><select data-f="sub">${SUBS.map((s) => `<option ${s === i.sub ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      <td><input class="amt" data-f="amount" type="number" step="0.01" value="${i.amount}"></td><td><button class="row-act" data-rm value="x" formnovalidate>✕</button></td></tr>`).join('');
    sumItems();
  };
  const sumItems = () => {
    const s = r2(items.reduce((a, i) => a + (+i.amount || 0), 0) - rec.discount);
    const tot = +$('#dlgForm [name=total]').value || 0, ok = Math.abs(s - tot) < 0.05;
    $('#itSum').innerHTML = `<span>${items.length} stavki${rec.discount ? ` · popust ${eur2(rec.discount)}` : ''}</span><span class="${ok ? 'up' : 'warn'}">Zbroj stavki ${eur2(s)} ${ok ? '✓ odgovara ukupnom' : `≠ ukupno ${eur2(tot)}, provjerite stavke`}</span>`;
  };
  $('#itBody').addEventListener('input', (e) => {
    const k = +e.target.closest('tr').dataset.k, f = e.target.dataset.f; if (!f) return;
    items[k][f] = f === 'amount' ? parseFloat(e.target.value) || 0 : e.target.value; sumItems();
  });
  $('#itBody').addEventListener('click', (e) => { if (e.target.closest('[data-rm]')) { e.preventDefault(); items.splice(+e.target.closest('tr').dataset.k, 1); drawItems(); } });
  $('#itAdd').onclick = (e) => { e.preventDefault(); items.push({ raw: '', name: '', quantity: 1, amount: 0, sub: 'Ostalo' }); drawItems(); };
  $('#dlgForm [name=total]').oninput = sumItems;
  drawItems();
  const f = $('#dlgForm');
  f.onsubmit = (e) => {
    const v = e.submitter && e.submitter.value;
    if (v === 'cancel') { dlg.classList.remove('wide'); return; }
    e.preventDefault();
    if (v === 'x') return;
    if (v === 'delete') {
      unlinkReceipt(rec); data.receipts = data.receipts.filter((x) => x.id !== rec.id);
      save(); dlg.close(); dlg.classList.remove('wide'); render(); toast('Račun obrisan.'); return;
    }
    const fd = new FormData(f);
    Object.assign(rec, { store: fd.get('store').trim(), date: fd.get('date'), total: r2(parseFloat(fd.get('total')) || 0), items: items.filter((i) => i.name || i.amount) });
    data.itemRules ||= {};
    for (const i of rec.items) { const k = itemKeyNorm(i.name); if (k && i.sub !== 'Ostalo') data.itemRules[k] = i.sub; }
    unlinkReceipt(rec);
    const link = fd.get('link');
    let t;
    if (link === 'new-card' || link === 'new-cash') {
      const cash = link === 'new-cash';
      t = { id: uid(), key: 'receipt-' + rec.id, source: 'Račun', date: rec.date, amount: -rec.total, desc: `${rec.store}${cash ? ' (gotovina)' : ''}`, category: ITEM_SUBCATS[rec.items[0]?.sub] || 'Ostalo', cashReceipt: cash, manualCat: true, awaitingCard: !cash };
      data.transactions.push(t);
    } else t = data.transactions.find((x) => x.id === link);
    if (t) { t.receiptId = rec.id; t.split = buildSplit(rec, t.amount); if (t.split) t.category = t.split[0].category; }
    rec.txId = t ? t.id : null;
    if (!data.receipts.some((x) => x.id === rec.id)) data.receipts.unshift(rec);
    save(); dlg.close(); dlg.classList.remove('wide');
    toast(`Račun spremljen: ${rec.items.length} stavki${t && t.source !== 'Račun' ? ', povezan s plaćanjem s izvoda' : ''}.`);
    render();
  };
  if (!dlg.open) dlg.showModal();
}

// Kad se kasnije učita izvod kartice, račun upisan kao "novi trošak" prebaci se na stvarnu transakciju.
function relinkReceipts() {
  let n = 0;
  for (const t of data.transactions.filter((x) => x.source === 'Račun' && x.awaitingCard)) {
    const rec = data.receipts.find((r) => r.id === t.receiptId); if (!rec) continue;
    const c = matchCandidates(rec).find((x) => x.source !== 'Račun' && !x.receiptId);
    if (!c) continue;
    c.receiptId = rec.id; c.split = buildSplit(rec, c.amount); if (c.split) c.category = c.split[0].category;
    rec.txId = c.id; data.transactions = data.transactions.filter((x) => x !== t); n++;
  }
  // Ručni / brzi unosi plaćeni karticom: kategorija, bilješka i oznake prelaze na plaćanje s izvoda.
  for (const t of data.transactions.filter((x) => x.source === 'Ručni unos' && x.awaitingCard && x.amount < 0)) {
    const c = matchCandidates({ id: '__m', date: t.date, total: -t.amount }).find((x) => !x.receiptId && !x.fromManual);
    if (!c) continue;
    c.category = t.category; c.manualCat = true; c.fromManual = true;
    if (t.note || t.desc) c.note = [t.desc, t.note].filter(Boolean).join(' – ');
    if (t.tags && t.tags.length) c.tags = [...new Set([...(c.tags || []), ...t.tags])];
    data.transactions = data.transactions.filter((x) => x !== t); n++;
  }
  return n;
}

function itemKey(name) { return name.toLowerCase().replace(/[\d.,%]+\s*(l|kg|g|ml|kom|x)?\b/g, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' '); }

function renderReceipts() {
  const recs = data.receipts || [];
  $('#rcHint').hidden = recs.length > 0;
  const month = recs.filter((r) => r.date.startsWith(curMonth));
  const bySub = {};
  for (const r of month) for (const i of r.items) bySub[i.sub] = (bySub[i.sub] || 0) + i.amount;
  const subs = Object.entries(bySub).sort((a, b) => b[1] - a[1]);
  $('#rcSubSum').textContent = month.length ? `${month.length} računa · ${eur(subs.reduce((s, x) => s + x[1], 0))}` : '';
  chart('chSub', { type: 'bar', data: { labels: subs.map((s) => s[0]), datasets: [{ data: subs.map((s) => s[1]), backgroundColor: subs.map((s) => subColor(s[0])), borderRadius: 5 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => eur2(c.raw) } } }, scales: { x: { ticks: { callback: tickEur } }, y: { grid: { display: false } } } } });
  const from = addMonths(curMonth, -2);
  const agg = {};
  for (const r of recs) if (ym(r.date) >= from && ym(r.date) <= curMonth) for (const i of r.items) {
    const k = itemKey(i.name); if (!k) continue;
    (agg[k] ||= { name: i.name, sum: 0, n: 0 }); agg[k].sum += i.amount; agg[k].n++;
  }
  const top = Object.values(agg).sort((a, b) => b.sum - a.sum).slice(0, 10), mx = top[0]?.sum || 1;
  $('#topItems').innerHTML = top.length ? top.map((t) => `<div class="bar-row"><span class="name" title="${esc(t.name)}">${esc(t.name)}</span><div class="track"><div class="fill" style="width:${(t.sum / mx) * 100}%"></div></div><span class="val">${eur2(t.sum)} <small class="muted">${t.n}×</small></span></div>`).join('') : '<div class="empty">Još nema skeniranih računa u tom razdoblju.</div>';
  $('#rcCount').textContent = recs.length ? `${recs.length} ukupno` : '';
  $('#rcList').innerHTML = recs.length ? recs.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60).map((r) => {
    const t = data.transactions.find((x) => x.receiptId === r.id);
    const st = !t ? '<span class="chip warn">nije povezan</span>' : t.source === 'Račun' ? (t.cashReceipt ? '<span class="chip ok">gotovina</span>' : statementCovers(r) ? '<span class="chip warn">plaćanje nije pronađeno – otvori i poveži</span>' : '<span class="chip warn">čeka izvod kartice</span>') : '<span class="chip ok">povezan s izvodom</span>';
    const cats = [...new Set(r.items.map((i) => i.sub))].slice(0, 3).map((s) => `<span class="chip">${esc(s)}</span>`).join('');
    return `<div class="rc" data-rid="${r.id}"><img src="${r.thumb}" alt=""><div class="i"><b>${esc(r.store)}</b> · ${eur2(r.total)}<br><span class="muted">${fmtDate(r.date)} · ${r.items.length} stavki</span><div class="chips">${st}${cats}</div></div></div>`;
  }).join('') : '<div class="empty">Još nema skeniranih računa. Pritisnite 📷 Račun.</div>';
  renderItemSearch();
}
$('#rcList').addEventListener('click', (e) => { const el = e.target.closest('[data-rid]'); if (el) openReceiptEditor(data.receipts.find((r) => r.id === el.dataset.rid), null); });
function renderItemSearch() {
  const q = $('#itemQ').value.trim().toLowerCase();
  if (!q) { $('#itemRes').innerHTML = ''; return; }
  const hits = [];
  for (const r of data.receipts || []) for (const i of r.items) if ((i.name + ' ' + (i.raw || '')).toLowerCase().includes(q)) hits.push({ ...i, date: r.date, store: r.store });
  hits.sort((a, b) => b.date.localeCompare(a.date));
  const sum = hits.reduce((s, h) => s + h.amount, 0), yr = hits.filter((h) => h.date.startsWith(curMonth.slice(0, 4))).reduce((s, h) => s + h.amount, 0);
  $('#itemRes').innerHTML = hits.length ? `<div class="tx-sum" style="margin-top:10px"><span><b>${hits.length}</b> kupnji</span><span>Ukupno <b>${eur2(sum)}</b></span><span>Ove godine <b>${eur2(yr)}</b></span><span>Prosječno <b>${eur2(sum / hits.length)}</b></span></div>
    <div class="table-wrap"><table class="tx"><tbody>${hits.slice(0, 50).map((h) => `<tr><td>${fmtDate(h.date)}</td><td>${esc(h.name)}</td><td><span class="src">${esc(h.store)}</span></td><td class="r">${eur2(h.amount)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Nema takvih artikala na skeniranim računima.</div>';
}
$('#itemQ').addEventListener('input', renderItemSearch);

// Postavke: Claude ključ
$('#clSave').onclick = async () => {
  const cfg = { key: $('#clKey').value.trim(), model: $('#clModel').value, mode: $('#clMode').value };
  if (cfg.mode === 'ocr') { setClaudeCfg({ ...cfg }); $('#clMsg').innerHTML = '<span class="up">Spremljeno: računi se čitaju besplatno na uređaju.</span>'; return; }
  if (!cfg.key) { $('#clMsg').innerHTML = '<span class="down">Za Claude upišite API ključ ili odaberite besplatno čitanje.</span>'; return; }
  $('#clMsg').textContent = 'Provjeravam…';
  try { await testKey(cfg); setClaudeCfg(cfg); $('#clMsg').innerHTML = '<span class="up">Ključ radi. Možete skenirati račune.</span>'; }
  catch (e) { $('#clMsg').innerHTML = `<span class="down">${esc(e.message)}</span>`; }
};
$('#clOff').onclick = () => { setClaudeCfg(null); $('#clKey').value = ''; $('#clMsg').innerHTML = '<span class="up">Ključ uklonjen s ovog uređaja.</span>'; };


// ---------- PITAJ CLAUDEA (sažetak za zalijepiti u Claude) ----------
const QUESTIONS = [
  'Analiziraj moj novčani tok i reci gdje najviše curi novac.',
  'Koliko mjesečno realno mogu štedjeti i ulagati?',
  'Hoću li stići pokriti planirane troškove na vrijeme?',
  'U što da uložim ušteđevinu na dulji rok uz mali rizik?',
  'Napravi mi plan da izađem iz minusa.',
];
function buildSummary(question) {
  const cov = coverageMonths();
  const ms = lastMonths(6).filter((m) => monthTx(m).length);
  const f0 = (v) => Math.round(v);
  const L = [];
  L.push(`Ovo je sažetak mojih osobnih financija iz aplikacije Moje financije (iznosi u EUR, odabrani mjesec: ${mLabel(curMonth)}).`);
  L.push('Prijenosi (otplata kartice, Revolut nadoplate, štednja, kredit) nisu računati kao prihod ni rashod.', '');
  L.push('## Mjeseci (prihodi / rashodi / saldo)');
  for (const m of ms) { const s = monthStats(m, cov); L.push(`- ${mLabel(m)}: ${f0(s.income)} / ${f0(s.expense)} / ${f0(s.net)}`); }
  const st = ms.map((m) => monthStats(m, cov));
  const cats = {}; const incs = {};
  for (const s of st) { for (const [c, v] of Object.entries(s.byCat)) cats[c] = (cats[c] || 0) + v; for (const [c, v] of Object.entries(s.byInc)) incs[c] = (incs[c] || 0) + v; }
  const n = st.length || 1;
  L.push('', `## Prosječni mjesečni rashodi po kategoriji (zadnjih ${n} mj) i ovaj mjesec`);
  const cur = monthStats(curMonth, cov);
  for (const [c, v] of Object.entries(cats).sort((a, b) => b[1] - a[1])) L.push(`- ${c}: prosjek ${f0(v / n)}, ovaj mjesec ${f0(cur.byCat[c] || 0)}${data.budgets[c] ? `, budžet ${f0(data.budgets[c])}` : ''}`);
  L.push('', `## Prosječni mjesečni prihodi po izvoru (zadnjih ${n} mj)`);
  for (const [c, v] of Object.entries(incs).sort((a, b) => b[1] - a[1])) L.push(`- ${c}: ${f0(v / n)}`);
  const mer = {}; for (const s of st) for (const [k, v] of Object.entries(s.byMerchant)) mer[k] = (mer[k] || 0) + v;
  L.push('', '## Najveći primatelji novca (zadnjih mjeseci ukupno)');
  for (const [k, v] of Object.entries(mer).sort((a, b) => b[1] - a[1]).slice(0, 10)) L.push(`- ${k}: ${f0(v)}`);
  const kam = data.transactions.filter((t) => /KAMATA PO PREKORA/i.test(t.desc) && ms.includes(ym(t.date))).length;
  if (kam) L.push('', `Napomena: kamata po prekoračenju (dozvoljeni minus) naplaćena je u ${kam} od zadnjih ${n} mjeseci.`);
  if (data.plans.length) {
    L.push('', '## Planirani veći troškovi');
    for (const p of data.plans) L.push(`- ${p.name}: iznos ${p.amount ? f0(p.amount) : 'nije upisan'}, rok ${fmtDate(p.due)}, ušteđeno ${f0(p.saved || 0)}`);
  }
  if (data.investments.length) {
    L.push('', '## Ulaganja');
    for (const i of data.investments) L.push(`- ${i.type}: ${i.name}, uloženo ${f0(i.invested)}, vrijednost ${f0(i.value ?? i.invested)}`);
  }
  const recs = (data.receipts || []).filter((r) => ms.includes(ym(r.date)));
  if (recs.length) {
    const by = {}; for (const r of recs) for (const i of r.items) by[i.sub] = (by[i.sub] || 0) + i.amount;
    L.push('', `## Skenirani računi (${recs.length}) – potrošnja po vrsti artikla`);
    for (const [k, v] of Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12)) L.push(`- ${k}: ${f0(v)}`);
  }
  L.push('', '## Pitanje', question || '[upišite svoje pitanje]');
  return L.join('\n');
}
$('#btnAsk').onclick = () => {
  openDialog(`<h3>🤖 Sažetak za Claudea</h3>
    <p class="muted small">1) Odaberite pitanje ili upišite svoje na dnu teksta. 2) Kopirajte. 3) Otvorite Claude, projekt <b>Budget</b>, novi razgovor i zalijepite.</p>
    <div class="ask-q">${QUESTIONS.map((q, i) => `<button class="btn sm ghost" data-q="${i}" value="x" formnovalidate>${esc(q)}</button>`).join('')}</div>
    <textarea class="ask-text" id="askText">${esc(buildSummary(''))}</textarea>
    <div class="act"><button class="btn ghost" value="cancel" formnovalidate>Zatvori</button><a class="btn ghost" href="https://claude.ai/new" target="_blank" rel="noopener">Otvori Claude</a><button class="btn" id="askCopy" value="x">Kopiraj</button></div>`, () => false);
  $('#dlgForm').onsubmit = (e) => { if (e.submitter && e.submitter.value === 'cancel') return; e.preventDefault(); };
  $$('#dlgForm [data-q]').forEach((b) => b.onclick = (e) => { e.preventDefault(); $('#askText').value = buildSummary(QUESTIONS[+b.dataset.q]); });
  $('#askCopy').onclick = async (e) => {
    e.preventDefault();
    try { await navigator.clipboard.writeText($('#askText').value); toast('Kopirano. Zalijepite u Claude (Ctrl+V).'); }
    catch { $('#askText').select(); document.execCommand('copy'); toast('Kopirano.'); }
  };
};
// ---------- sučelje za dodatne mogućnosti ----------
MT = installMeters({ get data() { return data; }, save, render, go, toast, openDialog, chart, esc, eur, eur2, fmtDate, uid, $ });
MT.wire();
FX = installFeatures({
  get data() { return data; }, save, render, go, toast, openDialog, monthStats, coverageMonths, effective, lastMonths, monthTx,
  get curMonth() { return curMonth; }, setMonth: (m) => { curMonth = m; }, setTxDay: (d) => { txDay = d; },
  chart, charts, tickEur, eur, eur2, pct, esc, uid, ym, addMonths, mLabel, mShort, fmtDate, catOptions, parseTags,
  merchantOf, $, $$, r2, chooseReceipt, startReceipt, applyChartTheme, renderTx, catColor, catIcon,
  EXPENSE_CATS, INCOME_CATS, TRANSFER_CAT, COVER_LABEL, ICON_PATHS,
});

// ---------- start ----------
$('#dlg').addEventListener('close', () => $('#dlg').classList.remove('wide'));
(async function init() {
  data.receipts ||= [];
  updateSyncState();
  const cfg = getGithubCfg();
  if (!cfg) seedPlans();
  if (cfg) {
    try {
      const r = await pullGithub(cfg); ghSha = r.sha;
      if (r.data && !data.transactions.length) { data = { ...emptyData(), ...r.data }; saveLocal(data); }
      else if (r.data && (r.data.updatedAt || '') > (data.updatedAt || '')) {
        // GitHub je noviji: uzmi njegove podatke, ali zadrži sve što postoji samo na ovom uređaju (npr. ako sinkronizacija nije radila)
        const added = mergeInto(r.data, data);
        data = { ...emptyData(), ...r.data }; saveLocal(data);
        if (added) { setTimeout(() => syncPush(true), 1500); toast(`Podaci s GitHuba preuzeti; ${added} unosa s ovog uređaja je sačuvano i poslano.`, 6000); }
      }
      else if (r.data && mergeMeters(r.data)) { saveLocal(data); setTimeout(() => syncPush(true), 1500); }
      pullReports(cfg).then((rep) => { if (rep.length) { data.reports = rep; saveLocal(data); if (view === 'investicije') renderReports(); } }).catch(() => {});
    } catch (e) { $('#syncState').textContent = '⚠️ GitHub nedostupan – radim lokalno'; }
  }
  seedPlans();
  if (data.transactions.length && !data.transactions.some((t) => t.date.startsWith(curMonth))) {
    curMonth = ym(data.transactions.reduce((a, t) => (t.date > a ? t.date : a), ''));
  }
  FX.init();
  go(FX.startView());
  initVersion();
  initBackup();
})();

// ---------- Automatska dnevna kopija u mapu na računalu ----------
async function autoBackup() {
  if (!backupSupported() || !data.transactions.length) return;
  try {
    const first = !backedUpToday();
    const r = await writeBackup(data);
    if (r.ok && (first || (r.app && !r.app.skipped))) toast(bkMsg(r));
    if (!r.ok && r.reason === 'dopustenje') askBackupPermission();
  } catch (e) { console.warn('Kopija', e); }
  renderBackup();
}
function bkMsg(r) {
  let t = `💾 Kopija podataka spremljena (${esc(r.file)})`;
  if (r.app?.ok && !r.app.skipped) t += ` + kopija aplikacije v${APP_VERSION} (${r.app.count} datoteka${r.app.missing?.length ? `; preskočeno: ${esc(r.app.missing.join(', '))}` : ''})`;
  if (r.app && !r.app.ok) t += `. ⚠️ Kopija aplikacije nije uspjela: ${esc(r.app.error || '')}`;
  return t + '.';
}
function askBackupPermission() {
  const el = toast(`💾 Za dnevnu kopiju u mapu „${esc(backupMeta().folder || '')}” potrebno je dopuštenje. <button class="btn sm" id="bkAllow">Dopusti</button>`, 15000);
  const b = document.getElementById('bkAllow');
  if (b) b.onclick = async () => { const r = await writeBackup(data, { ask: true }).catch(() => ({ ok: false })); $('#toast').hidden = true; if (r.ok) toast(bkMsg(r)); renderBackup(); };
}
async function renderBackup() {
  const box = $('#bkAuto'); if (!box) return;
  if (!backupSupported()) {
    $('#bkState').textContent = 'nije dostupno'; $('#bkState').className = 'pill';
    $('#bkInfo').innerHTML = 'Automatska kopija u mapu radi u <b>Chromeu ili Edgeu na računalu</b> (najbolje u instaliranoj aplikaciji). Na mobitelu koristite ručni izvoz ispod; podaci su ionako i na GitHubu.';
    ['#bkChoose', '#bkNow', '#bkOff'].forEach((s) => ($(s).hidden = true));
    return;
  }
  const m = backupMeta(); const on = await hasFolder();
  const when = m.last ? new Date(m.last).toLocaleString('hr-HR', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  $('#bkState').textContent = !on ? 'isključeno' : backedUpToday() ? '✓ danas spremljeno' : 'čeka';
  if (on && backedUpToday() && m.appSaved !== APP_VERSION) $('#bkState').textContent = '✓ podaci · aplikacija čeka';
  $('#bkState').className = 'pill ' + (!on ? '' : backedUpToday() ? 'ok' : 'warn');
  $('#bkInfo').innerHTML = on
    ? `Mapa: <b>${esc(m.folder)}</b> → podmapa <b>${BACKUP_SUBFOLDER}</b>.<br>• <b>Podaci</b>: svaki dan <code>financije-GGGG-MM-DD.json</code> (svi podaci i postavke, bez tokena i ključeva); tijekom dana se osvježava nakon izmjena. Čuva se zadnjih ${BACKUP_KEEP} dana.<br>• <b>Aplikacija</b>: cijela mapa <code>aplikacija-vX.Y.Z</code> pri svakoj novoj verziji (zadnjih 10 verzija).${when ? `<br>Zadnja kopija podataka: <b>${when}</b> (${esc(m.lastFile || '')})` : ''}${m.appSaved ? `<br>Kopija aplikacije: <b>${esc(m.appFolder || '')}</b>` : ''}`
    : 'Odaberite mapu (npr. <b>D:\\Budget</b>) i aplikacija će u nju svaki dan sama spremati kopiju podataka, a pri svakoj novoj verziji i kopiju cijele aplikacije.';
  $('#bkChoose').textContent = on ? '📁 Promijeni mapu' : '📁 Odaberi mapu';
  $('#bkNow').hidden = !on; $('#bkOff').hidden = !on;
}
function initBackup() {
  if ($('#bkChoose')) {
    $('#bkChoose').onclick = async () => {
      try { await chooseFolder(); const r = await writeBackup(data, { ask: true }); toast(r.ok ? bkMsg(r) : 'Mapa odabrana, ali spremanje nije dopušteno.', 7000); }
      catch (e) { if (e.name !== 'AbortError') toast('Greška: ' + esc(e.message)); }
      renderBackup();
    };
    $('#bkNow').onclick = async () => {
      try { const r = await writeBackup(data, { ask: true }); toast(r.ok ? bkMsg(r) : 'Spremanje nije dopušteno.', 7000); }
      catch (e) { toast('Greška: ' + esc(e.message)); }
      renderBackup();
    };
    $('#bkOff').onclick = async () => { await disableBackup(); toast('Automatska kopija isključena. Postojeće datoteke ostaju u mapi.'); renderBackup(); };
  }
  renderBackup();
  if (backupSupported()) {
    setTimeout(autoBackup, 3000);
    setInterval(() => { if (!backedUpToday()) autoBackup(); }, 30 * 60 * 1000); // ako aplikacija ostane otvorena preko ponoći
  }
}

function initVersion() {
  $('#appVerSide').textContent = versionLabel();
  $('#appVerSet').textContent = versionLabel();
  const u = new URL(location.href);
  if (u.searchParams.has('v')) { u.searchParams.delete('v'); history.replaceState(null, '', u.href); }
  const showRemote = (r) => { if (r?.version) $('#appVerRemote').textContent = r.version === APP_VERSION ? ' · najnovija' : ` · na GitHubu: v${r.version}`; };
  $('#btnCheckUpd').onclick = async () => {
    const b = $('#btnCheckUpd'); b.disabled = true; b.textContent = 'Provjeravam…';
    showRemote(await checkForUpdate({ manual: true, toast, esc }));
    b.disabled = false; b.textContent = '🔄 Provjeri ima li nove verzije';
  };
  setTimeout(() => checkForUpdate({ toast, esc }).then(showRemote), 1200);
}
