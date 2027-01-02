# Mangahjälpen

Webbapp som läser japansk manga på enheten, från en PDF, ett foto eller en fysisk bok som man fotar medan man läser: hittar pratbubblor, läser texten, förklarar varje ord och översätter till engelska. Inget lämnar enheten. Enstaka foton sparas inte, men PDF:er och fotade böcker kan ligga i appens egen bokhylla tills man tar bort dem. Det finns tre utseenden att välja mellan: Bläck, Bokhylla och Veckotidning.

Appen behöver en https-adress. Prova lokalt: `npm ci` en gång, sedan `npm start`, och öppna `http://localhost:8000`. Det kräver Node 22 eller senare och Python 3. När `main` ändras bygger och publicerar GitHub appen av sig själv. Modellerna (cirka 343 MB) sparas på enheten första gången: läsmodellen från Hugging Face, resten från den här mappen.

Regler och arbetssätt för den som ändrar koden står i `AGENTS.md`.

## Inställningar på GitHub

Görs en gång, under **Settings** i repot. Det går i webbläsaren men troligen inte i GitHubs app.

| Var | Inställning | Varför |
|---|---|---|
| **Pages** → Build and deployment → Source | **GitHub Actions** | appen måste byggas innan den kan visas. Väljs en gren här i stället slutar webbadressen att fungera |
| **Environments** → github-pages → Deployment branches and tags | `main`, och varje gren som ska provas på telefonen | GitHub stoppar publicering från andra grenar |

Publiceringen styrs av filen `publicera.yml`, som ligger i mappen `.github/workflows/`. GitHub letar alltid efter sådana filer just där. Grenen måste också stå i listan nära toppen av filen, till exempel `branches: [main, min-gren]`.

Det finns bara en webbadress, och den visar den av grenarna som pushades senast. Inga nycklar eller hemligheter behövs.

## Teknikval

