// Brojila: očitanja glavnih (kuća) i mojih (stan) brojila za struju, vodu i plin,
// izračun moje potrošnje i troška te podjela zajedničkih naknada (zadano pola-pola).
//
// Pravilo izračuna (po razdoblju između dva očitanja):
//  • stavke „po mojoj potrošnji” (radna energija, plin, vodne usluge): moja potrošnja × cijena
//  • stavke „pola-pola” (mrežarina, naknade, fiksni dijelovi): trošak cijele kuće × moj udio (zadano 50 %)
//    – po jedinici: potrošnja kuće (glavno brojilo) × cijena; mjesečne: broj mjeseci × cijena
//  • PDV po stavci; struja: radna energija iznad 3.000 kWh u polugodištu (kuća) × 1,35

export const UTIL = {
  el: { name: 'Struja', unit: 'kWh', icon: '⚡', color: '#f59e0b' },
  w: { name: 'Voda', unit: 'm³', icon: '💧', color: '#3b82f6' },
  g: { name: 'Plin', unit: 'm³', icon: '🔥', color: '#ef4444' },
};

// Cijene: provjereno 9. 12. 2026. (bez PDV-a)
export const DEFAULT_TARIFF = () => ({
  id: 't2026',
  from: '2026-01-01',
  note: 'Struja: Uredba NN 101/2026 (do 31. 3. 2027.), HERA NN 150/2025 (mreža od 1. 1. 2026.). Plin: HERA NN 101/2026 i 111/2026, subvencija Vlade NN 101/2026 (1. 10. 2026. – 31. 3. 2027.), HEP-Plin Osijek, TM2. Voda: Vodovod-Osijek od 1. 1. 2026. (iz najave cjenika – usporedite sa svojim računom).',
  el: [
    { n: 'Radna energija – viša tarifa (VT)', u: 'VT', p: 0.097189, s: 'moje', v: 13, energy: true },
    { n: 'Radna energija – niža tarifa (NT)', u: 'NT', p: 0.047688, s: 'moje', v: 13, energy: true },
    { n: 'Opskrbna naknada', u: 'mj', p: 0.982, s: 'pola', v: 13 },
    { n: 'Distribucija (mrežarina) – VT', u: 'VT', p: 0.044446, s: 'pola', v: 13 },
    { n: 'Distribucija (mrežarina) – NT', u: 'NT', p: 0.020514, s: 'pola', v: 13 },
    { n: 'Prijenos (mrežarina) – VT', u: 'VT', p: 0.021256, s: 'pola', v: 13 },
    { n: 'Prijenos (mrežarina) – NT', u: 'NT', p: 0.008175, s: 'pola', v: 13 },
    { n: 'Naknada za obračunsko mjerno mjesto', u: 'mj', p: 1.983, s: 'pola', v: 13 },
    { n: 'Naknada za obnovljive izvore (OIE)', u: 'kWh', p: 0.013239, s: 'pola', v: 13 },
  ],
  elLimit: 3000, elSurcharge: 35,
  g: [
    { n: 'Plin – trošak nabave', u: 'kWh', p: 0.0394, s: 'moje', v: 5 },
    { n: 'Plin – trošak opskrbe', u: 'kWh', p: 0.0086, s: 'moje', v: 5 },
    { n: 'Subvencija Vlade RH', u: 'kWh', p: -0.0074, s: 'moje', v: 5 },
    { n: 'Distribucija plina (mrežarina)', u: 'kWh', p: 0.0058, s: 'pola', v: 5 },
    { n: 'Fiksna mjesečna naknada (Ts2)', u: 'mj', p: 1.33, s: 'pola', v: 5 },
  ],
  w: [
    { n: 'Vodne usluge – varijabilni dio (vodoopskrba, odvodnja, pročišćavanje)', u: 'm3', p: 2.57, s: 'moje', v: 13 },
    { n: 'Fiksni dio cijene vodnih usluga', u: 'mj', p: 5.01, s: 'pola', v: 13 },
    { n: 'Naknada za korištenje voda', u: 'm3', p: 0.30, s: 'pola', v: 0 },
    { n: 'Naknada za zaštitu voda', u: 'm3', p: 0.13, s: 'pola', v: 0 },
    { n: 'Naknada za razvoj', u: 'm3', p: 0.18, s: 'pola', v: 0 },
  ],
});

const SOURCES = [
  ['HEP Elektra – tarifne stavke kućanstvo', 'https://www.hep.hr/elektra/kucanstvo/tarifne-stavke-cijene/1547'],
  ['HEP ODS – mrežarina kućanstvo od 1. 1. 2026.', 'https://www.hep.hr/ods/kupci/kucanstvo/tarifne-stavke-cijene/160'],
  ['Uredba NN 101/2026 (cijena struje)', 'https://narodne-novine.nn.hr/clanci/sluzbeni/2026_09_101_1209.html'],
  ['HERA – javna usluga opskrbe plinom (NN 101/2026)', 'https://www.zakon.hr/c/vijest/1420949/nn-101-2026-%2811.9.2026.%29%2C-odluka-o-iznosu-tarifnih-stavki-za-javnu-uslugu-opskrbe-plinom-za-razdoblje-od-1.-listopada-do-31.-prosinca-2026.-godine'],
  ['Vodovod-Osijek – odluka i cjenik od 1. 1. 2026.', 'https://vodovod.com/odluka-i-cjenik-vodnih-usluga-grad-osijek-objava-1-sijecnja-2026'],
];

