// Kategorije i automatska pravila za razvrstavanje transakcija.

export const EXPENSE_CATS = [
  { id: 'Hrana i namirnice', color: '#f59e0b', icon: '🛒' },
  { id: 'Restorani i kafići', color: '#fb7185', icon: '🍔' },
  { id: 'Gorivo i auto', color: '#60a5fa', icon: '⛽' },
  { id: 'Kredit i rate', color: '#a78bfa', icon: '🏦' },
  { id: 'Režije i telekom', color: '#34d399', icon: '💡' },
  { id: 'Dom i vrt', color: '#84cc16', icon: '🏡' },
  { id: 'Djeca', color: '#f472b6', icon: '🧸' },
  { id: 'Zdravlje i drogerija', color: '#22d3ee', icon: '💊' },
  { id: 'Odjeća i sport', color: '#e879f9', icon: '👕' },
  { id: 'Putovanja', color: '#38bdf8', icon: '✈️' },
  { id: 'Slobodno vrijeme i pokloni', color: '#fbbf24', icon: '🎁' },
  { id: 'Osiguranja', color: '#818cf8', icon: '🛡️' },
  { id: 'Porezi i pristojbe', color: '#94a3b8', icon: '🏛️' },
  { id: 'Bankovne naknade i kamate', color: '#ef4444', icon: '💸' },
  { id: 'Gotovina', color: '#a3a3a3', icon: '💶' },
  { id: 'Pivara Karanac – troškovi', color: '#d97706', icon: '🍺' },
  { id: 'Pixy photo booth – troškovi', color: '#c084fc', icon: '📸' },
  { id: 'Investicije i štednja', color: '#10b981', icon: '📈' },
  { id: 'Ostalo', color: '#64748b', icon: '•' },
];

export const INCOME_CATS = [
  { id: 'Plaća', color: '#22c55e', icon: '💼' },
  { id: 'Pixy photo booth', color: '#c084fc', icon: '📸' },
  { id: 'Pivara Karanac', color: '#f59e0b', icon: '🍺' },
  { id: 'Putni nalozi i naknade', color: '#38bdf8', icon: '🧾' },
  { id: 'Ostali prihodi', color: '#94a3b8', icon: '➕' },
];

// Prijenosi se ne broje ni kao prihod ni kao rashod (otplata kartice, Revolut nadoplata, štednja, kredit).
export const TRANSFER_CAT = 'Prijenos (ne broji se)';

export const ALL_CATS = [...EXPENSE_CATS, ...INCOME_CATS, { id: TRANSFER_CAT, color: '#475569', icon: '⇄' }];
export const catColor = (id) => (ALL_CATS.find((c) => c.id === id) || { color: '#64748b' }).color;
export const catIcon = (id) => (ALL_CATS.find((c) => c.id === id) || { icon: '•' }).icon;

