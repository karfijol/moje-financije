# Moje financije

Osobna web aplikacija za praćenje prihoda (plaća, Pixy photo booth, Pivara Karanac…) i rashoda, s uvozom bankovnih izvoda, planiranjem većih troškova i praćenjem ulaganja.

Radi kao statična stranica na **GitHub Pages**. Kod je u javnom repozitoriju, a **podaci u zasebnom privatnom repozitoriju** (isti model kao aplikacija za pivovaru).

## Mogućnosti

- **Danas (mobitel):** potrošeno danas/tjedan/mjesec, „sigurno za potrošiti” po danu, niz dana unosa, predlošci, što uskoro dospijeva, tjedni sažetak, podsjetnik u kalendaru.
- **Brzi unos:** iznos, kartica/gotovina, kategorija u 3 dodira; unos karticom se sam poveže s izvodom kartice.
- **Provjera izvoda:** plaćanja u trgovinama bez računa – potvrda kategorije, ručna podjela ili dodavanje računa (foto, screenshot, PDF).
- **Ciljevi, kalendar računa i rata, oznake (#putovanje), Pixy/Pivara zasebno, neto vrijednost i dugovi, usporedba s prošlom godinom, kalendar potrošnje, tok novca, svijetla i tamna tema.**

- **Pregled mjeseca:** prihodi, rashodi, višak ili manjak, stopa štednje, automatski uvidi, trend za 12 mjeseci, raspodjela troškova, izvori prihoda, najveći primatelji novca.
- **Uvoz izvoda:** PBZ tekući račun (PDF), PBZ kreditna kartica (PDF), Revolut (CSV) i opći CSV (datum, opis, iznos). Duplikati se preskaču, a otplata kartice i nadoplate Revoluta ne broje se dvaput.
- **Transakcije:** pretraga i filtri, promjena kategorije uz pamćenje pravila za slične transakcije, ručni unos i uređivanje.
- **Planiranje:** veći troškovi (registracija i osiguranje oba auta, putovanja…) s izračunom mjesečne uštede, fondovi i mjesečni budžeti po kategoriji.
- **Investicije:** portfelj (zlato, trezorski zapisi, obveznice, ETF, 3. stup…), raspodjela, kalkulator dugoročnog ulaganja i mjesečni izvještaji o mogućnostima ulaganja.
- **Skeniranje računa (besplatno):** uslikajte račun mobitelom, aplikacija na samom uređaju pročita svaku stavku (OCR, hrvatski jezik, ništa se ne šalje na internet), razvrsta je (meso, mliječni proizvodi, kozmetika, alkohol…) i poveže račun s plaćanjem s kartice. Pregled „Što najviše kupujete” i pretraga artikala.
- **Instalacija:** na računalu (Chrome/Edge) i mobitelu (Android/iPhone) instalira se kao prava aplikacija i radi i bez interneta. Detaljne upute su u dokumentu „Moje financije – upute za postavljanje i instalaciju”.

## Dokumentacija

- Korisnički priručnik: https://claude.ai/artifact/3CSoWv4rhY59AFHUbzxbUk (ažurira se uz svaku novu verziju)
- Upute za postavljanje i instalaciju: https://claude.ai/artifact/Htj121vt3EWzDLLgPhMEjA

## Postavljanje (jednokratno)

1. **Javni repozitorij za aplikaciju**, npr. `moje-financije`: učitajte sve datoteke iz ove mape (i `.nojekyll`).
   Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`. Za minutu-dvije aplikacija je na `https://<korisnik>.github.io/moje-financije/`.
2. **Privatni repozitorij za podatke**, npr. `financije-podaci` (Private, može biti prazan, samo s README).
3. **Token:** GitHub → Settings → Developer settings → Personal access tokens → *Fine-grained tokens* → Generate.
   Repository access: *Only select repositories* → `financije-podaci`. Permissions → Repository → **Contents: Read and write**. Rok trajanja po želji.
4. U aplikaciji: **Postavke → Sinkronizacija** → upišite korisnika, `financije-podaci` i token → *Spremi i poveži*.
   Isto napravite na mobitelu. Podaci se automatski sinkroniziraju nakon svake promjene.

Token se sprema samo u pregledniku na tom uređaju. Nikad ga ne stavljajte u javni repozitorij.

## Čitanje računa

Zadano se računi čitaju **besplatno na uređaju** (Tesseract OCR s hrvatskim rječnikom u mapi `vendor/tesseract`). Prvo čitanje traje dulje jer se učitava rječnik (~2 MB), poslije ide brže. Vrste artikala koje ispravite aplikacija pamti i ubuduće sama primjenjuje.

Savjeti za dobru sliku: račun ravno na stolu, cijeli u kadru, dobro svjetlo bez sjene i bljeska.

### Opcija: Claude API ključ (plaćeno, točnije)

1. Na https://console.anthropic.com otvorite račun, dodajte sredstva (Billing) i napravite ključ (API Keys).
2. U aplikaciji: **Postavke → Claude – čitanje računa** → upišite ključ → *Spremi i provjeri*. Upišite ga i na mobitelu.
3. Zadani model je Claude Haiku 5.5 (najjeftiniji). Za loše ili izgužvane račune odaberite Claude Sonnet 5.5.

Ključ se sprema samo u pregledniku tog uređaja i šalje se izravno Anthropicu. Preporuka: u konzoli postavite mjesečni limit potrošnje.

## Mjesečni izvještaji o ulaganjima

Izvještaji su Markdown datoteke u mapi `reports/` **privatnog** repozitorija, npr. `reports/2027-01-ulaganja.md`. Aplikacija ih prikazuje u odjeljku Investicije. Priprema ih Claude kao mjesečni zakazani zadatak.

## Struktura

```
index.html            sučelje
styles.css            izgled
sw.js                 rad bez interneta i instalacija
js/app.js             logika aplikacije
js/features.js        Danas, brzi unos, ciljevi, provjera, analize, tema
js/parse.js           čitanje PBZ/Revolut/CSV izvoda
js/categories.js      kategorije i pravila razvrstavanja
js/store.js           lokalna pohrana + GitHub sinkronizacija
js/ocr.js             besplatno čitanje računa na uređaju (OCR + prepoznavanje stavki)
js/receipts.js        opcionalno čitanje računa preko Claude API-ja
js/pdflines.js        izvlačenje teksta iz PDF-a
vendor/               Chart.js 4, pdf.js 4 i Tesseract.js 5 s hrvatskim jezikom (lokalno, bez CDN-a)
```

## Objava nove verzije
1. U `js/version.js` povećati `APP_VERSION` (npr. 1.8.0 → 1.9.0) i `APP_DATE`.
2. Isti broj, datum i kratak opis upisati u `version.json`.
3. Učitati cijelu mapu na GitHub. Aplikacija će pri sljedećem pokretanju ponuditi novu verziju.

## Sigurnosna kopija
U Postavkama → Sigurnosna kopija odaberite mapu (npr. `D:\Budget`). Aplikacija (Chrome/Edge na računalu) u podmapu `Sigurnosne kopije` sprema:
- svaki dan `financije-GGGG-MM-DD.json` – sve podatke i postavke (bez GitHub tokena i Claude ključa), zadnjih 60 dana;
- pri svakoj novoj verziji mapu `aplikacija-vX.Y.Z` – cijelu aplikaciju, zadnjih 10 verzija.

Pri pakiranju nove verzije pokrenuti generiranje `js/files.js` (popis datoteka aplikacije).

## Stilovi i ikone
Postavke → Izgled i navike → Stil izgleda: Ponoć, Minimal, Ocean, Pijesak, Grafit (svaki ima svijetlu i tamnu temu).
Ikone: [Lucide](https://lucide.dev) (ISC), generira ih `make_icons.py` u `js/icons.js`. Fontovi: Inter, Manrope, Space Grotesk (SIL OFL), u `vendor/fonts`.

## Brojila
Odjeljak Brojila: očitanja glavnih (kuća) i mojih (stan) brojila za struju, vodu i plin. Moja potrošnja × cijena energije/vode + zajedničke naknade kuće × moj udio (zadano 50 %). Cijene (HEP Elektra, HEP-Plin Osijek, Vodovod-Osijek) se uređuju u aplikaciji i imaju datum od kojeg vrijede. Povijest iz Excela uvozi se datotekom `brojila-povijest.json`.
