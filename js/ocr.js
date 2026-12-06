// Besplatno čitanje računa na samom uređaju (Tesseract OCR, hrvatski jezik). Ništa se ne šalje na internet.

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

// Ključne riječi (bez dijakritika) -> potkategorija. Uključene su i česte skraćenice s računa.
const KEYWORDS = [
  ['Povratna naknada (ambalaža)', /povrat\w* nak|povratn|ambalaz/],
  ['Alkohol', /\bpivo\b|\bpiva\b|ozujsko|karlovacko|tomislav|heineken|\bpan\b|staropramen|\bvino\b|\bvina\b|grasevina|merlot|rakij|vodka|votka|whisk|viljamovk|pelinkov|jager|stock|liker|gin\b|\brum\b|cider|radler|laško|lasko|tuborg|budweiser|beck/],
  ['Kava i čaj', /\bkava\b|\bkave\b|barcaff|franck|nescaf|jacobs|lavazza|espresso|\bcaj\b|\bcaja\b/],
  ['Bezalkoholna pića', /\bsok\b|sokovi|\bvoda\b|jamnica|jana\b|coca|cola|pepsi|fanta|sprite|cedevita|ledeni caj|nestea|mineral|negazir|gazir|\bdjus|\bjuice|energet|red bull|schweppes|cockta/],
  ['Dječja hrana i potrepštine', /pelen|pampers|huggies|babylove|dj?ecj|\bbaby|bebi|kasic|hipp|bebivita|vlazne maramice/],
  ['Slatkiši i grickalice', /cokol|milka|kinder|keks|bombon|\bcips|chips|smoki|napolitan|sladoled|grickal|kikiriki|stapic|cracker|krekeri|domacic|jaffa|bajader|kras|dorina|kolac|torta|nutella|lino lada|medenjak|gumene/],
  ['Mliječni proizvodi i jaja', /mlijek|\bmlij|jogurt|\bjog\b|kefir|\bsir\b|sirni|gauda|edamer|mozzar|vrhnj|maslac|margarin|\bjaja\b|\bjaje|skuta|zdenk|puding|\bmlj\b|dukat|vindija|z bregov|ab kultur|acidofil/],
  ['Meso i riba', /meso|\bmes\b|pilec|piletin|\bpil\.|puret|svinj|junet|govedin|teletin|mljeven|kobas|cevap|pljeskav|sunk|salam|prsut|slanin|hrenovk|kulen|pasteta|\bfile\b|\bfilet|\briba\b|tuna|sardin|losos|oslic|lignj|kosti|batak|krilca|zabatak|steak|odrezak/],
  ['Voće i povrće', /jabuk|\bjab\b|banan|narance|naranc|mandarin|limun|grozd|kruska|jagod|breskv|lubenic|dinj|kivi|krumpir|\bluk\b|cesnjak|rajcic|paprik|krastav|salat|mrkv|kupus|tikvic|brokul|cvjetac|spinat|patlidz|gljiv|sampinj|avokad|\bvoce|\bpovrce/],
  ['Kruh i peciva', /kruh|pecivo|kifl|burek|baget|\btost\b|pogac|lepinj|kroasan|krafn|\bbrot|zemlj|\bpite?\b|\bpita\b|integraln/],
  ['Smrznuto i gotova jela', /smrz|pizza|lazanj|\bgotov|zamrz|pommes|pomfrit|riblji stapic/],
  ['Suhi proizvodi i konzerve', /tjesten|spaget|makaron|\briza\b|brasno|secer|\bulje\b|maslinov|\bsol\b|konzerv|\bgrah|lece|umak|ketchup|kecap|majonez|senf|zacin|vegeta|\bjuha|kukuruz|zob|musli|corn ?flakes|pahuljic|ocat|kvasac|prasak za|\bmed\b|dzem|marmelad|pasta za|ajvar|grasak|sardel/],
  ['Kućna kemija i čišćenje', /deterdz|ariel|persil|faks|omeksiv|lenor|silan|cistac|domestos|\bjar\b|fairy|\bwc\b|spuzv|vrec\w* za sm|toaletni|toal\.? ?pap|wc papir|papirnat|ubrus|izbjeljiv|\bvanish|calgon|tablete za perilic|finish|somat|krpa|krpe|osvjezivac/],
  ['Kozmetika i higijena', /sampon|regenerator|gel za|tus gel|sapun|pasta za zube|zubna pasta|cetkic|dezodor|\bdeo\b|antiperspir|krema|losion|brijac|gillette|ulosc|tampon|higijensk|maramic|nivea|dove|colgate|labello|vatic|stapici za usi|pjena za|lak za|boja za kosu|parfem/],
  ['Lijekovi i ljekarna', /tablet|sirup|kapi\b|lijek|vitamin|magnez|probiotik|flaster|\bmg\b|ibuprofen|paracetamol|neofen|lekadol|aspirin|kapsul/],
  ['Za kućne ljubimce', /za pse|za psa|za mack|whiskas|pedigree|felix|friskies|purina|posip|hrana za/],
  ['Tisak, cigarete i lutrija', /cigaret|marlboro|winston|camel|ronhill|\bmarlboro|duhan|iqos|heets|terea|tisak|novine|casopis|\bloto|lutrij|srecka|eurojackpot/],
  ['Gorivo', /eurodiz|eurodies|eurosuper|benzin|dizel|diesel|gorivo|\bunp\b|autoplin|\blpg\b|\bes ?95|\bes ?100|\bed\b/],
  ['Auto dijelovi i održavanje', /antifriz|tekucina za stakl|\bulje za motor|motorno ulje|pranje vozila|autopraon|brisac/],
  ['Kućanstvo i posuđe', /zarulj|baterij|posud|tanjur|casa|salic|folija|papir za pecenje|alu folij|vrecic|svijec|upaljac|sibic/],
  ['Alat, vrt i majstorski materijal', /vijak|vijci|tipl|ljepil|silikon|boja\b|kist|\bvalj|zemlja za|supstrat|sjeme|gnojiv|cvijece|presadnic|lonac za cvijec|crijevo|alat/],
  ['Odjeća i obuća', /majic|hlace|carap|gace|tenisic|cipel|jakna|duks|haljin|pidzam/],
  ['Igračke i školski pribor', /igrack|lego|bojic|flomast|biljeznic|olovk|gumica|skolsk|ruksak/],
  ['Hrana i piće u restoranu / kafiću', /\bmenu\b|meni dana|pizza mar|cevapcic|pomfrit|kava s mlij|kapucin|cappucc|macchiato|espresso|toceno|tocen|\bdeci\b|0[,.]5 ?l toc|kokta/],
];

