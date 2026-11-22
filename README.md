# PhysioPlan Pro

Magyar nyelvű, React + TypeScript + Vite + Tailwind CSS alapú gyógytornász-munkaterület. Nincs backend, analitika, külső kép- vagy betűkészlet-szolgáltatás. Az ikonok a `lucide-react` csomagból származnak.

## Indítás

Node.js 22.18+ (ajánlott: Node.js 24) és npm szükséges.

```sh
npm install
npm run dev
```

A terminál kiírja a helyi webcímet. Ellenőrzés:

```sh
npm test
npm run build
npm run preview
```

## Funkciók

- Áttekintő: aktív páciensek, mai dátumra kiadott tervek, heti tervaktivitás, gyakori diagnózisok, globális páciens- és gyakorlatkeresés.
- Páciens: alapadatok, anamnézis, VAS 1–10, Red Flags, aktív/passzív ROM, MRC izomerő 0–5, klinikai tesztek, explicit mozgáskorlátozások és archiválás.
- Gyakorlatbank: 36 magyar mintagyakorlat, testtáj/típus/eszköz szűrők, részletes kivitelezés, dózisjavaslat, progresszió, regresszió és ellenjavallatok. Saját gyakorlat létrehozható és szerkeszthető; a beépített minták saját változata másolatként menthető.
- Tervösszeállító: páciens, gyógytornász, dátum, sorozat/ismétlés/kitartás/pihenő/heti gyakoriság, egyéni megjegyzések és fel/le rendezés. Mentett tervek szerkeszthetők és megerősítéssel törölhetők.
- Átadási lap: instrukciók, dózis, terapeuta tanácsa és fájdalomszabály. A „Nyomtatás / PDF mentés” a böngésző nyomtatását használja. PDF-hez válaszd a „Mentés PDF-ként” célt. A nyomtatási CSS elrejti a navigációt, A4 margókat használ, és lehetőség szerint egyben tartja a gyakorlatblokkokat. Egy oldalnál hosszabb blokkot a böngésző szükségszerűen tördel.
- JSON export és ellenőrzött import: verzió, típusok, dátumok, dózishatárok, egyedi azonosítók és páciens–terv kapcsolatok ellenőrzése. Az import **lecseréli** az adatbázist, és megerősítést kér. Maximális fájlméret: 20 MB.

## Javasolt munkafolyamat

1. A Beállítások oldalon rögzítsd a gyógytornász nevét és elérhetőségét.
2. Vegyél fel pácienst és rögzítsd a felmérést, különösen a biztonsági jeleket és mozgáskorlátozásokat.
3. Válassz gyakorlatokat, ellenőrizd az összes ellenjavallatot, és állítsd be az egyéni dózist.
4. Mentsd a tervet, nézd át az átadási lapot, majd nyomtasd/PDF-be mentsd.
5. Rendszeresen tölts le JSON-mentést, védett helyre.

## Adatvédelem és klinikai korlátok

A LocalStorage kulcsa: `physioplan-pro-v1`. Az adatokat az alkalmazás **nem titkosítja**. A helyi adattárolás önmagában nem jelent GDPR-megfelelést: megfelelő jogalap, hozzáférésvédelem, adatmegőrzési szabályok és biztonságos eszköz szükséges. A JSON- és PDF-export érzékeny egészségügyi adatot tartalmazhat. Használj saját operációsrendszer-fiókot, képernyőzárat és lemeztitkosítást.

A böngészőadatok törlése adatvesztést okoz. A különböző böngészők, profilok, inkognitó ablakok és webcímek külön tárolót használnak. Egy aktív böngészőlapon dolgozz; több lap egyidejű szerkesztése nem támogatott. LocalStorage-hiba esetén a mentés nem jelenik meg sikeresként. Sérült adatbázist az alkalmazás nem ír felül automatikusan; érvényes JSON-mentéssel állítható vissza.

Az automatikus ellenjavallat-ellenőrzés az explicit mozgáscímkéket hasonlítja össze, **nem elemez szabad szöveget**, nem diagnosztizál és nem teljes körű. Red Flags esetén orvosi tisztázás szükséges; cauda equina tünetek és romló neurológiai tünetek sürgős ellátást igényelhetnek. A rendszer figyelmeztet, de a klinikai döntés a szakemberé. Az átadási lapon a fennálló konfliktus is megjelenik.

A minták általános szakmai kiindulópontok, nem univerzális kezelési előírások. Műtéti protokollok, terhelési korlátozások és egyéni állapot elsőbbséget élveznek. A helyi SVG-ábrák dekoratívak, nem pontos kivitelezési illusztrációk. A mentett terv gyakorlat-pillanatképet tartalmaz, ezért a gyakorlatbank későbbi szerkesztése nem írja át a már kiadott instrukciókat; a páciens neve és biztonsági státusza viszont az aktuális nyilvántartásból jelenik meg.

## GitHub Pages

1. Futtasd: `npm run build`.
2. Tedd közzé a generált `dist` mappa **tartalmát** GitHub Pages-en (például GitHub Actions Pages artifactként).
3. A `base: './'` beállítás támogatja a repository alatti útvonalat is. Az alkalmazás nem használ szerveroldali útvonalakat.

A Vite fejlesztői/preview szervere csak helyi használatra szolgál. Az éles alkalmazás statikus fájlokból fut. Ha a hosztolás webcíme megváltozik, az adatokat a korábbi webcímről készített JSON-mentéssel vidd át.

## Felépítés

```text
src/
  components/  Dashboard, Patients, Exercises, PlanBuilder, Handout, Settings, UI
  context/     AppContext – ellenőrzött, szinkron helyi mentés
  data/        initialExercises – 36 szakmai minta
  lib/         adattárolás, Zod importvalidáció, klinikai segédfüggvények és tesztek
  types/       types.ts – Patient, Exercise, Plan, Assessment, RedFlags
  App.tsx      navigáció és munkafolyamatok
  main.tsx     alkalmazásindítás
  styles.css   Tailwind és reszponzív / nyomtatási megjelenés
```

A natív `dialog` modális ablak billentyűzetes fókuszkezelést és Escape-bezárást biztosít. A beviteli mezők címkézettek, a státusz- és hibaüzenetek élő régióként jelennek meg.