| Val | Varför |
|---|---|
| **Webbapp på hemskärmen** | fungerar på mobilen utan App Store och går att spara för att köras utan nät |
| **Allt körs på enheten** | bilder lämnar aldrig telefonen, och appen behöver ingen tjänst, nyckel eller betalning |
| **TypeScript** | typerna visar vilka data som skickas mellan filerna, och fel hittas innan appen publiceras |
| **Inget ramverk** | appen har få skärmar. Blir de fler är Preact ett alternativ |
| **Bara TypeScripts egen kompilator som byggsteg** | varje fil i `src/` blir en fil i `dist/`, så det går lätt att se vad som körs. Ett större byggverktyg, som Vite, skulle tillföra mer att förstå men inget som appen behöver |
| **GitHub Actions** publicerar | webbläsare kan inte köra TypeScript, så appen måste byggas först. Ett fel i bygget stoppar publiceringen |
| **Tunga steg i egna arbetare (web workers), en i taget** | skärmen låser sig inte, och telefonens minne räcker bara till en modell åt gången |
| **comic-text-detector** hittar bubblorna | tränad på serier |
| **Nästa sida läses och översätts i förväg** | väntan försvinner när man läser sida för sida. Läsmodellen och översättarna turas om, för alla ryms inte i minnet. Går att stänga av, för det drar batteri |
| **Bubblorna visas allt eftersom de läses** | den första syns efter en bråkdel av tiden. Orden och översättningen väntar tills hela sidan är läst, för allt ryms inte i minnet samtidigt |
| **Två läsmodeller: tiny-manga-ocr** läser först, och **manga-ocr** läser om det som är osäkert | båda är tränade på manga och klarar lodrät text och furigana. Den lilla är ungefär tre gånger snabbare men sämre på svåra repliker, och den säger själv till när den är osäker |
| **Egen kod som hittar boksidan i kamerabilden** | boken är en fyrkant som skiljer sig från underlaget, så det räcker med enkel geometri. Biblioteket OpenCV är flera MB stort |
| **Egen kod för läsordningen** | hittar serierutorna även på sneda foton, utan ännu en modell att ladda ned |
| **Två översättare: Mozillas** översätter alla repliker först, och **LFM2-350M-ENJP-MT** förbättrar dem sedan en i taget | Mozillas, samma som i Firefox, är klar på någon sekund men stel i talspråk. LFM2, krympt till 4 bitar, låter bättre men tar flera sekunder per replik. Kvaliteten är ungefärlig |
| **Bergamot** kör Mozillas översättare | den är gjord för just de modellerna och fungerar i alla webbläsare |
| **Vanlig processor i stället för grafikprocessor** | långsammare men tar mindre minne. En tidigare version med grafikprocessor stängdes av på iPhone, troligen för att minnet tog slut |
| **Hastigheten väljs av användaren** | en webbapp får inte veta vilken telefon den körs på. Lugn (en kärna) gäller från början, och appen byter aldrig läge själv |
| **Flera av processorns kärnor** i läget Snabb | två kärnor halverade lästiden på iPhone, med samma modeller. Fyra gav ingen vinst. Webbläsaren kräver särskilda svarshuvuden, som GitHub Pages inte kan skicka, så `sw.ts` lägger till dem. Det börjar gälla andra gången appen öppnas |
| **PDF.js** öppnar PDF:er | Mozillas öppna bibliotek, fungerar utan nät. PDF är för krångligt att tolka med egen kod |
| **Nästa och förra sidan ritas i förväg** | det går att bläddra utan väntan. De släpps innan texten läses, för då behövs minnet |
| **IndexedDB** för bokhyllan | webbläsarens egen databas, klarar stora filer utan att läsa in dem i minnet. En webbapp på iPhone kan inte öppna originalet igen själv, så PDF:en sparas som kopia. Läst text och översättningar sparas med boken, så att sidan inte behöver läsas igen |
| **Ikonerna ritas som SVG i `public/index.html`** | de få ikoner som behövs, utan bibliotek. De tar färg efter utseendet |
| **Tre utseenden som egna CSS-filer** | samma sida och kod för alla. Varje skin sätter bara färger, typsnitt och form |
| **Panelen i läsvyn är egen kod**, med webbläsarens vanliga rutor för menyn och sidvalet | den har bara två lägen, låg och hög, så ett bibliotek skulle bli mer att förstå än de få raderna i `panel.ts` |
| **Typsnitt med bara latinska bokstäver** | cirka 80 kB i stället för flera MB. Japanska tecken tas från telefonens egna typsnitt |
| **Kuromoji** delar upp texten i ord | färdigt bibliotek som fungerar utan nät |
| **KanjiVG** visar hur tecken ritas | en stor öppen samling med streckordning för kana och kanji. Linjerna ritas direkt av webbläsaren |
| **JMdict och KANJIDIC2** förklarar ord och kanji | stora öppna ordböcker. De finns bara på engelska i den utgåva som används |
| **Egna svenska förklaringar** av partiklar och böjningar | ordböckerna förklarar dem dåligt för nybörjare |
| **Telefonens egen röst** läser upp | ingen nedladdning, och inget skickas ut |

## Filer

`src/` är koden och `public/` är filer som följer med oförändrade. Bygget lägger ihop båda i `dist/`, som är den färdiga appen.