const STORE_DEFAULT = [
  [/konzum|lidl|kaufland|spar|interspar|plodine|studenac|tommy|metro|eurospin|ktc|boso|ribola|trgovina|market|aska|\bntl\b|mesnic|pekar|mlinar/, 'Ostale namirnice'],
  [/\bdm\b|dm-drogerie|muller|mueller|bipa|drogerij/, 'Kozmetika i higijena'],
  [/ljekarn|apoteka|farmac/, 'Lijekovi i ljekarna'],
  [/petrol|\bina\b|tifon|crodux|lukoil|\bmol\b|shell|omv|benzinsk/, 'Gorivo'],
  [/restoran|caffe|cafe|bar\b|pivnic|bistro|pizzer|konoba|mcdonald|burger|kfc|fast food|pub/, 'Hrana i piće u restoranu / kafiću'],
  [/pevex|bauhaus|merkur|emmezeta|jysk|ikea|feroterm|bricoman|centar vijaka/, 'Alat, vrt i majstorski materijal'],
];

const STORES = ['Konzum', 'Lidl', 'Kaufland', 'Interspar', 'Spar', 'Plodine', 'Studenac', 'Tommy', 'Metro', 'Eurospin', 'KTC', 'Ribola', 'Boso', 'dm', 'Müller', 'Bipa', 'Petrol', 'INA', 'Tifon', 'Crodux', 'Lukoil', 'MOL', 'Pevex', 'Bauhaus', 'Emmezeta', 'Jysk', 'Ikea', 'Decathlon', 'Pepco', 'Tedi', 'Mlinar', 'Pan-Pek', 'Tisak', "McDonald's"];

