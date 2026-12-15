# PhysioPlan Pro

Magyar nyelvű, React + TypeScript + Vite + Tailwind CSS alapú gyógytornász-munkaterület. Alapértelmezetten nincs backend: minden adat a böngésző LocalStorage tárhelyén marad. Opcionálisan saját Supabase-projekttel (ingyenes PostgreSQL) felhőszinkronizáció kapcsolható be. Nincs analitika, külső kép- vagy betűkészlet-szolgáltatás. Az ikonok a `lucide-react` csomagból származnak.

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

- Áttekintő: aktív páciensek, mai dátumra kiadott tervek, mai időpontok, heti tervaktivitás, gyakori diagnózisok, globális páciens- és gyakorlatkeresés.
- Naptár: havi, heti és napi nézet; szűrés típus vagy páciens szerint; időpontok és páciens nélküli események rögzítése, átfedésjelzés és napirend közvetlen páciens- és tornatervműveletekkel. Az időpontok a böngésző helyi időzónájában jelennek meg.
- Páciens: alapadatok, anamnézis, VAS 1–10, Red Flags, aktív/passzív ROM, MRC izomerő 0–5, klinikai tesztek, explicit mozgáskorlátozások és archiválás.
- Gyakorlatbank: 102 magyar mintagyakorlat (testtájanként 17), testtáj/típus/eszköz szűrők, részletes kivitelezés, dózisjavaslat, progresszió, regresszió és ellenjavallatok. Saját gyakorlat létrehozható és szerkeszthető; a beépített minták saját változata másolatként menthető.
- Tervösszeállító: páciens, gyógytornász, dátum, sorozat/ismétlés/kitartás/pihenő/heti gyakoriság, egyéni megjegyzések és fel/le rendezés. Mentett tervek szerkeszthetők és megerősítéssel törölhetők.
- Átadási lap: instrukciók, dózis, terapeuta tanácsa és fájdalomszabály. A „Nyomtatás / PDF mentés” a böngésző nyomtatását használja. PDF-hez válaszd a „Mentés PDF-ként” célt. A nyomtatási CSS elrejti a navigációt, A4 margókat használ, és lehetőség szerint egyben tartja a gyakorlatblokkokat. Egy oldalnál hosszabb blokkot a böngésző szükségszerűen tördel.
- JSON export és ellenőrzött import: verzió, típusok, dátumok, dózishatárok, egyedi azonosítók és páciens–terv kapcsolatok ellenőrzése. Az import **lecseréli** az adatbázist, és megerősítést kér. Maximális fájlméret: 20 MB.

### A mintagyakorlatok klinikai háttere