| Fil | Gör |
|---|---|
| **`src/`** | |
| `app.ts` | styr skärmen: nedladdning, bokhyllan, sidan med bubblor, panelen och rättning av text |
| `sw.ts` | sparar appens filer så att den startar utan nät, och lägger till svarshuvudena som flera kärnor kräver |
| **`src/components/`** | **det som syns på skärmen** |
| `blad.ts` | visar sidan och låter sidorna bredvid glida in |
| `fart.ts` | val av hastighet och läsning i förväg under Inställningar |
| `fraga.ts` | en fråga med knappar, till exempel innan en bok tas bort |
| `hylla.ts` | visar bokhyllan på startsidan |
| `uppslag.ts` | räknar ut vilka två sidor som visas bredvid varandra på en stor skärm |
| `undertext.ts` | läget Undertext: bara den engelska texten, och ett tryck för nästa replik |
| `kamera.ts` | kameran för fysiska böcker, med en ram runt sidan som hittats |
| `installningar.ts` | rutan med inställningarna, och valet av var engelskan visas |
| `ordkort.ts` | bygger det som visas om varje ord: färger, teckenrutor, betydelser, kanji |
| `rost.ts` | läser upp med telefonens egen röst |
| `skin.ts` | byter utseende och minns valet |
| `stortecken.ts` | visar ett tecken stort och ritar det streck för streck |
| `panel.ts` | panelen med repliken: låg eller hög, och att dra i den |
| `svep.ts` | känner av när ett finger drar i sidled |
| **`src/services/`** | **hämtar, sparar och startar arbete** |
| `arbetare.ts` | startar och stoppar arbetarna, en i taget, och minns vilket steg som pågick om appen kraschar |
| `bocker.ts` | sparar, hämtar och tar bort böcker och deras lästa text |
| `forbered.ts` | ritar nästa och förra sidan i bakgrunden |
| `databas.ts` | databasen på enheten, för bokhyllan och fotade böcker |
| `fysiskbok.ts` | sidorna i fotade böcker: sparar dem, beskär, rätar upp och delar uppslag |
| `forvag.ts` | läser och översätter nästa sida i förväg och sparar den med boken |
| `oversattning.ts` | översätter repliker, först snabbt och sedan noggrant, och kontrollerar att det lyckades |
| `karnor.ts` | de två hastigheterna, och hur många av processorns kärnor modellerna får använda |
| `modeller.ts` | modellernas adresser, storlekar och lagring |
| `sida.ts` | gör en bild av ett foto eller av en sida i en PDF |
| **`src/workers/`** | **tunga steg, som körs vid sidan av skärmen** |
| `las.ts` | hittar bubblor och läser texten |
| `ord.ts` | delar upp replikerna och söker igenom ordlistorna |
| `oversatt.ts` | översätter noggrant till engelska, en replik i taget |
| `snabb.ts` | översätter alla repliker snabbt till engelska |
| **`src/language/`** | **japanskan** |
| `arord.ts` | skiljer ord från skiljetecken |
| `grammatik.ts` | svenska förklaringar av partiklar, ändelser och småord |
| `kana.ts` | sorts tecken, ljudet i latinska bokstäver och läsningen ovanför kanji |
| `kanjilasning.ts` | delar upp ett ords läsning på dess kanji |
| `liknande.ts` | gissar vad ett felläst katakanaord ska vara |
| `ordanalys.ts` | sätter ihop böjningar med sitt ord och förklarar varje ord |
| `ordbok.ts` | läser ordlistans rader och väljer den post som passar bäst |
| `oversattkoll.ts` | känner igen en översättning som inte lyckades |
| `pauser.ts` | sätter ut pauser i repliken innan den översätts |
| **`src/layout/`** | **hur sidan är uppbyggd** |
| `ordning.ts` | läsordningen: letar mellanrum mellan serierutorna, även på sneda foton |
| `boksida.ts` | hittar boksidans fyra hörn i ett foto och rätar upp den |
| `delar.ts` | delar lång text mellan två spalter eller i rader, så att tecknen blir stora nog att läsa |
| `spalter.ts` | hittar spalterna i bilden och märker orden som börjar en ny rad |
| **`src/utils/`** | **små hjälpfunktioner** |
| `adress.ts` | hela adressen till en fil i appen |
| `dom.ts` | bygger delar av sidan |
| `fel.ts` | texten i ett fel |
| `rader.ts` | läser de packade ordlistorna rad för rad |
| **`src/types/`** | **typer, blir ingen kod i appen** |
| `types.ts` | datat som skickas mellan filerna: bubblor, ord, böcker |
| `vendor/` | typer för de färdiga biblioteken, bara det appen använder |
| **`public/`** | |
| `index.html`, `stil.css` | sidans innehåll och det som är lika i alla utseenden |
| `skin-black.css`, `skin-bokhylla.css`, `skin-veckotidning.css` | färger, typsnitt och form för varje utseende. `black` är Bläck |
| `manifest.webmanifest`, `ikon-180.png`, `ikon-mork.png` | namn och ikon på hemskärmen |
| `models/` | bubbelmodell, teckenlista, översättare och ordlistor |
| `vendor/` | färdiga bibliotek, oförändrade: ONNX Runtime Web, Transformers.js, PDF.js och Kuromoji |
| `typsnitt/` | Dela Gothic One, Reggae One, Shippori Mincho B1 och Zen Kaku Gothic New |
| **Övrigt** | |
| `package.json`, `tsconfig.json`, `tsconfig.sw.json` | kommandon och inställningar för TypeScript. `sw.ts` har egna, för den körs utanför sidan |
| `.github/workflows/publicera.yml` | bygger och publicerar appen |
| `verktyg/` | `bygg_ordlista.py` gör `models/ordbok/`, `bygg_streck.py` gör `models/streck.tsv.gz`, `ikon.svg` är källan till ikonerna |