// Redoslijed je bitan: prvo pravilo koje odgovara pobjeđuje.
const EXPENSE_RULES = [
  [TRANSFER_CAT, /NAPLATA PO PBZCARD/i, 'card'],
  [TRANSFER_CAT, /#WithSave|WithSave|Uplata vozila|ISPLATA KREDITA|Prijenos s mog računa/i],
  [TRANSFER_CAT, /Revolut/i, 'revolut'],
  ['Kredit i rate', /Naplata kredita|AGRONOM|GUMI-?MAJOR|RATA \d/i],
  ['Gotovina', /\bATM\b|Isplata u poslovnici|ISPLATA S RA|Isplata na POS/i],
  ['Bankovne naknade i kamate', /Naplaćene|NAKNADA|KAMATA|Naknada|ČLANARINA ZA ON-LINE/],
  ['Osiguranja', /osiguranj|Premija|Polica/i],
  ['Pivara Karanac – troškovi', /kegov|ambalaž|\bslad\b|hmelj/i],
  ['Pixy photo booth – troškovi', /booth|pixy/i],
  ['Režije i telekom', /režije|Iskon|VODA|Vodna|Telemach|R900\/900|Komunalna|KN i NUV|bonbon|GODIŠNJEM OBRA|MESSER|T-CENTAR|HGSPOT|Racun za:|HEP|A1 Hrvatska|Hrvatski Telekom/i],
  ['Djeca', /Roko|Franka|Šimun|vrti|IGRAČA|DJETETA|nogomet|Plaćanje računa: |PENKALA|ZNANJE|CICIBAN|Peg Perego|uciteljici/i],
  ['Porezi i pristojbe', /Porez|javnih davanja|NARODNE NOVINE|JAVNI BILJEZNIK|PU ?OS|PUOSJE|osobnu iskaznicu|UKVI|PLACANJE DPK/i],
  ['Putovanja', /Irsku|Budimpe|karte i smje|za put\b|avion|Prodigy|RYANAIR|Sixt|CAMPING|HOTEL|Aquaworld|Budapest|Bruxelles|Brussels|ANTWERPEN|Herentals|Gosselies|Charleroi|BRUGGE|OOSTENDE|WESTENDE|BLANKENBERGE|Ixelles|ZAVENTEM|Muenchen|Munchen|Nuernberg|Hoexter|NEU-ISEN|TFL|\bERD\b|Vecses|Graz|Okrug Gornji|TROGIR|MEDULIN|BALE|\bPULA\b|RIJEKA|OPATIJA|\bNP |KAMP|Booking|Airbnb|Wizz|Croatia Airlines|Flixbus/i],
  ['Gorivo i auto', /PETROL|INA BP|INA OSIJEK|TIFON|\bMOL |Lukoil|CORAL CROATIA|BENZIN|AUTOCESTA|Cestarin|\bCVH\b|AUTOSLAVONIJA|Automobili|TOKIC|C\.I\.A\.K|BODIRKOVIC|AC PM|Q-PARK|TAXI|GRADSKI PRIJEVOZ|registracij|tehnički|CVH|Bolt|Uber/i],
  ['Restorani i kafići', /MCDONALD|MCDRIVE|BURGER KING|KFC|GLOVO|Wolt|POS \d\d[A-Z]{3} OS|PIVNICA|Restoran|PIZZ|BISTRO|KOD JAVORA|KUSAONA|BARANJSKA KUCA|Lega Food|CHIPOTEKA|DELECTO|COPACABANA|STARBUCKS|MY FOOD|BIERHUIS|COME AGAIN|POLLEO|Gaststaetten|EATWELL|Airport Bar|FACILITY|\bcaff?e\b/i],
  ['Hrana i namirnice', /KONZUM|SPAR|LIDL|KAUFLAND|PLODINE|METRO|TOMMY|STUDENAC|ASKA|BOSKOVIC|MLINAR|MESNICA|PERUTNINA|TESCO|ALDI|BILLA|BAECKEREI|BECK|VINKOPROM|pršut|kobasice|EUROOSIJEK|\bMP\d* OSIJEK|PBZMASS|ZELDA|\bNTL|KEKS PAY|KEKS\*|Loop in|UZARIJA|pekar/i],
  ['Zdravlje i drogerija', /LJEK|MULLER|MUeLLER|\bDM\b|DMP|BIPA|LJEKARN|PHARM|APOTHEKE|FARMACIA|POLIK|ZUBNI|EPIDEMIOLOG|optika|Lens|CAPELLI|Barbershop|frizer|PROTEIN|ZRCALO/i],
  ['Odjeća i sport', /H & M|HM Hennes|HENNES|ZARA|BENETTON|\bCCC\b|C & A|DECHATLON|DECATHLON|SPORT|TEDI|PEPCO|ZALANDO|TEKSTIL|LEGA-LEGA|LEZAJ|Oprema/i],
  ['Dom i vrt', /Pevex|JYSK|JYKS|IKEA|BAUHAUS|MERKURY|FEROTERM|FERO-TERM|IZOLIRKA|VRTNI|perilic|kauč|stol\b|ELEKTROMARKET|ELIPSO|STROJOPROMET|GALMET|SCHRACK|VELEKEM|KAPITAL GRUPA|BIJELIC|LINKS|HIMERA|KOVAC CARDA|POLJO|keramik|gedore|svrdlo|PET CENTAR|ZOO CITY|Ponuda br|ponud|DOBAR PARTNER|Franck|Box Now|PAKETOMAT|POSTA|Web narud|narudžbi|Karanac|emmezeta|Husqvarna/i],
  ['Slobodno vrijeme i pokloni', /CINESTAR|BAZENI|poklon|vijenac|ljubic|ljubav|Članarina za|TISAK|donacij|Netflix|Spotify|HBO|Disney/i],
  ['Investicije i štednja', /trezorsk|obveznic|ZLATO|gold|Trading ?212|Interactive Brokers|Finax|mirovinsk|DMF|\bETF\b|Kovnica/i],
];

const INCOME_RULES = [
  [TRANSFER_CAT, /ISPLATA KREDITA|Top-?up|Prijenos na moj račun|Sa ziro|Moja uplata|Polaganje gotov|ZAPRIMANJE HRK/i],
  ['Pixy photo booth', /booth|pixy|fotokutij|photo/i],
  ['Pivara Karanac', /pivar|pivo|keg|craft/i],
  ['Plaća', /Plaća\/Mirovina|Placa|placa|plaća|DPD|salary/i],
  ['Putni nalozi i naknade', /P\.N\.|putni nalog|Cestarine|naknad/i],
];

export function categorize(desc, amount, userRules = []) {
  for (const r of userRules) {
    if (r.pattern && desc.toLowerCase().includes(r.pattern.toLowerCase()) && (r.sign === 0 || Math.sign(amount) === r.sign)) {
      return { category: r.category, covered: null };
    }
  }
  if (amount > 0) {
    for (const [cat, rx] of INCOME_RULES) if (rx.test(desc)) return { category: cat, covered: null };
    return { category: 'Ostali prihodi', covered: null };
  }
  for (const [cat, rx, covered] of EXPENSE_RULES) if (rx.test(desc)) return { category: cat, covered: covered || null };
  return { category: 'Ostalo', covered: null };
}

// Kratak naziv trgovca za grupiranje ("KONZUM P-0906 OSIJEK" -> "KONZUM").
const BRANDS = [
  ['Bankomat', /\bATM\b|ISPLATA S RA/i], ['Konzum', /KONZUM/i], ['Spar', /SPAR/i], ['Kaufland', /KAUFLAND/i], ['Lidl', /LIDL/i],
  ['Petrol', /PETROL/i], ['INA', /INA BP|INA OSIJEK/i], ['Müller', /MULLER|MUeLLER/i], ['dm', /\bDM\b|DMP/i], ['Pevex', /PEVEX/i],
  ["McDonald's", /MCDONALD|MCDRIVE/i], ['Glovo', /GLOVO/i], ['Revolut', /Revolut/i], ['Decathlon', /DECHATLON|DECATHLON/i],
  ['Metro', /METRO/i], ['Tommy', /TOMMY/i], ['Studenac', /STUDENAC/i], ['Iskon', /Iskon/i], ['Kredit', /Naplata kredita/i],
  ['Kreditna kartica', /PBZCARD/i], ['Agronom', /AGRONOM/i], ['Aska Karanac', /ASKA/i], ['Pivnica Karanac', /PIVNICA/i],
];
export function merchantOf(desc) {
  for (const [n, rx] of BRANDS) if (rx.test(desc)) return n;
  const clean = desc.replace(/^(Plaćanje putem direktnih|Google Pay POS|Apple Pay POS|POS plaćanje|Trajni nalog|Ostalo|Plaća\/Mirovina|#WithPay (uplata|isplata))\s*/i, '')
    .replace(/\bkanala\b/gi, '').replace(/[\d*#\/.,:-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.split(' ').slice(0, 3).join(' ') || desc.slice(0, 20);
}