A minták a [rotátorköpeny-tendinopátia (JOSPT, 2025)](https://doi.org/10.2519/jospt.2025.13182), a [nyaki fájdalom (JOSPT, 2017)](https://pubmed.ncbi.nlm.nih.gov/28666405/) és a [derékfájdalom (JOSPT, 2021)](https://pubmed.ncbi.nlm.nih.gov/34719942/) rehabilitációs elveire épülnek. A derékminták McGill-féle állóképességi gyakorlatváltozatokat is tartalmaznak. Az irányelvek a gyakorlatválasztás hátterét adják, nem igazolják külön-külön az összes változatot vagy a megadott adagolást. A dózis és a mozgástartomány felmérés után egyénre szabandó.

Az alsó végtagi minták hátterét a [csípőízületi artrózis](https://doi.org/10.2519/jospt.2025.0301), a [patellofemorális fájdalom](https://doi.org/10.2519/jospt.2019.0302), a [középső szakaszi Achilles-tendinopátia](https://doi.org/10.2519/jospt.2024.0302) és a [külső bokaszalagsérülés és instabilitás](https://doi.org/10.2519/jospt.2021.0302) JOSPT-irányelvei, valamint a [gluteális tendinopátia edukációs és gyakorlatterápiás vizsgálata](https://doi.org/10.1136/bmj.k1662) adják. A megadott dózisok kiinduló minták, nem irányelvi előírások. A gumiszalagos csípőtrakció személyes betanítást igényel, tapadási Achilles-panasznál pedig szakmai jóváhagyás nélkül ne engedd a sarkat a lépcsőszint alá.

A hiányzó beépített gyakorlatok a helyi adatbázis vagy JSON-mentés betöltésekor automatikusan megjelennek. Bejelentkezett fióknál a teljes felhőszinkron a Supabase-ből hiányzó mintákat is feltölti. A katalógusbővítés azonosító alapján csak a hiányzó mintákat pótolja: nem írja felül a meglévő gyakorlatokat és nem módosítja a mentett terveket.

## Javasolt munkafolyamat

A pácienskártyán a **Dosszié megnyitása** gombbal egy helyen láthatók az időpontok, a jegyzetek és a mentett tornatervek. A jegyzetben opcionálisan rögzíthető a VAS (0–10) és a mozgástartomány (ROM). A 0 mért érték; a „Nincs rögzítve” nem kerül a dosszié görbéjére. A Naptár, a Jegyzetek és Tábla és a Tervösszeállító a kiválasztott páciens korábbi kezeléseit is mutatja.

1. A Beállítások oldalon rögzítsd a gyógytornász nevét és elérhetőségét.
2. Vegyél fel pácienst és rögzítsd a felmérést, különösen a biztonsági jeleket és mozgáskorlátozásokat.
3. Válassz gyakorlatokat, ellenőrizd az összes ellenjavallatot, és állítsd be az egyéni dózist.
4. Mentsd a tervet, nézd át az átadási lapot, majd nyomtasd/PDF-be mentsd.
5. Rendszeresen tölts le JSON-mentést, védett helyre.

## Felhőszinkronizáció Supabase-szel (opcionális)

Beállítás nélkül az alkalmazás „Offline mód”-ban, kizárólag LocalStorage-ból működik; hiányzó vagy hibás konfiguráció nem okoz hibát.

1. Hozz létre ingyenes projektet a [supabase.com](https://supabase.com) oldalon (EU-régió ajánlott).
2. SQL Editor → futtasd a [`supabase_schema.sql`](./supabase_schema.sql) tartalmát (többször is futtatható). Táblák: `profiles`, `patients`, `exercises`, `plans`, `notes`, `events`; elsődleges kulcs `(user_id, id)`, összetett idegen kulcsok kaszkádolt törléssel, indexek és Row Level Security, ami csak a bejelentkezett felhasználó saját sorait engedi.
3. Másold a `.env.example` fájlt `.env` néven, és add meg a Project Settings → API értékeit:
   ```sh
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
   Az anon kulcs publikus (a buildbe kerül); a védelmet az RLS adja. A `service_role` kulcsot soha ne add meg.
4. Authentication → Providers: az Email szolgáltató legyen bekapcsolva. Állítsd a Site URL-t az alkalmazás webcímére.
5. Indítsd újra a `npm run dev`-et, majd a Beállítások → Felhőszinkronizáció részen regisztrálj vagy jelentkezz be. Meglévő projektnél a VAS/ROM mezők szinkronizálása előtt futtasd újra a [sémát](./supabase_schema.sql); a korábbi jegyzetekben ezek a mezők üresen maradnak.

Működés (local-first, [`src/lib/db.ts`](./src/lib/db.ts)):

- A felület mindig a helyi másolatból dolgozik. Minden változás egy helyi „kimenő sorba” kerül, és kb. 1 mp múlva, a háttérben feltöltődik. Offline állapotban a változások megmaradnak, és újracsatlakozáskor szinkronizálódnak.
- Bejelentkezéskor, újracsatlakozáskor és a lapra való visszatéréskor teljes letöltés és összefésülés történik. Ütközés esetén soronként a legutóbbi író nyer; a még fel nem töltött helyi módosítás elsőbbséget élvez.
- Első bejelentkezéskor a meglévő helyi adatok feltöltődnek. Más fiókhoz tartozó, még szinkronizálatlan helyi adatokat az alkalmazás nem keveri össze; ilyenkor hibát jelez.
- A fejléc jelvénye mutatja az állapotot: „Felhőben szinkronizálva”, „Szinkronizálás…” vagy „Offline mód”.
- A JSON-import a felhőben is lecseréli az adatokat. Közös gépen használd a „Kijelentkezés és helyi másolat törlése” gombot.
- A Jegyzetek és Tábla modulban a klinikai fókusz, a szöveg, a teendők és a rajztábla módosításai automatikusan mentődnek. A jegyzet lehet önálló vagy pácienshez csatolt. A pácienskártyáról és a státuszlapról közvetlenül elérhetők a páciens jegyzetei. A tábla PNG-ként exportálható; a képet a JSON- és PDF-mentésekhez hasonlóan kezeld, mert érzékeny adatot tartalmazhat.
- Meglévő Supabase-projektnél a Jegyzetek és Tábla használata előtt futtasd újra a frissített [`supabase_schema.sql`](./supabase_schema.sql) fájlt. A régi jegyzetek tartalma megmarad, és az új mezők alapértéket kapnak.
- Meglévő Supabase-projektnél futtasd újra a frissített [`supabase_schema.sql`](./supabase_schema.sql) fájlt a páciens nélküli események szinkronizálása előtt. A migráció nem módosítja a meglévő időpontokat.

GitHub Pages esetén a `VITE_*` változókat build időben kell megadni (például GitHub Actions secretként a `npm run build` lépés környezetében). Az éles build a `https://<projekt>.supabase.co` címet támogatja; az egyedi domaineket és a helyi Supabase-címet a jelenlegi CSP nem engedi. A CSP-t és a `no-referrer` szabályt az éles HTML tartalmazza; tesztelésükhöz `npm run preview` használható. A Vite fejlesztői kiszolgáló a React Refresh miatt nem alkalmazza ezt a CSP-t.

Meglévő projektnél először tesztkörnyezetben futtasd újra a [sémát](./supabase_schema.sql). A jegyzetkategória, az ellenőrzőlista JSON-tömb típusa és a tábla `pg_column_size` szerinti 512 KiB-os korlátja a meglévő sorokra is érvényes. Szabályt sértő sor esetén a migráció visszagördül; az adatokat felül kell vizsgálni, nem automatikusan törölni. A táblaméret-korlát a PostgreSQL által mért méretet ellenőrzi, nem a teljes HTTP-kérés méretét. Éles adatok előtt két tesztfiókkal ellenőrizd a sorok elkülönítését mind a hat táblán és azt, hogy kijelentkezve nem érhetők el.

## Adatvédelem és klinikai korlátok

- **Naptárexport (.ics):** egy mentett időpont vagy a kiválasztott hét / közelgő időpontok tölthetők le, az utóbbiak az aktuális típusszűrő és pácienskeresés szerint. Az export UTC időpontokat használ. Az iPhone-on nyisd meg a letöltött fájlt naptárimportáláshoz. A monogramos és semleges módban a fájl nem tartalmazza az eredeti címet vagy a megjegyzést, de az időpont és a monogram alapján továbbra is azonosítható lehet a páciens. Teljes módban a cím és megjegyzés is belekerül. Az alkalmazás nem tölti fel a fájlt az iCloudba; az importált eseményeket a kiválasztott naptár szolgáltatója szinkronizálhatja.
- **Excel-export (.xlsx):** böngészőben készül, négy munkalappal. A hónapszűrő csak az időpontokra vonatkozik, az időpontokat a böngésző helyi időzónájában mutatja. A páciensnyilvántartásban a kezelésszám a „Kezelés” kategóriájú időpontokat jelenti, teljes időszakra. A fájl érzékeny adatokat tartalmazhat és nincs titkosítva.

A LocalStorage kulcsa: `physioplan-pro-v1` (adatformátum: v2), a szinkronizációs állapoté: `physioplan-pro-sync-v1`. Az adatokat az alkalmazás **nem titkosítja**. Felhőszinkronizáció esetén a páciensadatok TLS-kapcsolaton a saját Supabase-projektedbe kerülnek, ahol RLS védi őket, de **nincs végponttól végpontig titkosítás**: a projekt adminisztrátora hozzáfér. Adatkezelőként neked kell gondoskodnod az adatfeldolgozási szerződésről (DPA), a régióról és az erős jelszóról. Sem a helyi, sem a felhős tárolás önmagában nem jelent GDPR-megfelelést: megfelelő jogalap, hozzáférésvédelem, adatmegőrzési szabályok és biztonságos eszköz szükséges. A JSON- és PDF-export érzékeny egészségügyi adatot tartalmazhat. Használj saját operációsrendszer-fiókot, képernyőzárat és lemeztitkosítást.

A böngészőadatok törlése adatvesztést okoz. A különböző böngészők, profilok, inkognitó ablakok és webcímek külön tárolót használnak. Egy aktív böngészőlapon dolgozz; több lap egyidejű szerkesztése nem támogatott. LocalStorage-hiba esetén a mentés nem jelenik meg sikeresként. Sérült adatbázist az alkalmazás nem ír felül automatikusan; érvényes JSON-mentéssel állítható vissza.

A „Kijelentkezés és helyi másolat törlése” eltávolítja az alkalmazás helyi adatbázisát, de nem törli a felhőpéldányt, a letöltött JSON/PDF/PNG fájlokat vagy a nyomtatási másolatokat. A GDPR szerinti törléshez és megőrzéshez ezeket, a többi eszköz helyi példányát és a szolgáltatói mentéseket is kezeld. Éles használat előtt dokumentáld az egészségügyi adatok kezelésének jogalapját, az érintetti kérelmek eljárását, a hozzáféréseket, a megőrzési időket és az incidenskezelést.

Szinkronizáláskor az alkalmazás nem vezet módosítási előzményeket: a soronkénti utolsó írás felülírhat másik eszközön végzett szerkesztést. Egy másik eszközön még függő módosítás visszahozhat korábban törölt adatot, ezért törléskor rendezd a függő módosításokat és ellenőrizd az összes példányt.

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
  context/     AppContext – DataStore React-integráció, szinkronállapot
  data/        initialExercises – 102 szakmai minta
  lib/         supabase.ts (opcionális kliens), db.ts (egységes adatréteg + szinkron),
               data.ts (Zod validáció, migráció, mentés), klinikai segédfüggvények és tesztek
  types/       types.ts – Patient, Exercise, Plan, Assessment, RedFlags, PatientNote, TherapyEvent
  App.tsx      navigáció és munkafolyamatok
  main.tsx     alkalmazásindítás
  styles.css   Tailwind és reszponzív / nyomtatási megjelenés
supabase_schema.sql  PostgreSQL séma, indexek, RLS-szabályok
```

A natív `dialog` modális ablak billentyűzetes fókuszkezelést és Escape-bezárást biztosít. A beviteli mezők címkézettek, a státusz- és hibaüzenetek élő régióként jelennek meg.
