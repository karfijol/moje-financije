// Čitanje računa s fotografije pomoću Claude API-ja (vaš API ključ, poziv izravno iz preglednika).

const CFG = 'osobne-financije-claude';
export const getClaudeCfg = () => { try { return JSON.parse(localStorage.getItem(CFG)) || null; } catch (e) { return null; } };
export const setClaudeCfg = (c) => (c ? localStorage.setItem(CFG, JSON.stringify(c)) : localStorage.removeItem(CFG));

// Potkategorije stavki i kojoj kategoriji rashoda pripadaju.
export const ITEM_SUBCATS = {
  'Meso i riba': 'Hrana i namirnice', 'Mliječni proizvodi i jaja': 'Hrana i namirnice', 'Voće i povrće': 'Hrana i namirnice',
  'Kruh i peciva': 'Hrana i namirnice', 'Suhi proizvodi i konzerve': 'Hrana i namirnice', 'Smrznuto i gotova jela': 'Hrana i namirnice',
  'Slatkiši i grickalice': 'Hrana i namirnice', 'Bezalkoholna pića': 'Hrana i namirnice', 'Kava i čaj': 'Hrana i namirnice',
  'Alkohol': 'Hrana i namirnice', 'Dječja hrana i potrepštine': 'Djeca', 'Povratna naknada (ambalaža)': 'Hrana i namirnice',
  'Kućna kemija i čišćenje': 'Dom i vrt', 'Kućanstvo i posuđe': 'Dom i vrt', 'Alat, vrt i majstorski materijal': 'Dom i vrt', 'Za kućne ljubimce': 'Dom i vrt',
  'Kozmetika i higijena': 'Zdravlje i drogerija', 'Lijekovi i ljekarna': 'Zdravlje i drogerija',
  'Odjeća i obuća': 'Odjeća i sport', 'Sport i rekreacija': 'Odjeća i sport', 'Igračke i školski pribor': 'Djeca',
  'Gorivo': 'Gorivo i auto', 'Auto dijelovi i održavanje': 'Gorivo i auto',
  'Hrana i piće u restoranu / kafiću': 'Restorani i kafići', 'Tisak, cigarete i lutrija': 'Slobodno vrijeme i pokloni',
  'Elektronika': 'Dom i vrt', 'Pokloni i cvijeće': 'Slobodno vrijeme i pokloni', 'Ostale namirnice': 'Hrana i namirnice', 'Usluga': 'Ostalo', 'Ostalo': 'Ostalo',
};

const SCHEMA = {
  type: 'object',
  properties: {
    is_receipt: { type: 'boolean' },
    store: { type: 'string' },
    store_address: { type: 'string' },
    date: { type: 'string', description: 'YYYY-MM-DD ili prazno' },
    time: { type: 'string' },
    total: { type: 'number' },
    payment: { type: 'string', enum: ['kartica', 'gotovina', 'nepoznato'] },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          raw: { type: 'string', description: 'naziv stavke kako piše na računu' },
          name: { type: 'string', description: 'razumljiv naziv na hrvatskom, bez skraćenica' },
          quantity: { type: 'number' },
          amount: { type: 'number', description: 'ukupni iznos stavke u EUR nakon popusta na tu stavku' },
          subcategory: { type: 'string', enum: Object.keys(ITEM_SUBCATS) },
        },
        required: ['raw', 'name', 'quantity', 'amount', 'subcategory'],
        additionalProperties: false,
      },
    },
    discount_total: { type: 'number', description: 'popusti koji nisu raspoređeni na stavke (pozitivan broj), inače 0' },
    notes: { type: 'string' },
  },
  required: ['is_receipt', 'store', 'store_address', 'date', 'time', 'total', 'payment', 'items', 'discount_total', 'notes'],
  additionalProperties: false,
};

const PROMPT = `Ovo je fotografija računa iz trgovine, restorana, benzinske ili ljekarne (najčešće iz Hrvatske, iznosi u EUR).
Pročitaj račun i vrati podatke prema shemi:
- store: naziv trgovine/obrta (npr. "Konzum", "Lidl", "Kaufland", "Petrol"), store_address ako piše.
- date u formatu YYYY-MM-DD, time HH:MM.
- total: ukupno za platiti (UKUPNO / ZA PLATITI / TOTAL).
- payment: "kartica" ako piše kartica/Visa/Mastercard/Maestro/karticom, "gotovina" ako piše gotovina/novčanice, inače "nepoznato".
- items: svaka stavka posebno. raw = tekst s računa; name = jasan naziv (npr. "MLIJ.DUK.2,8%1L" -> "Mlijeko Dukat 2,8% 1 l").
  amount je ukupni iznos retka nakon popusta za tu stavku (ako je ispod stavke redak popusta, oduzmi ga od te stavke).
  Povratnu naknadu za ambalažu stavi kao zasebnu stavku s potkategorijom "Povratna naknada (ambalaža)".
  Ne uključuj retke PDV-a, međuzbrojeve, ZKI/JIR, bodove kartice vjernosti ni načine plaćanja.
- discount_total: popusti na cijeli račun koji nisu raspoređeni po stavkama (pozitivan broj), inače 0.
- Zbroj stavki minus discount_total treba odgovarati totalu; ako se ne slaže zbog nečitljivog dijela, napiši to u notes.
- Ako slika nije račun, is_receipt=false i prazna lista stavki.`;

// Smanji fotografiju (mobitel snima 4000+ px) da poziv bude brži i jeftiniji.
export async function prepareImage(file, maxSide = 1600) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL('image/jpeg', 0.85);
  const t = document.createElement('canvas'); const ts = 160 / Math.max(c.width, c.height);
  t.width = Math.round(c.width * ts); t.height = Math.round(c.height * ts);
  t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
  return { base64: dataUrl.split(',')[1], preview: dataUrl, thumb: t.toDataURL('image/jpeg', 0.6) };
}

export async function readReceipt(base64) {
  const cfg = getClaudeCfg();
  if (!cfg || !cfg.key) throw new Error('Nema Claude API ključa. Upišite ga u Postavkama.');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': cfg.key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: cfg.model || 'claude-haiku-5-5',
      max_tokens: 8000,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } },
        { type: 'text', text: PROMPT },
      ] }],
      output_config: { format: { type: 'json_schema', schema: SCHEMA } },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || res.statusText;
    if (res.status === 401) throw new Error('API ključ nije ispravan.');
    if (res.status === 429) throw new Error('Previše zahtjeva – pokušajte za minutu.');
    throw new Error(`Claude API (${res.status}): ${msg}`);
  }
  const text = (body.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  const r = JSON.parse(text);
  r.usage = body.usage;
  return r;
}

export async function testKey(cfg) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: cfg.model || 'claude-haiku-5-5', max_tokens: 20, messages: [{ role: 'user', content: 'Odgovori samo: OK' }] }),
  });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b?.error?.message || `HTTP ${res.status}`);
  return true;
}
