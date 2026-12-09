// Dodatne mogućnosti: Danas, brzi unos, predlošci, sigurno za potrošiti, niz dana, podsjetnik,
// ciljevi, kalendar računa, Pixy/Pivara, oznake, upozorenja, neto vrijednost, usporedba godina,
// tema, kalendar potrošnje, tok novca, provjera plaćanja bez računa, prečaci i dijeljenje.

export function installFeatures(A) {
  const { $, $$, esc, eur, eur2, pct, uid, ym, addMonths, fmtDate, mShort, r2 } = A;
  const D = () => A.data;
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const realMonth = () => todayISO().slice(0, 7);
  const DAYS = ['nedjelja', 'ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota'];
  const MONTHS_GEN = ['siječnja', 'veljače', 'ožujka', 'travnja', 'svibnja', 'lipnja', 'srpnja', 'kolovoza', 'rujna', 'listopada', 'studenoga', 'prosinca'];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MIXED = ['Hrana i namirnice', 'Dom i vrt', 'Zdravlje i drogerija', 'Odjeća i sport', 'Djeca', 'Slobodno vrijeme i pokloni', 'Ostalo'];
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  function settings() {
    const d = D();
    d.settings ||= {};
    d.settings.reviewMin ??= 15;
    d.settings.saveRate ??= 15;
    d.settings.reviewSince ??= realMonth() + '-01';
    d.templates ||= [
      { id: uid(), name: 'Gorivo', amount: 50, category: 'Gorivo i auto', kind: 'out', pay: 'card' },
      { id: uid(), name: 'Pekara', amount: 3, category: 'Hrana i namirnice', kind: 'out', pay: 'card' },
      { id: uid(), name: 'Kava', amount: 2, category: 'Restorani i kafići', kind: 'out', pay: 'cash' },
      { id: uid(), name: 'Pixy – događaj', amount: 0, category: 'Pixy photo booth', kind: 'in', pay: 'other' },
      { id: uid(), name: 'Pivara – prodaja', amount: 0, category: 'Pivara Karanac', kind: 'in', pay: 'other' },
    ];
    d.goals ||= null;
    d.debts ||= [];
    d.checkins ||= [];
    d.netHistory ||= {};
    return d.settings;
  }

  // ---------- zajednički izračuni ----------
  function spentBetween(from, to) {
    const cov = A.coverageMonths();
    const txs = D().transactions.filter((t) => t.date >= from && t.date <= to);
    let s = 0, cash = 0, got = 0;
    for (const t of A.effective(txs, cov)) {
      if (t.amount >= 0) continue;
      s -= t.amount;
      if (t.cashReceipt) cash -= t.amount;
      if (t.ecat === 'Gotovina') got -= t.amount;
    }
    return s - Math.min(cash, got);
  }
  function avgIncome(n = 3) {
    const cov = A.coverageMonths();
    const ms = A.lastMonths(12, addMonths(realMonth(), -1)).map((m) => A.monthStats(m, cov)).filter((x) => x.income > 0).slice(-n);
    return ms.length ? ms.reduce((a, x) => a + x.income, 0) / ms.length : 0;
  }
  function avgExpense(n = 3) {
    const cov = A.coverageMonths();
    const ms = A.lastMonths(12, addMonths(realMonth(), -1)).map((m) => A.monthStats(m, cov)).filter((x) => x.expense > 0).slice(-n);
    return ms.length ? ms.reduce((a, x) => a + x.expense, 0) / ms.length : 0;
  }
  function monthsUntil(due) {
    const now = new Date(), d = new Date(due);
    return Math.max(1, (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth());
  }
  const planMonthly = () => D().plans.reduce((s, p) => s + Math.max(0, (p.amount || 0) - (p.saved || 0)) / monthsUntil(p.due), 0);
  const goalMonthly = () => (D().goals || []).reduce((s, g) => s + goalPerMonth(g), 0);
  function goalPerMonth(g) {
    const left = Math.max(0, (g.target || 0) - (g.saved || 0));
    if (!left) return 0;
    if (g.monthly) return Math.min(g.monthly, left);
    if (g.due) return left / monthsUntil(g.due);
    return 0;
  }

  // ---------- ponavljajuća plaćanja (točka 9) ----------
  const billKey = (desc) => desc.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/(placanje putem direktnih|kanala|trajni nalog|ostalo|google pay pos|pos)\b/g, ' ')
    .replace(/[\d*#\/.,:;()\[\]-]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');
  function detectBills() {
    const end = addMonths(realMonth(), -1), months = A.lastMonths(6, end);
    const groups = {};
    for (const t of D().transactions) {
      if (t.amount >= 0 || t.category === A.TRANSFER_CAT || t.category === 'Gotovina' || t.source === 'Ručni unos' || t.source === 'Račun') continue;
      const m = ym(t.date); if (!months.includes(m)) continue;
      const k = billKey(t.desc); if (!k || k.length < 3) continue;
      (groups[k] ||= []).push(t);
    }
    const bills = [];
    for (const [k, list] of Object.entries(groups)) {
      const byMonth = {};
      for (const t of list) (byMonth[ym(t.date)] ||= []).push(t);
      const ms = Object.keys(byMonth);
      if (ms.length < 3 || list.length > ms.length * 2) continue; // ponavlja se, ali nije svakodnevna kupnja
      const amts = ms.map((m) => -byMonth[m].reduce((s, t) => s + t.amount, 0));
      const mx = Math.max(...amts), mn = Math.min(...amts);
      if (mn < 1 || mx / mn > 1.35) continue;
      const last = list.sort((a, b) => b.date.localeCompare(a.date))[0];
      const days = list.map((t) => +t.date.slice(8, 10)).sort((a, b) => a - b);
      bills.push({ key: k, name: A.merchantOf(last.desc) === 'Kredit' ? 'Rata kredita' : niceName(last.desc), amount: r2(amts[amts.length - 1] ? -last.amount : mx), avg: r2(amts.reduce((a, b) => a + b, 0) / amts.length), day: days[Math.floor(days.length / 2)], category: last.category, months: ms.length });
    }
    return bills.sort((a, b) => a.day - b.day);
  }
  function niceName(desc) {
    let s = desc.replace(/^(Plaćanje putem direktnih kanala|Plaćanje putem direktnih|Trajni nalog|Google Pay POS|POS)\s*/i, '').replace(/\bkanala\b/i, '').trim();
    s = s.replace(/\s+\d[\d\/.\-]*$/, '');
    return s.length > 42 ? s.slice(0, 40) + '…' : s;
  }
  function billsThisMonth() {
    const m = realMonth(), today = +todayISO().slice(8, 10);
    return detectBills().map((b) => {
      const paid = D().transactions.some((t) => t.date.startsWith(m) && t.amount < 0 && billKey(t.desc) === b.key);
      return { ...b, paid, inDays: b.day - today };
    });
  }

  // ---------- sigurno za potrošiti (točka 3) ----------
  function safeToSpend() {
    const m = realMonth(), first = m + '-01', today = todayISO();
    const cov = A.coverageMonths();
    const cur = A.monthStats(m, cov);
    const income = Math.max(cur.income, avgIncome());
    const spent = spentBetween(first, today);
    const bills = billsThisMonth().filter((b) => !b.paid).reduce((s, b) => s + b.avg, 0);
    const plans = planMonthly(), goals = goalMonthly();
    const saveTarget = Math.max(0, income * (settings().saveRate / 100) - goals);
    const left = income - spent - bills - plans - goals - saveTarget;
    const dim = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
    const daysLeft = dim - +today.slice(8, 10) + 1;
    return { income, spent, bills, plans, goals, saveTarget, left, perDay: left / daysLeft, daysLeft };
  }

  // ---------- niz dana (točka 7) ----------
  function entryDays() {
    const set = new Set(D().checkins || []);
    for (const t of D().transactions) if (t.source === 'Ručni unos' || t.source === 'Račun') set.add((t.createdAt || t.date).slice(0, 10));
    for (const r of D().receipts || []) set.add((r.createdAt || r.date).slice(0, 10));
    return set;
  }
  function streak() {
    const set = entryDays(); let n = 0; const d = new Date();
    if (!set.has(isoOf(d))) d.setDate(d.getDate() - 1);
    while (set.has(isoOf(d))) { n++; d.setDate(d.getDate() - 1); }
    return { n, today: set.has(todayISO()) };
  }

  // ---------- provjera plaćanja bez računa ----------
  function reviewQueue() {
    const st = settings();
    return D().transactions.filter((t) => t.amount < 0 && -t.amount >= st.reviewMin && t.date >= st.reviewSince &&
      (['Kreditna kartica', 'Revolut', 'CSV uvoz'].includes(t.source) || (t.source === 'Tekući račun' && /\bPOS\b|Google Pay|Apple Pay/i.test(t.desc))) && MIXED.includes(t.category) &&
      !t.receiptId && !t.reviewed && !(t.split && t.split.length) && !t.manualCat)
      .sort((a, b) => b.date.localeCompare(a.date));
  }
  function unmatchedManual() {
    const covers = (date) => { const lim = isoOf(new Date(new Date(date).getTime() + 5 * 864e5)); return D().transactions.some((t) => t.source === 'Kreditna kartica' && t.date >= lim); };
    return D().transactions.filter((t) => t.source === 'Ručni unos' && t.awaitingCard && covers(t.date));
  }

  // ---------- BRZI UNOS (točke 1 i 5) ----------
  function topCats(kind) {
    if (kind === 'in') return A.INCOME_CATS.map((c) => c.id).slice(0, 5);
    const from = isoOf(new Date(Date.now() - 120 * 864e5)), cnt = {};
    const NOQ = ['Bankovne naknade i kamate', 'Kredit i rate', 'Režije i telekom', 'Porezi i pristojbe', 'Gotovina', 'Osiguranja', 'Investicije i štednja'];
    for (const t of D().transactions) if (t.amount < 0 && t.date >= from && !NOQ.includes(t.category) && A.EXPENSE_CATS.some((c) => c.id === t.category)) cnt[t.category] = (cnt[t.category] || 0) + 1;
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    for (const c of ['Hrana i namirnice', 'Restorani i kafići', 'Gorivo i auto', 'Zdravlje i drogerija', 'Dom i vrt', 'Djeca']) if (!top.includes(c)) top.push(c);
    return top.slice(0, 6);
  }
  function quickAdd(tpl = null) {
    settings();
    let kind = tpl ? tpl.kind : 'out', pay = tpl ? tpl.pay : 'card', cat = tpl ? tpl.category : null;
    A.openDialog(`
      <h3>⚡ Brzi unos</h3>
      <div class="seg" id="qKind"><label><input type="radio" name="kind" value="out" ${kind === 'out' ? 'checked' : ''}>Trošak</label><label><input type="radio" name="kind" value="in" ${kind === 'in' ? 'checked' : ''}>Prihod</label></div>
      <input class="q-amount" name="amount" type="number" step="0.01" min="0.01" inputmode="decimal" placeholder="0,00 €" required value="${tpl && tpl.amount ? tpl.amount : ''}">
      <div class="seg" id="qPay"><label><input type="radio" name="pay" value="card" ${pay === 'card' ? 'checked' : ''}>💳 Kartica</label><label><input type="radio" name="pay" value="cash" ${pay === 'cash' ? 'checked' : ''}>💶 Gotovina</label><label><input type="radio" name="pay" value="other" ${pay === 'other' ? 'checked' : ''}>Ostalo</label></div>
      <div class="q-cats" id="qCats"></div>
      <select name="category" id="qCatSel" class="q-more"></select>
      <input name="desc" placeholder="Opis (nije obavezno)" value="${tpl ? esc(tpl.name) : ''}">
      <details class="q-more-d"><summary>Datum, oznake, predložak</summary>
        <div class="two"><label>Datum<input name="date" type="date" value="${todayISO()}"></label><label>Oznake<input name="tags" placeholder="#amsterdam"></label></div>
        <label class="chk"><input type="checkbox" name="saveTpl"> Spremi kao predložak</label>
      </details>
      <div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn big-save">Spremi</button></div>`,
    (fd) => {
      const k = fd.get('kind'), amt = Math.abs(parseFloat(fd.get('amount')));
      if (!amt) return false;
      const category = fd.get('category'), p = k === 'in' ? 'other' : fd.get('pay');
      const desc = (fd.get('desc') || '').trim() || category;
      D().transactions.push({ id: uid(), key: 'manual-' + uid(), source: 'Ručni unos', date: fd.get('date') || todayISO(), amount: k === 'in' ? amt : -amt, desc, category, manualCat: true,
        awaitingCard: p === 'card', cashReceipt: p === 'cash', tags: A.parseTags(fd.get('tags')), createdAt: new Date().toISOString() });
      if (fd.get('saveTpl') === 'on') D().templates.push({ id: uid(), name: desc, amount: amt, category, kind: k, pay: p });
      A.save(); A.render(); A.toast(`Spremljeno: ${desc} ${eur2(amt)}${p === 'card' ? ' · povezat će se s izvodom kartice' : ''}`);
    });
    const drawCats = () => {
      kind = $('#dlgForm input[name=kind]:checked').value;
      $('#qPay').hidden = kind === 'in';
      const tops = topCats(kind);
      if (!cat || !(kind === 'in' ? A.INCOME_CATS : A.EXPENSE_CATS).some((c) => c.id === cat)) cat = tops[0];
      $('#qCats').innerHTML = tops.map((c) => `<button class="q-cat ${c === cat ? 'on' : ''}" value="x" data-c="${esc(c)}" style="--c:${A.catColor(c)}"><span>${A.catIcon(c)}</span>${esc(c)}</button>`).join('');
      $('#qCatSel').innerHTML = A.catOptions(cat, kind === 'in' ? 1 : -1);
      $('#qCatSel').value = cat;
    };
    drawCats();
    $('#qCats').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; e.preventDefault(); cat = b.dataset.c; drawCats(); };
    $('#qCatSel').onchange = () => { cat = $('#qCatSel').value; drawCats(); };
    $$('#qKind input').forEach((r) => (r.onchange = () => { cat = null; drawCats(); }));
    setTimeout(() => $('#dlgForm .q-amount').focus(), 50);
  }

  // ---------- podsjetnik u kalendaru (točka 6) ----------
  function downloadReminder(time) {
    const [hh, mm] = (time || '20:30').split(':');
    const d = new Date(); d.setDate(d.getDate() + (d.getHours() * 60 + d.getMinutes() > +hh * 60 + +mm ? 1 : 0));
    const ds = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${hh}${mm}00`;
    const url = location.href.split('#')[0].split('?')[0] + '?akcija=brzo';
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Moje financije//HR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      `UID:moje-financije-${Date.now()}@local`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;TZID=Europe/Zagreb:${ds}`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY', 'SUMMARY:💶 Upiši današnje troškove',
      `DESCRIPTION:Otvori Moje financije i upiši troškove i račune: ${url}`, `URL:${url}`,
      'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Upiši današnje troškove', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = 'podsjetnik-moje-financije.ics'; document.body.appendChild(a); a.click(); a.remove();
    D().settings.reminderTime = time; A.save();
    A.toast('Datoteka podsjetnika je preuzeta. Otvorite je i potvrdite dodavanje u kalendar.', 7000);
  }

  // ---------- DANAS (točke 2, 3, 7) ----------
  function renderToday() {
    settings();
    const now = new Date(), today = todayISO();
    $('#tdDate').textContent = `${DAYS[now.getDay()]}, ${now.getDate()}. ${MONTHS_GEN[now.getMonth()]}`;
    const dow = (now.getDay() + 6) % 7, wStart = new Date(now); wStart.setDate(now.getDate() - dow);
    countUp($('#tdSpent'), spentBetween(today, today));
    $('#tdWeek').textContent = eur(spentBetween(isoOf(wStart), today));
    $('#tdMonth').textContent = eur(spentBetween(realMonth() + '-01', today));
    const st = streak();
    $('#tdStreak').textContent = st.n ? `🔥 ${st.n} ${st.n === 1 ? 'dan' : 'dana'}` : '—';
    $('#btnNoSpend').hidden = st.today;

    const s = safeToSpend();
    const ok = s.perDay >= 0;
    $('#safeCard').className = 'card safe ' + (ok ? 'good' : 'bad');
    $('#safeCard').innerHTML = `
      <div class="safe-main"><div class="muted small">Sigurno za potrošiti</div><div class="safe-big">${ok ? eur(s.perDay) : eur(0)}<small> / dan</small></div>
      <div class="muted small">${ok ? `još ${eur(s.left)} do kraja mjeseca (${s.daysLeft} ${s.daysLeft === 1 ? 'dan' : 'dana'})` : `ovaj mjesec ste ${eur(-s.left)} iznad plana`}</div></div>
      <details class="safe-d"><summary>Kako je izračunato</summary><div class="safe-rows">
        <span>Očekivani prihod</span><b>${eur(s.income)}</b>
        <span>− Već potrošeno ovaj mjesec</span><b>${eur(s.spent)}</b>
        <span>− Računi i rate koji još dolaze</span><b>${eur(s.bills)}</b>
        <span>− Odvajanje za planove</span><b>${eur(s.plans)}</b>
        <span>− Uplate u ciljeve</span><b>${eur(s.goals)}</b>
        <span>− Štednja (${settings().saveRate} % prihoda)</span><b>${eur(s.saveTarget)}</b>
        <span>= Preostalo</span><b>${eur(s.left)}</b></div>
        <p class="muted small">Potrošeno uključuje ono što je upisano, skenirano ili uvezeno. Dok izvod kartice nije učitan, brzim unosom upisujte kupnje da broj bude točan.</p></details>`;

    const q = reviewQueue().length, um = unmatchedManual().length;
    $('#reviewBanner').hidden = !(q || um);
    $('#reviewBanner').innerHTML = q || um ? `🧾 ${q ? `<b>${q}</b> plaćanja s izvoda nema račun` : ''}${q && um ? ' · ' : ''}${um ? `<b>${um}</b> unosa nije pronađeno na izvodu` : ''} <a data-go="racuni">Provjeri</a>` : '';

    $('#tplChips').innerHTML = D().templates.map((t) => `<button class="tpl" data-t="${t.id}"><b>${esc(t.name)}</b><small>${t.amount ? eur2(t.amount) : 'upiši iznos'} · ${t.kind === 'in' ? 'prihod' : t.pay === 'cash' ? '💶' : t.pay === 'card' ? '💳' : ''}</small></button>`).join('') + '<button class="tpl add" data-t="">⚡<b>Novi unos</b></button>';

    const todays = D().transactions.filter((t) => t.date === today || (t.createdAt || '').startsWith(today)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    $('#todayList').innerHTML = todays.length ? todays.map((t) => `<div class="up-item"><span>${A.catIcon(t.category)} ${esc(t.desc)}<br><small class="muted">${esc(t.category)}${t.awaitingCard ? ' · čeka izvod' : t.cashReceipt ? ' · gotovina' : ''}</small></span><b class="${t.amount > 0 ? 'up' : ''}">${t.amount > 0 ? '+' : ''}${eur2(t.amount)}</b></div>`).join('')
      : '<div class="empty">Danas još nema unosa. Dodajte trošak gumbom ⚡ ili predloškom iznad.</div>';

    const bills = billsThisMonth().filter((b) => !b.paid && b.inDays >= 0 && b.inDays <= 10).map((b) => ({ name: b.name, when: b.inDays === 0 ? 'danas' : `za ${b.inDays} ${b.inDays === 1 ? 'dan' : 'dana'}`, amount: b.avg, icon: '🔁' }));
    const plans = D().plans.filter((p) => p.amount && p.due >= today && (new Date(p.due) - now) / 864e5 <= 45).map((p) => ({ name: p.name, when: fmtDate(p.due), amount: p.amount, icon: '🗓️', note: `ušteđeno ${eur(p.saved || 0)}` }));
    const soon = [...bills, ...plans];
    $('#soonList').innerHTML = soon.length ? soon.map((x) => `<div class="up-item"><span>${x.icon} ${esc(x.name)}<br><small class="muted">${x.when}${x.note ? ' · ' + x.note : ''}</small></span><b>${eur(x.amount)}</b></div>`).join('') : '<div class="empty">Ništa ne dospijeva u sljedećih nekoliko dana.</div>';

    const lwStart = new Date(wStart); lwStart.setDate(wStart.getDate() - 7);
    const lwSame = new Date(lwStart); lwSame.setDate(lwStart.getDate() + dow);
    const thisW = spentBetween(isoOf(wStart), today), lastW = spentBetween(isoOf(lwStart), isoOf(lwSame));
    const diff = lastW ? ((thisW - lastW) / lastW) * 100 : 0;
    $('#weekCard').innerHTML = `<div class="card-h"><h3>${dow >= 5 ? 'Tjedni sažetak' : 'Ovaj tjedan do sada'}</h3></div><div class="week-row"><div><span class="muted small">Ovaj tjedan</span><b>${eur(thisW)}</b></div><div><span class="muted small">Prošli tjedan (isti dani)</span><b>${eur(lastW)}</b></div><div><span class="muted small">Razlika</span><b class="${diff <= 0 ? 'up' : 'down'}">${lastW ? (diff <= 0 ? '▼ ' : '▲ ') + pct(Math.abs(diff)) : '—'}</b></div></div>`;

    $('#reminderCard').hidden = !!D().settings.reminderTime;
  }
  function countUp(el, v) {
    if (reduceMotion || !el) { if (el) el.textContent = eur(v); return; }
    const t0 = performance.now(), dur = 600;
    const step = (t) => { const p = Math.min(1, (t - t0) / dur); el.textContent = eur(v * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ---------- PREGLED: dodaci (točke 10, 12, 14, 16, 17, 18) ----------
  function dashboard(s, cov) {
    const m = A.curMonth;
    // hero s prstenom
    const ratio = s.income ? Math.min(1.5, s.expense / s.income) : 0;
    const R = 46, C = 2 * Math.PI * R, fill = Math.min(1, ratio) * C;
    $('#hero').innerHTML = `
      <svg viewBox="0 0 110 110" class="ring" role="img" aria-label="Potrošeno ${Math.round(ratio * 100)} % prihoda">
        <circle cx="55" cy="55" r="${R}" class="ring-bg"/>
        <circle cx="55" cy="55" r="${R}" class="ring-fg ${ratio > 1 ? 'over' : ratio > 0.9 ? 'warn' : ''}" stroke-dasharray="${fill} ${C}" transform="rotate(-90 55 55)"/>
        <text x="55" y="52" class="ring-t">${s.income ? Math.round(ratio * 100) + '%' : '—'}</text><text x="55" y="68" class="ring-s">prihoda</text></svg>
      <div class="hero-txt"><div class="muted small">${A.mLabel(m)} · saldo</div><div class="hero-big ${s.net >= 0 ? 'up' : 'down'}">${s.net >= 0 ? '+' : ''}${eur(s.net)}</div>
      <div class="muted small">Prihodi ${eur(s.income)} · Rashodi ${eur(s.expense)}</div></div>`;

    // upozorenja na budžet (12)
    const dim = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
    const monthPct = m === realMonth() ? (+todayISO().slice(8, 10) / dim) * 100 : 100;
    const warn = Object.entries(D().budgets || {}).filter(([, l]) => l > 0).map(([c, l]) => ({ c, l, v: s.byCat[c] || 0, p: ((s.byCat[c] || 0) / l) * 100 }))
      .filter((x) => x.p >= 80 && (x.p > 100 || x.p > monthPct + 10));
    const ins = $('#insights');
    for (const w of warn) {
      const d = document.createElement('div'); d.className = 'insight bad';
      d.innerHTML = w.p > 100 ? `<b>${esc(w.c)}</b>: budžet prekoračen za ${eur(w.v - w.l)} (${pct(w.p)}).` : `<b>${esc(w.c)}</b>: potrošeno ${pct(w.p)} mjesečnog limita, a prošlo je ${pct(monthPct)} mjeseca.`;
      ins.prepend(d);
    }

    // Pixy i Pivara (10)
    const biz = [['Pixy photo booth', 'Pixy photo booth – troškovi', '📸'], ['Pivara Karanac', 'Pivara Karanac – troškovi', '🍺']];
    const yr = m.slice(0, 4), months12 = A.lastMonths(12, m);
    const ytd = (ic, ec) => { let i = 0, e = 0; for (let k = 1; k <= +m.slice(5); k++) { const st = A.monthStats(`${yr}-${String(k).padStart(2, '0')}`, cov); i += st.byInc[ic] || 0; e += st.byCat[ec] || 0; } return [i, e]; };
    $('#biz').innerHTML = biz.map(([ic, ec, icon]) => {
      const i = s.byInc[ic] || 0, e = s.byCat[ec] || 0, [yi, ye] = ytd(ic, ec);
      return `<div class="biz-c"><b>${icon} ${esc(ic)}</b><div class="biz-r"><span>Ovaj mjesec</span><span>${eur(i)} − ${eur(e)} = <b class="${i - e >= 0 ? 'up' : 'down'}">${eur(i - e)}</b></span></div><div class="biz-r"><span>Ove godine</span><span>${eur(yi)} − ${eur(ye)} = <b class="${yi - ye >= 0 ? 'up' : 'down'}">${eur(yi - ye)}</b></span></div></div>`;
    }).join('') + '<p class="muted small">Prihodi i troškovi prepoznaju se po kategorijama. Uplate i troškove djelatnosti označite kategorijom Pixy photo booth / Pivara Karanac (i „– troškovi”).</p>';
    const st12 = months12.map((mm) => A.monthStats(mm, cov));
    const hasBiz = st12.some((x) => biz.some(([ic, ec]) => x.byInc[ic] || x.byCat[ec]));
    $('#chBiz').parentElement.hidden = !hasBiz;
    if (hasBiz) A.chart('chBiz', { type: 'bar', data: { labels: months12.map(mShort), datasets: biz.map(([ic, ec], j) => ({ label: ic, data: st12.map((x) => r2((x.byInc[ic] || 0) - (x.byCat[ec] || 0))), backgroundColor: j ? '#f59e0b' : '#c084fc', borderRadius: 4 })) },
      options: { maintainAspectRatio: false, scales: { y: { ticks: { callback: A.tickEur } }, x: { grid: { display: false } } }, plugins: { legend: { labels: { boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${eur(c.raw)}` } } } } });

    // usporedba s prošlom godinom (14)
    const pm = `${+m.slice(0, 4) - 1}${m.slice(4)}`, ps = A.monthStats(pm, cov);
    const cats = [...new Set([...Object.keys(s.byCat), ...Object.keys(ps.byCat)])].sort((a, b) => Math.max(s.byCat[b] || 0, ps.byCat[b] || 0) - Math.max(s.byCat[a] || 0, ps.byCat[a] || 0)).slice(0, 8);
    $('#yoySub').textContent = ps.count ? `ukupno ${eur(s.expense)} prema ${eur(ps.expense)}` : 'nema podataka za prošlu godinu';
    A.chart('chYoY', { type: 'bar', data: { labels: cats, datasets: [
      { label: A.mLabel(pm), data: cats.map((c) => r2(ps.byCat[c] || 0)), backgroundColor: 'rgba(142,155,189,.55)', borderRadius: 4 },
      { label: A.mLabel(m), data: cats.map((c) => r2(s.byCat[c] || 0)), backgroundColor: cssVar('--accent2'), borderRadius: 4 }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, scales: { x: { ticks: { callback: A.tickEur } }, y: { grid: { display: false } } }, plugins: { legend: { labels: { boxWidth: 10, boxHeight: 10 } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${eur(c.raw)}` } } } } });

    // kalendar potrošnje (17)
    const daysIn = dim, firstDow = (new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).getDay() + 6) % 7;
    const per = [];
    for (let d = 1; d <= daysIn; d++) { const iso = `${m}-${String(d).padStart(2, '0')}`; per.push(spentBetween(iso, iso)); }
    const mxd = Math.max(1, ...per);
    $('#heat').innerHTML = ['Pon', 'Uto', 'Sri', 'Čet', 'Pet', 'Sub', 'Ned'].map((x) => `<div class="hd">${x}</div>`).join('') + '<div class="hc empty-c"></div>'.repeat(firstDow) +
      per.map((v, i) => `<button class="hc" data-day="${m}-${String(i + 1).padStart(2, '0')}" style="--a:${v ? 0.12 + 0.88 * Math.sqrt(v / mxd) : 0}" title="${eur2(v)}"><span>${i + 1}</span><small>${v ? eur(v) : ''}</small></button>`).join('');

    // tok novca (18)
    drawSankey(s);
  }
  function drawSankey(s) {
    const flows = [];
    for (const [c, v] of Object.entries(s.byInc)) if (v > 0) flows.push({ from: c, to: 'Prihodi', flow: r2(v) });
    if (s.net < 0) flows.push({ from: 'Manjak (minus/ušteđevina)', to: 'Prihodi', flow: r2(-s.net) });
    const cats = Object.entries(s.byCat).sort((a, b) => b[1] - a[1]);
    const top = cats.slice(0, 8), rest = cats.slice(8).reduce((a, x) => a + x[1], 0);
    for (const [c, v] of top) flows.push({ from: 'Prihodi', to: c, flow: r2(v) });
    if (rest > 0) flows.push({ from: 'Prihodi', to: 'Ostale kategorije', flow: r2(rest) });
    if (s.net > 0) flows.push({ from: 'Prihodi', to: 'Ostalo za štednju', flow: r2(s.net) });
    const color = (k) => k === 'Prihodi' ? cssVar('--accent2') : k.startsWith('Ostalo za') ? '#10b981' : k.startsWith('Manjak') ? '#ef4444' : A.catColor(k);
    if (!flows.length) { if (A.charts.chSankey) A.charts.chSankey.destroy(); return; }
    A.chart('chSankey', { type: 'sankey', data: { datasets: [{ data: flows, colorFrom: (c) => color(c.dataset.data[c.dataIndex].from), colorTo: (c) => color(c.dataset.data[c.dataIndex].to), colorMode: 'gradient', borderWidth: 0, nodeWidth: 10, color: cssVar('--fg'), font: { size: 11 }, size: 'max' }] },
      options: { maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => { const d = c.dataset.data[c.dataIndex]; return `${d.from} → ${d.to}: ${eur(d.flow)}`; } } } } } });
  }

  // ---------- PLANIRANJE: ciljevi, računi, oznake (8, 9, 11) ----------
  function seedGoals() {
    const g0 = (D().goals || []).find((g) => g.auto && !g.target);
    if (g0) { const e = avgExpense(3); if (e) { g0.target = Math.round((e * 3) / 100) * 100; A.save(); } }
    if (D().goals) return;
    const exp = avgExpense(3);
    D().goals = [
      { id: uid(), auto: true, name: 'Rezervni fond (3 mjesečna troška)', target: exp ? Math.round((exp * 3) / 100) * 100 : 0, saved: 0, monthly: 0, due: '' },
      { id: uid(), name: 'Izlazak iz minusa', target: 0, saved: 0, monthly: 0, due: '' },
    ];
    A.save();
  }
  function renderPlanningExtras() {
    seedGoals();
    $('#goals').innerHTML = D().goals.map((g) => {
      const p = g.target ? Math.min(100, ((g.saved || 0) / g.target) * 100) : 0, pm = goalPerMonth(g);
      const eta = !g.due && g.monthly && g.target > g.saved ? Math.ceil((g.target - g.saved) / g.monthly) : 0;
      return `<div class="plan ${g.target ? '' : 'todo'}" data-gid="${g.id}"><div class="h"><div><b>🎯 ${esc(g.name)}</b><div class="due">${g.due ? `do ${fmtDate(g.due)}` : eta ? `cilj za oko ${eta} mj` : 'bez roka'}</div></div><button class="row-act" data-gedit>✎</button></div>
        ${g.target ? `<div class="track"><div class="fill" style="width:${p}%"></div></div><div class="meta"><span>${eur(g.saved || 0)} od ${eur(g.target)}</span><span>${pct(p)}</span></div><div class="need">${p >= 100 ? '✓ Cilj postignut' : pm ? `Odvajajte ${eur(pm)} mjesečno` : 'Upišite rok ili mjesečni iznos'}</div>` : '<div class="muted small">Upišite ciljani iznos.</div>'}
        <div class="btns"><button class="btn sm ghost" data-gadd>+ Uplati</button></div></div>`;
    }).join('');
    const bills = billsThisMonth();
    $('#billsSub').textContent = bills.length ? `ukupno oko ${eur(bills.reduce((s, b) => s + b.avg, 0))} mjesečno` : '';
    $('#bills').innerHTML = bills.length ? `<div class="table-wrap"><table class="tx"><thead><tr><th>Dan</th><th>Plaćanje</th><th>Kategorija</th><th class="r">Iznos</th><th>Ovaj mjesec</th></tr></thead><tbody>${bills.map((b) => `<tr><td>${b.day}.</td><td>${esc(b.name)}</td><td><span class="src">${esc(b.category)}</span></td><td class="r">${eur2(b.avg)}</td><td>${b.paid ? '<span class="chip ok">✓ plaćeno</span>' : b.inDays >= 0 ? `<span class="chip">za ${b.inDays} d</span>` : '<span class="chip warn">još nije na izvodu</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nema dovoljno podataka. Učitajte izvode za barem 3 mjeseca.</div>';
    const tags = {};
    const cov = A.coverageMonths();
    for (const t of A.effective(D().transactions.filter((x) => (x.tags || []).length), cov)) for (const g of t.tags) {
      const o = (tags[g] ||= { out: 0, inn: 0, n: 0, from: t.date, to: t.date });
      if (t.amount < 0) o.out -= t.amount; else o.inn += t.amount; o.n++;
      if (t.date < o.from) o.from = t.date; if (t.date > o.to) o.to = t.date;
    }
    const tl = Object.entries(tags).sort((a, b) => b[1].to.localeCompare(a[1].to));
    $('#tagsList').innerHTML = tl.length ? tl.map(([g, o]) => `<div class="up-item tag-row" data-tag="${esc(g)}"><span><b>#${esc(g)}</b><br><small class="muted">${o.n} transakcija · ${fmtDate(o.from)} – ${fmtDate(o.to)}</small></span><b>${eur(o.out)}${o.inn ? ` <small class="up">+${eur(o.inn)}</small>` : ''}</b></div>`).join('') : '<div class="empty">Još nema oznaka.</div>';
  }
  function openGoalDialog(g = null) {
    A.openDialog(`<h3>${g ? 'Uredi cilj' : 'Novi cilj štednje'}</h3>
      <label>Naziv<input name="name" required value="${g ? esc(g.name) : ''}" placeholder="npr. Amsterdam, novi auto, rezervni fond"></label>
      <div class="two"><label>Ciljani iznos (€)<input name="target" type="number" min="0" step="10" value="${g ? g.target || '' : ''}"></label><label>Već ušteđeno (€)<input name="saved" type="number" min="0" step="10" value="${g ? g.saved || 0 : 0}"></label></div>
      <div class="two"><label>Rok (nije obavezno)<input name="due" type="date" value="${g ? g.due || '' : ''}"></label><label>Ili mjesečni iznos (€)<input name="monthly" type="number" min="0" step="10" value="${g ? g.monthly || '' : ''}"></label></div>
      <div class="act">${g ? '<button class="btn danger ghost" value="delete" formnovalidate>Obriši</button>' : ''}<button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`,
    (fd) => {
      const rec = { name: fd.get('name').trim(), target: +fd.get('target') || 0, saved: +fd.get('saved') || 0, due: fd.get('due') || '', monthly: +fd.get('monthly') || 0 };
      if (g) Object.assign(g, rec); else D().goals.push({ id: uid(), ...rec });
      A.save(); A.render();
    });
    const del = $('#dlgForm [value=delete]');
    if (del) del.onclick = (e) => { e.preventDefault(); D().goals = D().goals.filter((x) => x.id !== g.id); A.save(); $('#dlg').close(); A.render(); };
  }

  // ---------- INVESTICIJE: neto vrijednost i dugovi (13) ----------
  function netWorth() {
    const d = D();
    const assets = d.investments.reduce((s, i) => s + (i.value ?? i.invested ?? 0), 0) + (d.goals || []).reduce((s, g) => s + (g.saved || 0), 0) + d.plans.reduce((s, p) => s + (p.saved || 0), 0);
    const debts = d.debts.reduce((s, x) => s + (x.remaining || 0), 0);
    return { assets, debts, net: assets - debts };
  }
  function renderInvestExtras() {
    const nw = netWorth();
    D().netHistory[realMonth()] = r2(nw.net);
    const k = $('#invKpis .kpi:last-child');
    if (k) k.innerHTML = `<div class="l">Neto vrijednost</div><div class="v ${nw.net >= 0 ? 'up' : 'down'}">${eur(nw.net)}</div><div class="d">imovina ${eur(nw.assets)} − dugovi ${eur(nw.debts)}</div>`;
    $('#debts').innerHTML = D().debts.length ? D().debts.map((x) => `<div class="up-item" data-did="${x.id}"><span>${esc(x.name)}<br><small class="muted">${x.monthly ? `rata ${eur2(x.monthly)} · ` : ''}ažurirano ${x.updated ? fmtDate(x.updated) : '—'}</small></span><span><b>${eur(x.remaining)}</b> <button class="row-act" data-dedit>✎</button></span></div>`).join('') : '<div class="empty">Nema upisanih dugova.</div>';
    const hist = Object.entries(D().netHistory).sort((a, b) => a[0].localeCompare(b[0]));
    A.chart('chNet', { type: 'line', data: { labels: hist.map((h) => mShort(h[0])), datasets: [{ label: 'Neto vrijednost', data: hist.map((h) => h[1]), borderColor: cssVar('--good'), backgroundColor: cssVar('--good') + '26', fill: true, tension: 0, pointRadius: 4 }] },
      options: { maintainAspectRatio: false, scales: { y: { ticks: { callback: A.tickEur } }, x: { grid: { display: false } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => eur(c.raw) } } } } });
  }
  function openDebtDialog(x = null) {
    A.openDialog(`<h3>${x ? 'Uredi dug' : 'Novi dug'}</h3>
      <label>Naziv<input name="name" required value="${x ? esc(x.name) : ''}" placeholder="npr. Kredit za auto, Agronom"></label>
      <div class="two"><label>Preostalo za otplatu (€)<input name="remaining" type="number" min="0" step="0.01" required value="${x ? x.remaining : ''}"></label><label>Mjesečna rata (€)<input name="monthly" type="number" min="0" step="0.01" value="${x ? x.monthly || '' : ''}"></label></div>
      <div class="act">${x ? '<button class="btn danger ghost" value="delete" formnovalidate>Obriši</button>' : ''}<button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`,
    (fd) => {
      const rec = { name: fd.get('name').trim(), remaining: +fd.get('remaining') || 0, monthly: +fd.get('monthly') || 0, updated: todayISO() };
      if (x) Object.assign(x, rec); else D().debts.push({ id: uid(), ...rec });
      A.save(); A.render();
    });
    const del = $('#dlgForm [value=delete]');
    if (del) del.onclick = (e) => { e.preventDefault(); D().debts = D().debts.filter((y) => y.id !== x.id); A.save(); $('#dlg').close(); A.render(); };
  }

  // ---------- RAČUNI: provjera plaćanja bez računa ----------
  function renderReview() {
    const q = reviewQueue(), um = unmatchedManual();
    $('#reviewSub').textContent = q.length || um.length ? `${q.length} za provjeru` : 'sve je provjereno ✓';
    const rows = q.slice(0, 40).map((t) => `<div class="rv" data-id="${t.id}">
      <div class="rv-i"><b>${esc(t.desc.slice(0, 48))}</b><small class="muted">${fmtDate(t.date)} · ${esc(t.source)} · ${A.catIcon(t.category)} ${esc(t.category)}</small></div>
      <b class="rv-a">${eur2(t.amount)}</b>
      <div class="rv-b"><button class="btn sm ghost" data-rv="ok" title="Kategorija je točna">✓ U redu</button><button class="btn sm ghost" data-rv="cat">Kategorija</button><button class="btn sm ghost" data-rv="split">✂ Podijeli</button><button class="btn sm" data-rv="rc">🧾 Dodaj račun</button></div></div>`).join('');
    const mrows = um.map((t) => `<div class="rv" data-id="${t.id}"><div class="rv-i"><b>${esc(t.desc)}</b><small class="muted">${fmtDate(t.date)} · brzi/ručni unos karticom nije pronađen na izvodu</small></div><b class="rv-a">${eur2(t.amount)}</b>
      <div class="rv-b"><button class="btn sm" data-rv="link">Poveži s plaćanjem</button><button class="btn sm ghost" data-rv="del">Obriši unos</button></div></div>`).join('');
    $('#reviewList').innerHTML = (mrows ? `<h4 class="rv-h">Unosi koji nisu pronađeni na izvodu</h4>${mrows}` : '') + (rows || (!mrows ? '<div class="empty">Nema plaćanja koja čekaju provjeru.</div>' : '')) + (q.length > 40 ? `<div class="muted small">… i još ${q.length - 40}</div>` : '');
  }
  function splitDialog(t) {
    const rows = (t.split && t.split.length ? t.split : [{ category: t.category, amount: t.amount }]).map((s) => ({ category: s.category, amount: Math.abs(s.amount) }));
    const total = Math.abs(t.amount);
    A.openDialog(`<h3>✂ Podijeli plaćanje</h3><p class="muted small">${esc(t.desc)} · ${fmtDate(t.date)} · ukupno <b>${eur2(total)}</b>. Raspodijelite iznos po kategorijama (npr. 40 € hrana, 12 € drogerija).</p>
      <div id="spRows"></div><div class="row-btns"><button class="btn sm ghost" value="x" id="spAdd">+ Kategorija</button></div><div class="rc-sum" id="spSum"></div>
      <div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`, () => {
      const sum = rows.reduce((s, r) => s + (+r.amount || 0), 0);
      if (Math.abs(sum - total) > 0.05) { A.toast('Zbroj se mora slagati s ukupnim iznosom.'); return false; }
      t.split = rows.filter((r) => r.amount > 0).map((r) => ({ category: r.category, amount: -r2(+r.amount) }));
      t.category = t.split[0].category; t.reviewed = true; t.manualCat = true;
      A.save(); A.render(); A.toast('Plaćanje podijeljeno po kategorijama.');
    });
    const draw = () => {
      $('#spRows').innerHTML = rows.map((r, i) => `<div class="sp-row" data-i="${i}"><select data-f="category">${A.catOptions(r.category, -1)}</select><input data-f="amount" type="number" step="0.01" min="0" inputmode="decimal" value="${r.amount}"><button class="row-act" value="x" data-rm>✕</button></div>`).join('');
      const sum = rows.reduce((s, r) => s + (+r.amount || 0), 0), left = r2(total - sum);
      $('#spSum').innerHTML = `<span>Raspoređeno ${eur2(sum)}</span><span class="${Math.abs(left) < 0.05 ? 'up' : 'warn'}">${Math.abs(left) < 0.05 ? '✓ sve raspoređeno' : `preostalo ${eur2(left)}`}</span>`;
    };
    $('#spRows').addEventListener('input', (e) => { const i = +e.target.closest('[data-i]').dataset.i, f = e.target.dataset.f; rows[i][f] = f === 'amount' ? parseFloat(e.target.value) || 0 : e.target.value; const sum = rows.reduce((s, r) => s + (+r.amount || 0), 0), left = r2(total - sum); $('#spSum').innerHTML = `<span>Raspoređeno ${eur2(sum)}</span><span class="${Math.abs(left) < 0.05 ? 'up' : 'warn'}">${Math.abs(left) < 0.05 ? '✓ sve raspoređeno' : `preostalo ${eur2(left)}`}</span>`; });
    $('#spRows').addEventListener('click', (e) => { if (e.target.closest('[data-rm]')) { e.preventDefault(); rows.splice(+e.target.closest('[data-i]').dataset.i, 1); draw(); } });
    $('#spAdd').onclick = (e) => { e.preventDefault(); const sum = rows.reduce((s, r) => s + (+r.amount || 0), 0); rows.push({ category: 'Zdravlje i drogerija', amount: r2(Math.max(0, total - sum)) }); draw(); };
    draw();
  }
  function catDialog(t) {
    A.openDialog(`<h3>Kategorija</h3><p class="muted small">${esc(t.desc)} · ${eur2(t.amount)}</p><label>Kategorija<select name="category">${A.catOptions(t.category, -1)}</select></label>
      <div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Spremi</button></div>`, (fd) => {
      t.category = fd.get('category'); t.reviewed = true; t.manualCat = true; A.save(); A.render();
    });
  }
  function linkManualDialog(t) {
    const d0 = new Date(t.date);
    const cands = D().transactions.filter((x) => x.amount < 0 && x.source !== 'Ručni unos' && x.source !== 'Račun' && x.category !== A.TRANSFER_CAT && !x.receiptId && Math.abs((new Date(x.date) - d0) / 864e5 - 2) <= 4)
      .sort((a, b) => Math.abs(Math.abs(a.amount) + t.amount) - Math.abs(Math.abs(b.amount) + t.amount)).slice(0, 10);
    A.openDialog(`<h3>Poveži unos s plaćanjem</h3><p class="muted small">${esc(t.desc)} · ${eur2(t.amount)} · ${fmtDate(t.date)}</p>
      <label>Plaćanje s izvoda<select name="tx">${cands.map((x) => `<option value="${x.id}">${fmtDate(x.date)} · ${esc(x.desc.slice(0, 40))} · ${eur2(x.amount)}</option>`).join('')}</select></label>
      <div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Poveži</button></div>`, (fd) => {
      const c = D().transactions.find((x) => x.id === fd.get('tx')); if (!c) return false;
      c.category = t.category; c.manualCat = true; c.reviewed = true; c.note = [t.desc, t.note].filter(Boolean).join(' – ');
      if (t.tags) c.tags = [...new Set([...(c.tags || []), ...t.tags])];
      D().transactions = D().transactions.filter((x) => x !== t); A.save(); A.render(); A.toast('Povezano.');
    });
  }

  // ---------- POSTAVKE ----------
  function renderSettingsExtras() {
    const st = settings();
    $('#setTheme').value = localStorage.getItem('osobne-financije-tema') || 'auto';
    renderStylePick();
    $('#setReviewMin').value = st.reviewMin; $('#setSaveRate').value = st.saveRate;
    if (st.reminderTime) $('#remTime2').value = st.reminderTime;
    $('#tplList').innerHTML = D().templates.map((t) => `<div class="rule"><span>${esc(t.name)} · ${t.amount ? eur2(t.amount) : 'bez iznosa'} · ${esc(t.category)} ${t.kind === 'in' ? '(prihod)' : t.pay === 'cash' ? '💶' : t.pay === 'card' ? '💳' : ''}</span><button class="row-act" data-tdel="${t.id}">🗑</button></div>`).join('') || '<div class="empty">Nema predložaka.</div>';
  }
  // ---------- stilovi izgleda ----------
  const STYLES = [
    { id: 'minimal', name: 'Minimal (glavni)', sw: ['#fafafa', '#e4e4e7', '#18181b', '#10b981'] },
    { id: 'ponoc', name: 'Ponoć', sw: ['#0b1020', '#141c33', '#7c9cff', '#f5b544'] },
    { id: 'ocean', name: 'Ocean', sw: ['#03141b', '#0e303c', '#22d3ee', '#2dd4bf'] },
    { id: 'pijesak', name: 'Pijesak', sw: ['#f6f1e9', '#fffcf7', '#c2410c', '#f97316'] },
    { id: 'grafit', name: 'Grafit', sw: ['#0c0d10', '#1c1f26', '#d4ff3a', '#7dd3fc'] },
  ];
  const curStyle = () => localStorage.getItem('osobne-financije-stil') || 'minimal';
  function updateFavicon() {
    const l1 = cssVar('--logo1'), l2 = cssVar('--logo2'), on = cssVar('--onlogo');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l1}"/><stop offset="1" stop-color="${l2}"/></linearGradient></defs><rect width="128" height="128" rx="30" fill="url(#g)"/><g transform="translate(32 32) scale(2.667)" fill="none" stroke="${on}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${A.ICON_PATHS.wallet}</g></svg>`;
    const link = document.querySelector('link[rel=icon]'); if (link) link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
  }
  function applyStyle(id) {
    localStorage.setItem('osobne-financije-stil', id);
    if (id === 'ponoc') delete document.documentElement.dataset.style; else document.documentElement.dataset.style = id;
    const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = cssVar('--bg');
    updateFavicon(); renderStylePick(); A.applyChartTheme(); A.render();
  }
  function renderStylePick() {
    const el = $('#stylePick'); if (!el) return;
    el.innerHTML = STYLES.map((s) => `<button type="button" class="${s.id === curStyle() ? 'on' : ''}" data-style="${s.id}"><span class="sw">${s.sw.map((c) => `<i style="background:${c}"></i>`).join('')}</span>${s.name}</button>`).join('');
    el.querySelectorAll('button').forEach((b) => (b.onclick = () => applyStyle(b.dataset.style)));
  }

  function applyTheme(v) {
    localStorage.setItem('osobne-financije-tema', v);
    document.documentElement.dataset.theme = v === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : v;
    const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = cssVar('--bg');
    updateFavicon(); A.applyChartTheme(); A.render();
  }

  // ---------- događaji ----------
  function wire() {
    $('#btnQuick').onclick = () => quickAdd();
    $('#fab').onclick = () => quickAdd();
    $('#tplChips').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; quickAdd(D().templates.find((t) => t.id === b.dataset.t) || null); };
    $('#btnNoSpend').onclick = () => { D().checkins.push(todayISO()); A.save(); A.render(); A.toast('Zabilježeno: danas bez troškova. 🔥'); };
    $('#btnReminder').onclick = () => downloadReminder($('#remTime').value);
    $('#btnReminder2').onclick = () => downloadReminder($('#remTime2').value);
    $('#btnGoal').onclick = () => openGoalDialog();
    $('#goals').onclick = (e) => {
      const el = e.target.closest('[data-gid]'); if (!el) return; const g = D().goals.find((x) => x.id === el.dataset.gid);
      if (e.target.closest('[data-gedit]')) openGoalDialog(g);
      if (e.target.closest('[data-gadd]')) A.openDialog(`<h3>Uplata: ${esc(g.name)}</h3><label>Iznos (€)<input name="v" type="number" min="1" step="1" required autofocus></label><div class="act"><button class="btn ghost" value="cancel" formnovalidate>Odustani</button><button class="btn">Dodaj</button></div>`, (fd) => { g.saved = (g.saved || 0) + +fd.get('v'); A.save(); A.render(); });
    };
    $('#tagsList').onclick = (e) => { const el = e.target.closest('[data-tag]'); if (!el) return; A.go('transakcije'); $('#fScope').value = 'all'; A.renderTx(); $('#fTag').value = el.dataset.tag; A.renderTx(); };
    $('#heat').onclick = (e) => { const el = e.target.closest('[data-day]'); if (!el) return; A.setTxDay(el.dataset.day); A.go('transakcije'); };
    $('#btnDebt').onclick = () => openDebtDialog();
    $('#debts').onclick = (e) => { if (e.target.closest('[data-dedit]')) openDebtDialog(D().debts.find((x) => x.id === e.target.closest('[data-did]').dataset.did)); };
    $('#reviewList').onclick = (e) => {
      const b = e.target.closest('[data-rv]'); if (!b) return;
      const t = D().transactions.find((x) => x.id === b.closest('[data-id]').dataset.id); if (!t) return;
      const a = b.dataset.rv;
      if (a === 'ok') { t.reviewed = true; A.save(); A.render(); }
      if (a === 'cat') catDialog(t);
      if (a === 'split') splitDialog(t);
      if (a === 'rc') A.chooseReceipt(t.id);
      if (a === 'link') linkManualDialog(t);
      if (a === 'del') { D().transactions = D().transactions.filter((x) => x !== t); A.save(); A.render(); }
    };
    $('#setTheme').onchange = (e) => applyTheme(e.target.value);
    $('#setReviewMin').onchange = (e) => { settings().reviewMin = Math.max(0, +e.target.value || 0); A.save(); };
    $('#setSaveRate').onchange = (e) => { settings().saveRate = Math.min(80, Math.max(0, +e.target.value || 0)); A.save(); };
    $('#tplList').onclick = (e) => { const b = e.target.closest('[data-tdel]'); if (!b) return; D().templates = D().templates.filter((t) => t.id !== b.dataset.tdel); A.save(); renderSettingsExtras(); };
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if ((localStorage.getItem('osobne-financije-tema') || 'auto') === 'auto') applyTheme('auto'); });
  }

  // ---------- prečaci i dijeljenje (točka 4) ----------
  async function handleLaunch() {
    const p = new URLSearchParams(location.search), akc = p.get('akcija');
    if (!akc) return;
    history.replaceState(null, '', location.pathname);
    if (akc === 'brzo') setTimeout(() => quickAdd(), 300);
    if (akc === 'racun') setTimeout(() => A.chooseReceipt(), 300);
    if (akc === 'brojila') setTimeout(() => A.go('brojila'), 200);
    if (akc === 'dijeljeno') {
      try {
        const cache = await caches.open('moje-financije-dijeljeno');
        const res = await cache.match('dijeljeni-racun');
        if (res) {
          const blob = await res.blob(), name = decodeURIComponent(res.headers.get('x-name') || 'racun');
          await cache.delete('dijeljeni-racun');
          setTimeout(() => A.startReceipt(new File([blob], name, { type: blob.type })), 300);
        }
      } catch (e) { A.toast('Dijeljenu datoteku nije moguće otvoriti.'); }
    }
  }

  return {
    init() { settings(); seedGoals(); wire(); handleLaunch(); updateFavicon(); },
    startView() { return matchMedia('(max-width: 820px)').matches ? 'danas' : 'pregled'; },
    afterRender(view) {
      if (view === 'danas') renderToday();
      if (view === 'planiranje') renderPlanningExtras();
      if (view === 'investicije') renderInvestExtras();
      if (view === 'racuni') renderReview();
      if (view === 'postavke') renderSettingsExtras();
      $('.month-pick').style.visibility = ['pregled', 'transakcije', 'planiranje', 'racuni'].includes(view) ? 'visible' : 'hidden';
      $('#fab').hidden = view === 'postavke' || view === 'brojila';
    },
    dashboard,
    reviewQueue,
  };
}
