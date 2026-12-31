# Mangahjälpen

Webbapp som läser japansk manga på enheten, från ett foto, en bild eller en PDF: hittar pratbubblor, läser texten, förklarar varje ord och översätter till engelska. Bilder lämnar aldrig enheten och sparas inte.

Appen är statiska filer och behöver en https-adress. Prova lokalt: `python3 -m http.server` och öppna `http://localhost:8000`. Modellerna (cirka 343 MB) sparas på enheten första gången: läsmodellen från Hugging Face, resten från den här mappen.

Regler och arbetssätt för den som ändrar koden står i `AGENTS.md`.

## Teknikval

| Val | Varför |
|---|---|
| **Webbapp på hemskärmen** | fungerar på mobilen utan App Store och går att spara för att köras utan nät |
| **Allt körs på enheten** | bilder lämnar aldrig telefonen, och appen behöver ingen tjänst, nyckel eller betalning |
| **Vanlig JavaScript, inget ramverk eller byggsteg** | appen har få skärmar, och koden körs precis som den är skriven. Blir skärmarna fler är Preact ett alternativ |
| **Tunga steg i egna arbetare (web workers), en i taget** | skärmen låser sig inte, och telefonens minne räcker bara till en modell åt gången |
| **comic-text-detector** hittar bubblorna | tränad på serier |
| **manga-ocr** läser texten | tränad på manga och klarar lodrät text och furigana |
| **Egen kod för läsordningen** | hittar serierutorna även på sneda foton, utan ännu en modell att ladda ned |
| **LFM2-350M-ENJP-MT**, krympt till 4 bitar, översätter | liten nog för mobilen och går direkt från japanska till engelska. Kvaliteten är ungefärlig |
| **Vanlig processor i stället för grafikprocessor** | långsammare men tar mindre minne. En tidigare version med grafikprocessor stängdes av på iPhone, troligen för att minnet tog slut |
| **PDF.js** öppnar PDF:er | Mozillas öppna bibliotek, fungerar utan nät. PDF är för krångligt att tolka med egen kod |
| **Kuromoji** delar upp texten i ord | färdigt bibliotek som fungerar utan nät |
| **JMdict och KANJIDIC2** förklarar ord och kanji | stora öppna ordböcker. De finns bara på engelska i den utgåva som används |
| **Egna svenska förklaringar** av partiklar och böjningar | ordböckerna förklarar dem dåligt för nybörjare |
| **Telefonens egen röst** läser upp | ingen nedladdning, och inget skickas ut |

## Filer

| Fil | Gör |
|---|---|
| **Skärmen** | |
| `index.html`, `stil.css` | sidans innehåll och utseende, ljust och mörkt läge |
| `app.js` | styr skärmen: nedladdning, sidan med bubblor, panelen och rättning av text |
| `sida.js` | gör en bild av ett foto eller av en sida i en PDF |
| `ordkort.js` | bygger det som visas om varje ord: färger, teckenrutor, betydelser, kanji |
| `rost.js` | läser upp med telefonens egen röst |
| `dom.js` | tre små hjälpfunktioner för att bygga sidan |
| **Tunga steg** | |
| `arbetare.js` | startar och stoppar arbetarna, en i taget, och minns vilket steg som pågick om appen kraschar |
| `las.js` | arbetare: hittar bubblor och läser texten |
| `ordning.js` | läsordningen: letar mellanrum mellan serierutorna, även på sneda foton |
| `ord.js` | arbetare: delar upp replikerna och söker igenom ordlistorna |
| `oversatt.js` | arbetare: översätter från japanska till engelska |
| **Japanskan** | |
| `ordanalys.js` | sätter ihop böjningar med sitt ord och förklarar varje ord |
| `ordbok.js` | läser ordlistans rader och väljer den post som passar bäst |
| `grammatik.js` | svenska förklaringar av partiklar, ändelser och småord |
| `kana.js` | sorts tecken, ljudet i latinska bokstäver och läsningen ovanför kanji |
| **Lagring och installation** | |
| `modeller.js` | modellernas adresser, storlekar och lagring |
| `sw.js` | sparar appens filer så att den startar utan nät |
| `manifest.webmanifest`, `ikon-180.png`, `ikon-mork.png` | namn och ikon på hemskärmen |
| **Mappar** | |
| `models/` | bubbelmodell, teckenlista, översättare och ordlistor |
| `vendor/` | färdiga bibliotek, oförändrade: ONNX Runtime Web, Transformers.js, PDF.js och Kuromoji |
| `verktyg/` | `bygg_ordlista.py` gör `models/ordbok/`, `ikon.svg` är källan till ikonerna |

## Modeller och licenser
- `models/bubblor.onnx`: comic-text-detector (GPL-3.0), ändrad: bara delen som ger textrutor är kvar.
- manga-ocr (Apache-2.0), hämtas från Hugging Face.
- `models/oversattare/`: LFM2-350M-ENJP-MT från Liquid AI (LFM Open License v1.0, se `LICENSE` där, med gräns för kommersiell användning). **Ändrad:** ordlistan är packad till 4 bitar, positionstabellen kortad och bara sista ordets sannolikheter räknas ut. Vikterna är delade i filer om 30 MB.
- `vendor/`: ONNX Runtime Web (MIT, Microsoft), Transformers.js (Apache-2.0, se `vendor/LICENSE-transformers.txt`).
- `models/ordbok/`: gjord av JMdict och KANJIDIC2, © Electronic Dictionary Research and Development Group (CC BY-SA 4.0), utgåva 2020 via PyPI-paketet jamdict-data 1.5. **Ändrad:** förkortad och omgjord till textrader med `verktyg/bygg_ordlista.py`.
- `vendor/pdfjs/`: PDF.js 6.5.438 (Apache-2.0, Mozilla), den varianten som även klarar äldre webbläsare, med teckentabeller för japanska. Licenserna ligger i mappen.
- `vendor/kuromoji/`: kuromoji.js 0.1.2 (Apache-2.0) med ordlistan IPADIC (se `NOTICE.md` där).
- Appens egen kod: GPL-3.0, se `LICENSE`.