## Modeller och licenser

`models/`, `vendor/` och `typsnitt/` ligger i `public/`.

- `models/bubblor.onnx`: comic-text-detector (GPL-3.0), ändrad: bara delen som ger textrutor är kvar.
- manga-ocr (Apache-2.0), hämtas från Hugging Face.
- `models/snabblasare/`: tiny-manga-ocr-small från tinylens (Apache-2.0), oförändrad, version 623e12e från Hugging Face. Tränad med datasamlingen Manga109-s.
- `models/oversattare/`: LFM2-350M-ENJP-MT från Liquid AI (LFM Open License v1.0, se `LICENSE` där, med gräns för kommersiell användning). **Ändrad:** ordlistan är packad till 4 bitar, positionstabellen kortad och bara sista ordets sannolikheter räknas ut. Vikterna är delade i filer om 30 MB.
- `models/snabboversattare/`: Mozillas modell för japanska till engelska (`base-memory`, MPL 2.0), från https://github.com/mozilla/firefox-translations-models. Oförändrad, bara omdöpt och packad.
- `vendor/bergamot/`: Bergamot (MPL 2.0), från npm-paketet @anylang/bergamot-wasm 1.1.0.
- `vendor/`: ONNX Runtime Web (MIT, Microsoft), Transformers.js (Apache-2.0, se `vendor/LICENSE-transformers.txt`).
- `models/ordbok/`: gjord av JMdict och KANJIDIC2, © Electronic Dictionary Research and Development Group (CC BY-SA 4.0), utgåva 2020 via PyPI-paketet jamdict-data 1.5. **Ändrad:** förkortad och omgjord till textrader med `verktyg/bygg_ordlista.py`.
- `models/streck.tsv.gz`: gjord av KanjiVG r20240807, © Ulrich Apel (CC BY-SA 3.0), https://kanjivg.tagaini.net. **Ändrad:** bara japanska tecken, avrundad och omgjord till textrader med `verktyg/bygg_streck.py`. Filen har samma licens.
- `vendor/pdfjs/`: PDF.js 6.5.438 (Apache-2.0, Mozilla), den varianten som även klarar äldre webbläsare, med teckentabeller för japanska. Licenserna ligger i mappen.
- `vendor/kuromoji/`: kuromoji.js 0.1.2 (Apache-2.0) med ordlistan IPADIC (se `NOTICE.md` där).
- `typsnitt/`: SIL Open Font License 1.1, se `OFL.txt` där. Hämtade oförändrade från Fontsource, bara de latinska delarna. Tecknen ド, ン, 週 och 刊 i `public/index.html` är ritade av Reggae One.
- Appens egen kod: GPL-3.0, se `LICENSE`.