export function installMeters(A) {
  const { $, esc, eur, eur2, fmtDate, uid } = A;
  const M = () => {
    const d = A.data;
    d.meters ||= {};
    d.meters.readings ||= [];
    d.meters.tariffs ||= [DEFAULT_TARIFF()];
    d.meters.cfg = { share: 50, vtShare: 60, gasKwh: 9.25, remindDay: 10, remindTime: '18:00', ...(d.meters.cfg || {}) };
    return d.meters;
  };
  let selUtil = 'el', selPeriod = null;
  const n = (v) => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v);
  const num = (v, d = 1) => new Intl.NumberFormat('hr-HR', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v);
  const MON = ['sij', 'velj', 'ožu', 'tra', 'svi', 'lip', 'srp', 'kol', 'ruj', 'lis', 'stu', 'pro'];
  const MONL = ['siječanj', 'veljača', 'ožujak', 'travanj', 'svibanj', 'lipanj', 'srpanj', 'kolovoz', 'rujan', 'listopad', 'studeni', 'prosinac'];
  const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const sorted = () => [...M().readings].sort((a, b) => a.date.localeCompare(b.date));

  // obračunski mjesec razdoblja = mjesec sredine razdoblja
  const periodMonth = (from, to) => { const m = new Date((new Date(from).getTime() + new Date(to).getTime()) / 2); return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`; };
  const monthLabel = (ym) => `${MONL[+ym.slice(5) - 1]} ${ym.slice(0, 4)}.`;
  const monthShort = (ym) => `${MON[+ym.slice(5) - 1]} ${ym.slice(2, 4)}`;

  // razlika dvaju očitanja s obzirom na zamjenu brojila
  function delta(prev, cur, side, key) {
    const a = prev?.[side]?.[key], b = cur?.[side]?.[key];
    if (b === null || b === undefined) return null;
    const reset = cur.reset?.[`${side}.${key}`];
    const start = reset !== undefined ? reset : a;
    if (start === null || start === undefined) return null;
    const d = b - start;
    return d < 0 ? null : d;
  }

  // ---------- izračun razdoblja ----------
  function tariffFor(date) {
    const ts = [...M().tariffs].sort((a, b) => a.from.localeCompare(b.from));
    let t = null; for (const x of ts) if (x.from <= date) t = x;
    return t;
  }
  function halfYearStart(date) { // polugodište za prag 3.000 kWh: 1. 4. – 30. 9. i 1. 10. – 31. 3.
    const y = +date.slice(0, 4), m = +date.slice(5, 7);
    if (m >= 4 && m <= 9) return `${y}-04-01`;
    return m >= 10 ? `${y}-10-01` : `${y - 1}-10-01`;
  }

  function periods() {
    const r = sorted(), cfg = M().cfg, out = [];
    for (let i = 1; i < r.length; i++) {
      const p = r[i - 1], c = r[i];
      const d = days(p.date, c.date); if (d <= 0) continue;
      const mine = { el: delta(p, c, 'mine', 'el'), w: delta(p, c, 'mine', 'w'), g: delta(p, c, 'mine', 'g') };
      // glavno brojilo struje: jedno stanje (dijeli se na VT/NT prema postavci); starija očitanja s VT i NT i dalje rade
      let hEl = delta(p, c, 'main', 'el'), hVT = null, hNT = null;
      if (hEl === null) { const v = delta(p, c, 'main', 'elVT'), nn = delta(p, c, 'main', 'elNT'); if (v !== null && nn !== null) { hVT = v; hNT = nn; hEl = v + nn; } }
      if (hEl !== null && hVT === null) { hVT = hEl * cfg.vtShare / 100; hNT = hEl - hVT; }
      const house = { el: hEl, w: delta(p, c, 'main', 'w'), g: delta(p, c, 'main', 'g') };
      out.push({ from: p.date, to: c.date, days: d, month: periodMonth(p.date, c.date), mine, house, hVT, hNT, id: c.id });
    }
    // prag 3.000 kWh (kuća) u polugodištu
    const acc = {};
    for (const x of out) {
      const k = halfYearStart(x.to);
      const before = acc[k] || 0, hk = x.house.el;
      x.elOver = 0;
      if (hk !== null) { const t = tariffFor(x.to); const lim = t?.elLimit || 3000; const over = Math.max(0, before + hk - Math.max(lim, before)); x.elOver = hk > 0 ? Math.min(1, over / hk) : 0; acc[k] = before + hk; }
    }
    out.forEach(cost);
    return out;
  }

  function cost(x) {
    const t = tariffFor(x.to), cfg = M().cfg, sh = cfg.share / 100, months = x.days / (365.25 / 12);
    x.cost = null; x.lines = { el: [], w: [], g: [] };
    if (!t) return;
    const myEl = x.mine.el, myVT = myEl !== null ? myEl * cfg.vtShare / 100 : null, myNT = myEl !== null ? myEl - myVT : null;
    const kwhPerM3 = cfg.gasKwh;
    const qty = {
      el: { mine: { VT: myVT, NT: myNT, kWh: myEl }, house: { VT: x.hVT, NT: x.hNT, kWh: x.house.el } },
      g: { mine: { kWh: x.mine.g !== null ? x.mine.g * kwhPerM3 : null }, house: { kWh: x.house.g !== null ? x.house.g * kwhPerM3 : null } },
      w: { mine: { m3: x.mine.w }, house: { m3: x.house.w } },
    };
    const tot = { el: 0, w: 0, g: 0 }, ok = { el: x.mine.el !== null, w: x.mine.w !== null, g: x.mine.g !== null };
    x.noMain = { el: x.house.el === null, w: x.house.w === null, g: x.house.g === null };
    for (const u of ['el', 'g', 'w']) {
      if (!ok[u]) continue;
      for (const c of t[u] || []) {
        let q, whose, part;
        if (c.u === 'mj') { q = months; whose = 'kuća'; part = c.s === 'pola' ? sh : 1; }
        else if (c.s === 'moje') { q = qty[u].mine[c.u]; whose = 'moje'; part = 1; }
        else { q = qty[u].house[c.u]; whose = 'kuća'; part = sh; if (q === null || q === undefined) { q = qty[u].mine[c.u]; whose = 'moje'; part = 1; } }
        if (q === null || q === undefined) continue;
        let price = c.p;
        if (u === 'el' && c.energy && x.elOver > 0) price = c.p * (1 + (t.elSurcharge || 35) / 100 * x.elOver);
        const gross = q * price * (1 + (c.v || 0) / 100), my = gross * part;
        x.lines[u].push({ n: c.n, q, unit: c.u, price, vat: c.v, gross, my, whose, part });
        tot[u] += my;
      }
    }
    x.cost = { ...tot, total: tot.el + tot.w + tot.g };
  }

  // mjesečni zbroj: potrošnja i trošak razdoblja raspoređuju se po kalendarskim mjesecima prema broju dana
  function monthly(ps) {
    const m = {};
    const blank = (k) => ({ month: k, mine: { el: 0, w: 0, g: 0 }, house: { el: 0, w: 0, g: 0 }, hasHouse: { el: false, w: false, g: false }, cost: { el: 0, w: 0, g: 0, total: 0 }, hasCost: false, days: 0 });
    for (const x of ps) {
      const share = {}; let d = new Date(x.from + 'T12:00:00'); const end = new Date(x.to + 'T12:00:00');
      while (d < end) { const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; share[k] = (share[k] || 0) + 1; d.setDate(d.getDate() + 1); }
      for (const [k, nd] of Object.entries(share)) {
        const f = nd / x.days, o = (m[k] ||= blank(k));
        o.days += nd;
        for (const u of ['el', 'w', 'g']) {
          if (x.mine[u] !== null) o.mine[u] += x.mine[u] * f;
          if (x.house[u] !== null) { o.house[u] += x.house[u] * f; o.hasHouse[u] = true; }
        }
        if (x.cost) { o.hasCost = true; for (const c of ['el', 'w', 'g', 'total']) o.cost[c] += x.cost[c] * f; }
      }
    }
    for (const o of Object.values(m)) { const dim = new Date(+o.month.slice(0, 4), +o.month.slice(5), 0).getDate(); o.full = o.days >= dim - 1; }
    return Object.values(m).sort((a, b) => a.month.localeCompare(b.month));
  }

  // ---------- prikaz ----------
  function render() {
    const m = M(), r = sorted(), ps = periods(), mo = monthly(ps);
    const last = r.at(-1), lastP = ps.at(-1);
    if (!selPeriod || !ps.find((x) => x.id === selPeriod)) selPeriod = lastP?.id || null;
    // zaglavlje
    const next = nextReminder();
    $('#mtHead').innerHTML = `
      <div><h3 style="margin:0">Očitanje brojila</h3>
      <div class="muted small">${last ? `Zadnje očitanje: <b>${fmtDate(last.date)}</b> · ` : ''}Sljedeće: <b>${next.getDate()}. ${next.getMonth() + 1}. ${next.getFullYear()}.</b>${dueNow() ? ' · <span class="mt-due">vrijeme je za očitanje</span>' : ''}</div></div>
      <div class="row-btns"><button class="btn" id="mtAdd">＋ Novo očitanje</button><button class="btn ghost" id="mtIcs">⏰ Podsjetnik ${m.cfg.remindDay}. u mjesecu</button></div>`;
    $('#mtAdd').onclick = () => openReading();
    $('#mtIcs').onclick = () => downloadIcs();

    if (!ps.length) {
      $('#mtKpis').innerHTML = '';
      $('#mtEmpty').hidden = false;
      ['#mtCharts', '#mtBill', '#mtYear'].forEach((s) => ($(s).hidden = true));
    } else {
      $('#mtEmpty').hidden = true;
      ['#mtCharts', '#mtBill', '#mtYear'].forEach((s) => ($(s).hidden = false));
      renderKpis(lastP, mo);
      renderBill(ps);
      renderCharts(mo);
      renderYear(mo);
    }
    renderReadings(r);
    renderTariff();
    renderCfg();
  }

  function renderKpis(p, mo) {
    // isto razdoblje prošle godine (po danima, iz mjesečne raspodjele)
    const py = (u) => { let s = 0, ok = false; const share = {}; let d = new Date(p.from + 'T12:00:00'); const end = new Date(p.to + 'T12:00:00'); while (d < end) { const k = `${d.getFullYear() - 1}-${String(d.getMonth() + 1).padStart(2, '0')}`; share[k] = (share[k] || 0) + 1; d.setDate(d.getDate() + 1); } for (const [k, nd] of Object.entries(share)) { const o = mo.find((x) => x.month === k); if (o && o.days) { s += o.mine[u] * nd / o.days; ok = true; } } return ok ? s : null; };
    const k = (u) => {
      const v = p.mine[u], h = p.house[u], U = UTIL[u];
      const share = v !== null && h ? ` · ${num(v / h * 100, 0)} % kuće` : '';
      const pv = py(u); const yoy = pv && v !== null ? (v / pv - 1) * 100 : null;
      return `<div class="kpi mt-k" style="--glow:${U.color}22"><div class="l">${U.icon} ${U.name} · zadnje razdoblje</div><div class="v">${v === null ? '—' : num(v, u === 'el' ? 0 : 2)} <small>${U.unit}</small></div>
        <div class="d">${p.cost && p.lines[u].length ? `<b>${eur2(p.cost[u])}</b>` : ''}${share}${yoy !== null ? ` · <span class="${yoy > 0 ? 'neg' : 'pos'}">${yoy > 0 ? '▲' : '▼'} ${num(Math.abs(yoy), 0)} %</span> nego lani` : ''}</div></div>`;
    };
    $('#mtKpis').innerHTML = k('el') + k('w') + k('g') + `<div class="kpi"><div class="l">Moj trošak · zadnje razdoblje</div><div class="v">${p.cost ? eur2(p.cost.total) : '—'}</div><div class="d">${fmtDate(p.from)} – ${fmtDate(p.to)} (${p.days} dana)</div></div>`;
  }

  function renderBill(ps) {
    const p = ps.find((x) => x.id === selPeriod) || ps.at(-1);
    const opts = [...ps].reverse().map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${fmtDate(x.from)} – ${fmtDate(x.to)} (${x.days} dana)</option>`).join('');
    const sh = M().cfg.share;
    let html = `<div class="card-h"><h3>Moj račun</h3><select id="mtPer">${opts}</select></div>`;
    if (!p.cost) { html += `<p class="muted">Za ovo razdoblje nema unesenih cijena (cijene vrijede od ${fmtDate(M().tariffs.map((t) => t.from).sort()[0])}). Prikazana je samo potrošnja.</p>`; }
    for (const u of ['el', 'w', 'g']) {
      const L = p.lines[u], U = UTIL[u];
      if (!L.length) continue;
      const qU = (l) => (l.unit === 'mj' ? 'mj.' : l.unit === 'VT' || l.unit === 'NT' ? `kWh ${l.unit}` : l.unit === 'm3' ? 'm³' : 'kWh');
      html += `<div class="mt-bill"><div class="mt-bh"><b>${U.icon} ${U.name}</b><span class="muted small">moje: ${p.mine[u] === null ? '—' : num(p.mine[u], 2) + ' ' + U.unit}${p.house[u] !== null ? ` · kuća: ${num(p.house[u], 2)} ${U.unit}` : ''}${u === 'el' ? ` · ${M().cfg.vtShare} % VT / ${100 - M().cfg.vtShare} % NT${p.elOver > 0 ? ` · ${num(p.elOver * 100, 0)} % iznad praga 3.000 kWh (+35 %)` : ''}` : ''}</span><b class="r">${eur2(p.cost[u])}</b></div>
        <div class="table-wrap"><table class="mt-tbl"><thead><tr><th>Stavka</th><th class="r">Količina</th><th class="r">Cijena</th><th class="r">PDV</th><th class="r">Ukupno</th><th class="r">Moj dio</th></tr></thead><tbody>
        ${L.map((l) => `<tr><td>${esc(l.n)}<div class="muted small">${l.whose === 'moje' ? 'po mojoj potrošnji' : l.part === 1 ? 'cijeli iznos' : `fiksni iznos kuće – moj dio ${sh} %`}</div></td><td class="r">${num(l.q, 2)} ${qU(l)}</td><td class="r">${l.price.toFixed(4).replace('.', ',')}</td><td class="r">${l.vat} %</td><td class="r">${eur2(l.gross)}</td><td class="r"><b>${eur2(l.my)}</b></td></tr>`).join('')}
        </tbody></table></div></div>`;
    }
    if (p.cost) html += `<div class="mt-total"><span>Ukupno moj dio za razdoblje</span><b>${eur2(p.cost.total)}</b></div>`;
    $('#mtBill').innerHTML = html;
    $('#mtPer').onchange = (e) => { selPeriod = e.target.value; renderBill(periods()); };
  }

  function movingAvg(arr, k = 12) { return arr.map((_, i) => { const s = arr.slice(Math.max(0, i - k + 1), i + 1).filter((v) => v !== null); return i >= k - 1 && s.length ? s.reduce((a, b) => a + b, 0) / s.length : null; }); }

  function renderCharts(moAll) {
    const mo = moAll.filter((x) => x.full); // samo cijeli mjeseci (bez nepotpunog prvog/zadnjeg)
    const u = selUtil, U = UTIL[u];
    $$('#mtTabs button').forEach((b) => b.classList.toggle('on', b.dataset.u === u));
    const last = mo.slice(-36), labels = last.map((x) => monthShort(x.month));
    const mine = last.map((x) => +x.mine[u].toFixed(2));
    const rest = last.map((x) => (x.hasHouse[u] ? Math.max(0, +(x.house[u] - x.mine[u]).toFixed(2)) : null));
    const allMine = mo.map((x) => x.mine[u]); const avg = movingAvg(allMine).slice(-36);
    A.chart('mtChUse', {
      type: 'bar',
      data: { labels, datasets: [
        { label: 'Moja potrošnja', data: mine, backgroundColor: U.color, borderRadius: 4, stack: 's', order: 2 },
        ...(rest.some((v) => v !== null) ? [{ label: 'Ostatak kuće', data: rest, backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--line').trim() || '#d4d4d8', borderRadius: 4, stack: 's', order: 3 }] : []),
        { label: 'Prosjek 12 mj. (trend)', data: avg.map((v) => (v === null ? null : +v.toFixed(2))), type: 'line', borderColor: getComputedStyle(document.documentElement).getPropertyValue('--fg').trim(), borderWidth: 2, pointRadius: 0, tension: 0.35, order: 1 },
      ] },
      options: { maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${num(c.parsed.y, 2)} ${U.unit}` } } }, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, title: { display: true, text: U.unit } } } },
    });
    // usporedba po godinama
    const years = [...new Set(mo.map((x) => x.month.slice(0, 4)))].slice(-4);
    const pal = ['#a1a1aa', '#60a5fa', '#34d399', U.color];
    A.chart('mtChYoY', {
      type: 'line',
      data: { labels: MON, datasets: years.map((y, i) => ({ label: y, data: MON.map((_, mi) => { const o = mo.find((x) => x.month === `${y}-${String(mi + 1).padStart(2, '0')}`); return o ? +o.mine[u].toFixed(2) : null; }), borderColor: pal[pal.length - years.length + i], backgroundColor: pal[pal.length - years.length + i], tension: 0.3, spanGaps: true, borderWidth: i === years.length - 1 ? 3 : 1.5, pointRadius: 2 })) },
      options: { maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${num(c.parsed.y, 2)} ${U.unit}` } } }, scales: { y: { title: { display: true, text: U.unit } } } },
    });
    // trošak
    const withCost = mo.filter((x) => x.hasCost).slice(-24);
    $('#mtCostWrap').hidden = !withCost.length;
    if (withCost.length) A.chart('mtChCost', {
      type: 'bar',
      data: { labels: withCost.map((x) => monthShort(x.month)), datasets: ['el', 'w', 'g'].map((k) => ({ label: UTIL[k].name, data: withCost.map((x) => +x.cost[k].toFixed(2)), backgroundColor: UTIL[k].color, borderRadius: 4, stack: 'c' })) },
      options: { maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${eur2(c.parsed.y)}`, footer: (it) => `Ukupno: ${eur2(it.reduce((a, b) => a + b.parsed.y, 0))}` } } }, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v) => v + ' €' } } } },
    });
  }

  function renderYear(mo) {
    const ys = {};
    for (const x of mo) { const y = x.month.slice(0, 4); const o = (ys[y] ||= { el: 0, w: 0, g: 0, n: 0, cost: 0, hasCost: false }); o.el += x.mine.el; o.w += x.mine.w; o.g += x.mine.g; if (x.full) o.n++; if (x.hasCost) { o.cost += x.cost.total; o.hasCost = true; } }
    const rows = Object.entries(ys).sort((a, b) => b[0].localeCompare(a[0]));
    const tr = (v, p) => (p ? `<span class="${v > p ? 'neg' : 'pos'} small"> ${v > p ? '▲' : '▼'}${num(Math.abs(v / p - 1) * 100, 0)} %</span>` : '');
    $('#mtYearBody').innerHTML = rows.map(([y, o], i) => { const p = rows[i + 1]?.[1]; const full = o.n >= 12; return `<tr><td><b>${y}.</b>${full ? '' : ` <span class="muted small">(${o.n ? o.n + ' cijelih mj.' : 'nepotpuno'})</span>`}</td><td class="r">${num(o.el, 0)} kWh${full && p?.n >= 12 ? tr(o.el, p.el) : ''}</td><td class="r">${num(o.w, 1)} m³${full && p?.n >= 12 ? tr(o.w, p.w) : ''}</td><td class="r">${num(o.g, 0)} m³${full && p?.n >= 12 ? tr(o.g, p.g) : ''}</td><td class="r">${o.hasCost ? eur(o.cost) : '—'}</td></tr>`; }).join('');
  }

  function renderReadings(r) {
    const rows = [...r].reverse().slice(0, 400);
    const v = (x, side, k) => { const val = x[side]?.[k]; const rs = x.reset?.[`${side}.${k}`]; return val === null || val === undefined ? '<span class="muted">—</span>' : num(val, 3) + (rs !== undefined ? ' <span class="pill sm" title="Novo brojilo, početno stanje ' + num(rs, 3) + '">novo</span>' : ''); };
    const hasMain = r.some((x) => x.main && Object.keys(x.main).length);
    $('#mtReadHead').innerHTML = `<tr><th>Datum</th>${hasMain ? '<th class="r">Glavno<br>struja</th>' : ''}<th class="r">Struja<br>kWh</th>${hasMain ? '<th class="r">Glavno<br>voda</th>' : ''}<th class="r">Voda<br>m³</th>${hasMain ? '<th class="r">Glavno<br>plin</th>' : ''}<th class="r">Plin<br>m³</th><th>Napomena</th><th></th></tr>`;
    $('#mtReadBody').innerHTML = rows.map((x) => `<tr data-rid="${x.id}"><td>${fmtDate(x.date)}</td>${hasMain ? `<td class="r">${x.main?.el === undefined && x.main?.elVT !== undefined ? num(x.main.elVT + (x.main.elNT || 0), 3) : v(x, 'main', 'el')}</td>` : ''}<td class="r"><b>${v(x, 'mine', 'el')}</b></td>${hasMain ? `<td class="r">${v(x, 'main', 'w')}</td>` : ''}<td class="r"><b>${v(x, 'mine', 'w')}</b></td>${hasMain ? `<td class="r">${v(x, 'main', 'g')}</td>` : ''}<td class="r"><b>${v(x, 'mine', 'g')}</b></td><td class="muted small">${esc(x.note || '')}</td><td class="r nowrap"><button class="icon-btn sm" data-redit title="Uredi">✎</button><button class="icon-btn sm" data-rdel title="Obriši">🗑</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Još nema očitanja.</td></tr>';
    $('#mtReadSub').textContent = r.length ? `${r.length} očitanja · ${fmtDate(r[0].date)} – ${fmtDate(r.at(-1).date)}` : '';
  }

  function renderTariff() {
    const ts = [...M().tariffs].sort((a, b) => b.from.localeCompare(a.from)), t = ts[0];
    const sh = M().cfg.share;
    const sec = (u, title) => `<div class="mt-tg"><b>${UTIL[u].icon} ${title}</b>${t[u].map((c) => `<div class="mt-tr"><span>${esc(c.n)} <span class="muted small">· ${c.u === 'mj' && c.s === 'pola' ? `fiksno, moj dio ${sh} %` : 'po mojoj potrošnji'}</span></span><span class="r nowrap">${String(c.p).replace('.', ',')} €/${c.u === 'mj' ? 'mj.' : c.u === 'm3' ? 'm³' : c.u === 'VT' || c.u === 'NT' ? 'kWh' : 'kWh'} <span class="muted small">+${c.v} % PDV</span></span></div>`).join('')}</div>`;
    const withVat = (u, flt) => t[u].filter(flt).reduce((a, c) => a + c.p * (1 + c.v / 100), 0);
    $('#mtTariff').innerHTML = `<div class="card-h"><h3>Cijene</h3><div class="row-btns"><button class="btn sm ghost" id="mtTEdit">✎ Uredi cijene</button><button class="btn sm ghost" id="mtTNew">＋ Nove cijene od…</button></div></div>
      <p class="muted small">Vrijede od <b>${fmtDate(t.from)}</b>${ts.length > 1 ? ` · ranije cijene: ${ts.slice(1).map((x) => fmtDate(x.from)).join(', ')}` : ''}. Cijene su bez PDV-a; PDV se dodaje po stavci.</p>
      <div class="mt-sum"><div><span class="muted small">Struja VT s PDV-om</span><b>${withVat('el', (c) => c.u === 'VT' || c.u === 'kWh').toFixed(4).replace('.', ',')} €/kWh</b></div><div><span class="muted small">Struja NT s PDV-om</span><b>${withVat('el', (c) => c.u === 'NT' || c.u === 'kWh').toFixed(4).replace('.', ',')} €/kWh</b></div><div><span class="muted small">Plin s PDV-om</span><b>${(withVat('g', (c) => c.u === 'kWh') * M().cfg.gasKwh).toFixed(3).replace('.', ',')} €/m³</b></div><div><span class="muted small">Voda s PDV-om i naknadama</span><b>${withVat('w', (c) => c.u === 'm3').toFixed(3).replace('.', ',')} €/m³</b></div></div>
      ${sec('el', 'Struja (HEP Elektra, tarifni model Bijeli)')}${sec('g', `Plin (HEP-Plin Osijek, 1 m³ = ${String(M().cfg.gasKwh).replace('.', ',')} kWh)`)}${sec('w', 'Voda (Vodovod-Osijek)')}
      <p class="muted small" style="margin-top:10px">${esc(t.note || '')}</p>
      <div class="muted small">Izvori: ${SOURCES.map(([a, h]) => `<a href="${h}" target="_blank" rel="noopener">${esc(a)}</a>`).join(' · ')}</div>`;
    $('#mtTEdit').onclick = () => openTariff(t);
    $('#mtTNew').onclick = () => { const c = JSON.parse(JSON.stringify(t)); c.id = uid(); c.from = todayISO(); c.note = ''; openTariff(c, true); };
  }

  function renderCfg() {
    const c = M().cfg;
    $('#mtCfg').innerHTML = `<h3>Postavke brojila</h3><div class="form mt-cfg">
      <label>Moj udio u fiksnim mjesečnim naknadama kuće (%)<input type="number" id="mtShare" min="0" max="100" step="1" value="${c.share}"><span class="muted small">Opskrbna naknada, mjerno mjesto, fiksna naknada za plin i fiksni dio vode dijele se u ovom omjeru (zadano pola-pola). Naknade koje se plaćaju po kWh/m³ (mrežarina, OIE, naknade za vode) računaju se prema vašoj potrošnji.</span></label>
      <label>Udio više tarife (VT) u potrošnji struje (%)<input type="number" id="mtVt" min="0" max="100" step="1" value="${c.vtShare}"><span class="muted small">Brojilo se očitava kao jedno stanje; potrošnja se dijeli na VT i NT u ovom omjeru (zadano 60 % VT, 40 % NT).</span></label>
      <label>Plin: kWh po m³ (s računa HEP-Plina)<input type="number" id="mtGas" min="5" max="15" step="0.001" value="${c.gasKwh}"></label>
      <label>Podsjetnik za očitanje: dan u mjesecu<input type="number" id="mtDay" min="1" max="28" value="${c.remindDay}"></label>
      <label>Vrijeme podsjetnika<input type="time" id="mtTime" value="${c.remindTime}"></label>
    </div>
    <div class="row-btns" style="margin-top:10px"><label class="btn ghost sm">⬆️ Uvezi povijest (.json)<input type="file" id="mtImport" accept=".json,application/json" hidden></label><button class="btn ghost sm" id="mtExport">💾 Izvezi očitanja (.csv)</button></div>`;
    const bind = (id, key, f = (v) => +v) => ($(id).onchange = (e) => { M().cfg[key] = f(e.target.value); A.save(); render(); });
    bind('#mtShare', 'share'); bind('#mtVt', 'vtShare'); bind('#mtGas', 'gasKwh'); bind('#mtDay', 'remindDay'); bind('#mtTime', 'remindTime', (v) => v);
    $('#mtImport').onchange = (e) => e.target.files[0] && importJson(e.target.files[0]);
    $('#mtExport').onclick = exportCsv;
  }

  // ---------- unos očitanja ----------
  // upisuju se samo moja brojila (glavna brojila se ne očitavaju)
  const FIELDS = [
    ['el', 'Struja (kWh)', [['mine', 'el', 'Stanje brojila']]],
    ['w', 'Voda (m³)', [['mine', 'w', 'Stanje brojila']]],
    ['g', 'Plin (m³)', [['mine', 'g', 'Stanje brojila']]],
  ];
  function prevOf(date, excludeId, side, key) {
    const r = sorted().filter((x) => x.id !== excludeId && x.date < date && x[side]?.[key] !== null && x[side]?.[key] !== undefined);
    return r.length ? r.at(-1)[side][key] : null;
  }
  function openReading(rec = null) {
    const date = rec?.date || todayISO();
    const val = (s, k) => (rec?.[s]?.[k] ?? '');
    const html = `<h3>${rec ? 'Uredi očitanje' : 'Novo očitanje brojila'}</h3>
      <label>Datum očitanja<input type="date" name="date" value="${date}" required></label>
      <p class="muted small" style="margin:4px 0 8px">Upišite stanja svojih brojila. Ispod polja vidite prethodno stanje i potrošnju.</p>
      ${FIELDS.map(([u, t, fs]) => `<fieldset class="mt-fs"><legend>${UTIL[u].icon} ${t}</legend><div class="mt-grid one">${fs.map(([s, k, l]) => `<label>${l}<input type="number" step="0.001" min="0" inputmode="decimal" name="${s}.${k}" value="${val(s, k)}"><span class="muted small mt-hint" data-h="${s}.${k}"></span><span class="mt-reset" data-rs="${s}.${k}" hidden>Novo brojilo? Početno stanje: <input type="number" step="0.001" min="0" name="reset.${s}.${k}" value="${rec?.reset?.[`${s}.${k}`] ?? 0}"></span></label>`).join('')}</div></fieldset>`).join('')}
      <label>Napomena<input name="note" value="${esc(rec?.note || '')}" placeholder="npr. zamijenjeno brojilo"></label>
      <div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`;
    A.openDialog(html, (fd) => {
      const r = rec || { id: uid() };
      r.date = fd.get('date'); r.main ||= {}; r.mine = {}; r.reset = Object.fromEntries(Object.entries(r.reset || {}).filter(([k]) => k.startsWith('main.'))); r.note = fd.get('note') || '';
      for (const [, , fs] of FIELDS) for (const [s, k] of fs) {
        const v = n(fd.get(`${s}.${k}`)); if (v !== null) r[s][k] = v;
        const p = prevOf(r.date, r.id, s, k);
        if (v !== null && p !== null && v < p) r.reset[`${s}.${k}`] = n(fd.get(`reset.${s}.${k}`)) ?? 0;
      }
      if (!Object.keys(r.reset).length) delete r.reset;
      if (!Object.keys(r.mine).length) { A.toast('Upišite barem jedno stanje brojila.'); return false; }
      if (!rec) M().readings.push(r);
      A.save(); selPeriod = null; render();
      const ps = periods(), p = ps.find((x) => x.id === r.id);
      A.toast(p?.cost ? `Očitanje spremljeno. Moj trošak za razdoblje ${fmtDate(p.from)} – ${fmtDate(p.to)}: <b>${eur2(p.cost.total)}</b>` : 'Očitanje spremljeno.', 6000);
    });
    const f = $('#dlgForm');
    const upd = () => {
      const d = f.date.value;
      for (const [, , fs] of FIELDS) for (const [s, k] of fs) {
        const key = `${s}.${k}`, inp = f.elements[key], p = prevOf(d, rec?.id, s, k), v = n(inp.value);
        const rs = f.querySelector(`[data-rs="${key}"]`), h = f.querySelector(`[data-h="${key}"]`);
        const isReset = v !== null && p !== null && v < p;
        rs.hidden = !isReset;
        const start = isReset ? n(f.elements[`reset.${key}`].value) ?? 0 : p;
        h.innerHTML = p === null ? 'prvo očitanje' : `prije: ${num(p, 3)}${v !== null ? ` · <b>potrošnja ${num(v - start, 3)}</b>` : ''}`;
      }
    };
    f.addEventListener('input', upd); upd();
  }

  function openTariff(t, isNew = false) {
    const row = (u, c, i) => `<div class="mt-trow"><input name="${u}.${i}.n" value="${esc(c.n)}"><input name="${u}.${i}.p" type="number" step="0.000001" value="${c.p}"><select name="${u}.${i}.u">${[['kWh', '€/kWh'], ['VT', '€/kWh VT'], ['NT', '€/kWh NT'], ['m3', '€/m³'], ['mj', '€/mj.']].filter(([k]) => (u === 'w' ? ['m3', 'mj'] : u === 'g' ? ['kWh', 'mj'] : ['kWh', 'VT', 'NT', 'mj']).includes(k)).map(([k, l]) => `<option value="${k}" ${c.u === k ? 'selected' : ''}>${l}</option>`).join('')}</select><select name="${u}.${i}.s"><option value="moje" ${c.s === 'moje' ? 'selected' : ''}>moja potrošnja</option><option value="pola" ${c.s === 'pola' ? 'selected' : ''}>dijeli se</option></select><input name="${u}.${i}.v" type="number" step="1" min="0" max="25" value="${c.v}" title="PDV %"></div>`;
    const html = `<h3>${isNew ? 'Nove cijene' : 'Uredi cijene'}</h3>
      <label>Vrijede od<input type="date" name="from" value="${t.from}" required></label>
      <p class="muted small">Cijene bez PDV-a. Stavke po kWh/m³ uvijek se računaju prema vašoj potrošnji. Mjesečne stavke označene s „dijeli se” množe se s vašim udjelom (zadano 50 %). Zadnji stupac je PDV u %. Za uklanjanje stavke obrišite naziv.</p>
      ${['el', 'g', 'w'].map((u) => `<fieldset class="mt-fs"><legend>${UTIL[u].icon} ${UTIL[u].name}</legend><div class="mt-thead"><span>Stavka</span><span>Cijena</span><span>Jedinica</span><span>Plaća se</span><span>PDV</span></div>${t[u].map((c, i) => row(u, c, i)).join('')}${row(u, { n: '', p: 0, u: u === 'w' ? 'm3' : 'kWh', s: 'pola', v: u === 'g' ? 5 : 13 }, t[u].length)}</fieldset>`).join('')}
      <label>Prag struje (kWh u 6 mjeseci, kuća)<input type="number" name="elLimit" value="${t.elLimit ?? 3000}"></label>
      <label>Uvećanje cijene energije iznad praga (%)<input type="number" name="elSurcharge" value="${t.elSurcharge ?? 35}"></label>
      <label>Napomena / izvor<input name="note" value="${esc(t.note || '')}"></label>
      <div class="act">${!isNew && M().tariffs.length > 1 ? '<button class="btn ghost danger" value="del" formnovalidate>Obriši ove cijene</button>' : ''}<button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`;
    A.openDialog(html, (fd) => {
      const nt = { id: t.id, from: fd.get('from'), note: fd.get('note'), elLimit: +fd.get('elLimit') || 3000, elSurcharge: +fd.get('elSurcharge') || 0 };
      for (const u of ['el', 'g', 'w']) {
        nt[u] = [];
        for (let i = 0; i <= t[u].length; i++) {
          const name = (fd.get(`${u}.${i}.n`) || '').trim(); if (!name) continue;
          const old = t[u][i] || {};
          nt[u].push({ n: name, p: +fd.get(`${u}.${i}.p`) || 0, u: fd.get(`${u}.${i}.u`), s: fd.get(`${u}.${i}.s`), v: +fd.get(`${u}.${i}.v`) || 0, ...(old.energy && name === old.n ? { energy: true } : {}) });
        }
      }
      const arr = M().tariffs, ix = arr.findIndex((x) => x.id === t.id);
      if (ix >= 0) arr[ix] = nt; else arr.push(nt);
      A.save(); render(); A.toast('Cijene spremljene. Izračuni su osvježeni.');
    });
    $('#dlg').classList.add('wide');
    const del = $('#dlgForm').querySelector('button[value=del]');
    if (del) del.onclick = (e) => { e.preventDefault(); if (confirm('Obrisati ove cijene?')) { M().tariffs = M().tariffs.filter((x) => x.id !== t.id); A.save(); $('#dlg').close(); render(); } };
  }

  // ---------- podsjetnik ----------
  function nextReminder() {
    const c = M().cfg, now = new Date(); const d = new Date(now.getFullYear(), now.getMonth(), c.remindDay);
    if (now.getDate() > c.remindDay || readThisMonth()) d.setMonth(d.getMonth() + 1);
    return d;
  }
  const readThisMonth = () => { const ym = todayISO().slice(0, 7); return M().readings.some((r) => r.date.slice(0, 7) === ym && (r.mine && Object.keys(r.mine).length)); };
  const dueNow = () => new Date().getDate() >= M().cfg.remindDay && !readThisMonth();

  function downloadIcs() {
    const c = M().cfg, [hh, mm] = (c.remindTime || '18:00').split(':');
    const d = nextReminder();
    const ds = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${hh}${mm}00`;
    const url = location.href.split('#')[0].split('?')[0] + '?akcija=brojila';
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Moje financije//HR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      `UID:moje-financije-brojila-${Date.now()}@local`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;TZID=Europe/Zagreb:${ds}`, 'DURATION:PT10M', `RRULE:FREQ=MONTHLY;BYMONTHDAY=${c.remindDay}`, 'SUMMARY:Očitaj brojila (struja\\, voda\\, plin)',
      `DESCRIPTION:Očitaj brojila (struja, voda, plin) i upiši ih u Moje financije: ${url}`, `URL:${url}`,
      'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Očitaj brojila', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = 'podsjetnik-ocitanje-brojila.ics'; document.body.appendChild(a); a.click(); a.remove();
    A.toast(`Podsjetnik za ${c.remindDay}. u mjesecu je preuzet. Otvorite datoteku i potvrdite dodavanje u kalendar.`, 7000);
  }

  // kartica na zaslonu Danas
  function todayCard() {
    const el = $('#meterToday'); if (!el) return;
    if (!dueNow()) { el.hidden = true; return; }
    const last = sorted().at(-1);
    el.hidden = false;
    el.innerHTML = `<div class="mt-today"><div class="mt-ti">🎛️</div><div><b>Vrijeme je za očitanje brojila</b><div class="muted small">Struja, voda i plin.${last ? ` Zadnje očitanje: ${fmtDate(last.date)}` : ''}</div></div><button class="btn sm" id="mtTodayBtn">Upiši očitanje</button></div>`;
    $('#mtTodayBtn').onclick = () => { A.go('brojila'); setTimeout(() => openReading(), 150); };
  }

  // ---------- uvoz / izvoz ----------
  async function importJson(file) {
    try {
      const j = JSON.parse(await file.text());
      const list = j.ocitanja || j.readings || [];
      if (!list.length) throw new Error('Datoteka ne sadrži očitanja.');
      const have = new Set(M().readings.map((r) => r.date));
      let added = 0, merged = 0;
      for (const o of list) {
        const reset = {}; for (const [k, v] of Object.entries(o.reset || {})) reset[k.includes('.') ? k : `mine.${k}`] = v;
        const ex = M().readings.find((r) => r.date === o.date);
        if (ex) { ex.mine = { ...(o.mine || {}), ...ex.mine }; if (Object.keys(reset).length) ex.reset = { ...reset, ...(ex.reset || {}) }; merged++; continue; }
        const r = { id: uid(), date: o.date, mine: o.mine || {}, main: o.main || {} };
        if (Object.keys(reset).length) r.reset = reset; if (o.note) r.note = o.note;
        M().readings.push(r); have.add(o.date); added++;
      }
      A.save(); selPeriod = null; render();
      A.toast(`Uvezeno ${added} očitanja${merged ? `, ${merged} spojeno s postojećima` : ''}.`, 6000);
    } catch (e) { A.toast('Uvoz nije uspio: ' + esc(e.message)); }
  }
  function exportCsv() {
    const ps = periods(); const pm = Object.fromEntries(ps.map((p) => [p.id, p]));
    const h = ['Datum', 'Glavno struja', 'Moje struja', 'Glavno voda', 'Moje voda', 'Glavno plin', 'Moje plin', 'Moja potrošnja struja kWh', 'Moja potrošnja voda m3', 'Moja potrošnja plin m3', 'Moj trošak struja €', 'Moj trošak voda €', 'Moj trošak plin €', 'Moj trošak ukupno €'];
    const f = (v) => (v === null || v === undefined ? '' : String(+(+v).toFixed(3)).replace('.', ','));
    const rows = sorted().map((r) => { const p = pm[r.id]; return [r.date, f(r.main?.el ?? (r.main?.elVT !== undefined ? r.main.elVT + (r.main.elNT || 0) : undefined)), f(r.mine?.el), f(r.main?.w), f(r.mine?.w), f(r.main?.g), f(r.mine?.g), f(p?.mine.el), f(p?.mine.w), f(p?.mine.g), f(p?.cost?.el), f(p?.cost?.w), f(p?.cost?.g), f(p?.cost?.total)].join(';'); });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + [h.join(';'), ...rows].join('\r\n')], { type: 'text/csv' }));
    a.download = 'ocitanja-brojila.csv'; document.body.appendChild(a); a.click(); a.remove();
  }

  function wire() {
    $('#mtTabs').onclick = (e) => { const b = e.target.closest('[data-u]'); if (!b) return; selUtil = b.dataset.u; renderCharts(monthly(periods())); };
    $('#mtReadBody').onclick = (e) => {
      const tr = e.target.closest('[data-rid]'); if (!tr) return;
      const r = M().readings.find((x) => x.id === tr.dataset.rid);
      if (e.target.closest('[data-redit]')) openReading(r);
      if (e.target.closest('[data-rdel]') && confirm(`Obrisati očitanje od ${fmtDate(r.date)}?`)) { M().readings = M().readings.filter((x) => x !== r); A.save(); render(); }
    };
    $('#mtEmptyAdd').onclick = () => openReading();
    $('#mtEmptyImp').onchange = (e) => e.target.files[0] && importJson(e.target.files[0]);
  }
  const $$ = (s) => [...document.querySelectorAll(s)];

  return { render, todayCard, wire, openReading, periods: () => periods(), monthly: () => monthly(periods()), M };
}