const NOT_ITEM = /pdv|porez|osnovic|oib|zki|jir|medu ?zbroj|meduzbroj|ukupno|za platit|za uplat|total|kartic|gotovin|maestro|mastercard|visa|uplacen|vraceno|povrat novca|blagajn|racun br|rac\. ?br|operater|kasa|\bsum\b|stopa|iznos pdv|naknada za|bodov|stedite|ustedjeli|ustedili|hvala|dobrodosli|www|tel\b|fax|adresa|nacin plac|placeno|izdano|vrijeme|datum|broj racuna|r1|oznaka/;

export function guessSub(name, store, itemRules = {}) {
  const k = itemKeyNorm(name);
  if (itemRules[k]) return itemRules[k];
  const n = norm(name);
  for (const [sub, rx] of KEYWORDS) if (rx.test(n)) return sub;
  const s = norm(store || '');
  for (const [rx, sub] of STORE_DEFAULT) if (rx.test(s)) return sub;
  return 'Ostalo';
}
export function itemKeyNorm(name) {
  return norm(name).replace(/[\d.,%*x]+\s*(l|kg|g|ml|kom|lit)?\b/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
}

const PRICE = /(-?\d{1,4}[.,]\d{2})\s*[:;.,]?\s*(?:€|eur|[a-e]|\*)?\s*$/i;
const toNum = (s) => parseFloat(s.replace(',', '.'));

// Iz OCR teksta izvuci trgovinu, datum, ukupno i stavke.
export function parseReceiptText(text, itemRules = {}) {
  const lines = text.split('\n').map((l) => l.replace(/[|_~]/g, ' ').replace(/\s+/g, ' ').trim()).filter((l) => l.length > 1);
  const all = norm(lines.join('\n'));
  let store = '';
  for (const s of STORES) if (new RegExp(`\\b${norm(s).replace(/[.*+?^${}()|[\]\\']/g, '\\$&')}\\b`).test(all)) { store = s; break; }
  if (!store) store = (lines.find((l) => /[a-zA-ZčćšžđČĆŠŽĐ]{3,}/.test(l)) || 'Nepoznato').slice(0, 40);

  let date = '', time = '';
  const dm = all.match(/(\d{1,2})[.\/-](\d{1,2})[.\/-](20\d{2})/);
  if (dm) date = `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
  const tm = all.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/);
  if (tm) time = `${tm[1].padStart(2, '0')}:${tm[2]}`;

  let total = 0, totalIdx = -1;
  lines.forEach((l, i) => {
    const n = norm(l);
    if (totalIdx < 0 && /ukupno|za platiti|za uplatu|total|ukupan iznos|sveukupno/.test(n) && !/pdv|porez|osnov/.test(n)) {
      const m = l.match(/(\d{1,5}[.,]\d{2})(?!.*\d[.,]\d{2})/) || (lines[i + 1] || '').match(/(\d{1,5}[.,]\d{2})/);
      if (m) { total = toNum(m[1]); totalIdx = i; }
    }
  });
  const payment = /gotovin|novcanic/.test(all) ? 'gotovina' : /kartic|maestro|mastercard|visa|diners|amex|kartica/.test(all) ? 'kartica' : 'nepoznato';

  const end = totalIdx >= 0 ? totalIdx : lines.length;
  const items = [];
  let pendingName = '';
  for (let i = 0; i < end; i++) {
    const l = lines[i], n = norm(l);
    const m = l.match(PRICE);
    if (!m) { if (/[a-zA-Z]{3,}/.test(l) && !NOT_ITEM.test(n)) pendingName = l; continue; }
    if (NOT_ITEM.test(n)) { pendingName = ''; continue; }
    const amount = toNum(m[1]);
    let name = l.slice(0, m.index).trim();
    // redak tipa "2 x 1,19" ili "0,532 kg x 9,99" – naziv je u prethodnom retku
    const qtyOnly = /^[\d\s.,x*]+$/i.test(name) || /^[\d.,]+\s*(x|\*|kom|kg|l)\b[\s\dx*.,]*$/i.test(name);
    if (qtyOnly && !pendingName) continue; // redak s količinom ispod stavke koja već ima iznos
    let quantity = 1;
    const q = name.match(/(\d+(?:[.,]\d+)?)\s*(?:x|\*)\s*\d+[.,]\d{2}/i);
    if (q) quantity = toNum(q[1]);
    if (qtyOnly && pendingName) name = pendingName;
    name = name.replace(/(\d+(?:[.,]\d+)?)\s*(?:x|\*)\s*\d+[.,]\d{2}\s*$/i, '').replace(/\s+\d+[.,]\d{2}\s*$/, '').trim();
    pendingName = '';
    if (!/[a-zA-ZčćšžđČĆŠŽĐ]{2,}/.test(name)) continue;
    if (amount < 0 || /popust|akcij|snizen|kupon|bonus/.test(n)) {
      if (items.length) items[items.length - 1].amount = Math.round((items[items.length - 1].amount - Math.abs(amount)) * 100) / 100;
      continue;
    }
    if (amount === 0 || amount > 2000) continue;
    items.push({ raw: l, name: tidy(name), quantity, amount, sub: guessSub(name, store, itemRules) });
  }
  if (!total) total = Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100;
  return { is_receipt: items.length > 0 || total > 0, store, date, time, total, payment, items, discount: 0, notes: '' };
}

function tidy(s) {
  s = s.replace(/^[\d\s.*#-]+(?=[A-Za-zČĆŠŽĐčćšžđ])/, '').replace(/\s{2,}/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

// ----- preglednik -----
let workerPromise = null;
let progressCb = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Ne mogu učitati OCR biblioteku.')); document.head.appendChild(s); });
}
function getWorker(onProgress) {
  progressCb = onProgress;
  if (!workerPromise) {
    const base = new URL('../vendor/tesseract/', import.meta.url).href;
    workerPromise = (window.Tesseract ? Promise.resolve() : loadScript(base + 'tesseract.min.js'))
      .then(() => window.Tesseract.createWorker('hrv', 1, {
        workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true,
        logger: (m) => progressCb && progressCb(m),
      }))
      .then(async (w) => { await w.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '6' }); return w; })
      .catch((e) => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

// Pripremi sliku za OCR: sivo, pojačan kontrast, dovoljna veličina.
async function preprocess(file) {
  const bmp = await createImageBitmap(file);
  const target = 1800, scale = Math.min(2.5, target / Math.max(bmp.width, bmp.height) * (bmp.height > bmp.width ? 1.4 : 1));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
  let min = 255, max = 0;
  for (let i = 0; i < d.length; i += 4) { const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = g; if (g < min) min = g; if (g > max) max = g; }
  const rng = Math.max(1, max - min);
  for (let i = 0; i < d.length; i += 4) { let g = ((d[i] - min) / rng) * 255; g = g < 128 ? g * 0.6 : 255 - (255 - g) * 0.6; d[i] = d[i + 1] = d[i + 2] = g; }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function ocrReceipt(file, itemRules, onProgress) {
  const w = await getWorker(onProgress);
  const canvas = await preprocess(file);
  const { data } = await w.recognize(canvas);
  const r = parseReceiptText(data.text, itemRules);
  r.ocrText = data.text;
  return r;
}
