# Mangahjälpen: AGENTS.md

Webbapp för mobilen som hjälper en nybörjare att läsa japansk manga: fota en sida, läs en fysisk bok med kameran eller öppna en PDF, tryck på en pratbubbla, få uttal, varje ord förklarat och en ungefärlig engelsk översättning. Användaren kan lite japanska och har en iPhone.

## Håll filen i synk (gäller alltid)

Ändras koden så att något här inte längre stämmer ska den här filen ändras **i samma commit**: filer, flöde, modeller, regler eller kända problem. Detsamma gäller `README.md`. Kontrollera båda före varje commit. Filen ska beskriva det som finns, inte planer.

## Krav från användaren

- **Allt ska fungera utan nät** efter första nedladdningen, och utan Claude eller någon annan tjänst.
- **Bilder och text lämnar aldrig enheten.** Enstaka foton finns bara i minnet och sparas aldrig. Fotade böcker sparas på enheten tills användaren tar bort dem. PDF:er sparas i bokhyllan bara om användaren väljer det, och går alltid att ta bort, en i taget eller alla. Läst text, rättningar och översättningar sparas med boken och tas bort med den. Ingen analys, inga API-nycklar.
- **Språk:** gränssnitt, partiklar, böjningar och småord förklaras på svenska. Översättning, ord och kanji är på engelska.
- Läsordning: rad för rad, höger till vänster. I böcker ligger nästa sida till vänster, så man sveper åt höger för att gå framåt.
- **Knappar:** bara ikon där symbolen är självklar (pilar, kryss, högtalare), annars ikon och text. En knapp med bara ikon ska ha `aria-label`. Viktiga val i frågor har alltid text.
- **Läsvyn ska vara lugn.** Mangasidan är viktigast. Panelen visar först bara repliken och översättningen, och användaren drar själv upp orden. Det som sällan behövs ligger i menyn (•••).
- **Tre utseenden** att välja mellan: Bläck (förvalt), Bokhylla och Veckotidning. Alla ska ha samma funktioner.
- Användaren ska kunna rätta texten om den lästs fel.
- **Checka in och pusha bara när användaren ber om det.** Allt på `main` publiceras på webben inom några minuter.
- **Större ändringar görs på en egen gren**, till exempel nya funktioner eller ett nytt utseende. Små rättningar görs direkt på `main`. Grenen läggs ihop med `main` först när användaren har provat och säger till. Den senast pushade grenen syns på webben.
- **Håll listan `branches: [main, flera-karnor, ny-lasvy, snabb-lasning, snabb-oversattning, fysisk-bok, undertext]` i `.github/workflows/publicera.yml` aktuell.** Lägg till en ny gren när den skapas, och ta bort den ur listan när grenen tas bort. `main` ska alltid stå kvar. Påminn användaren om att göra samma ändring under Settings → Environments → github-pages på GitHub, för det går inte att göra härifrån.
- **Incheckningar görs i ägarens namn:** `xerkses <5887502+xerkses@users.noreply.github.com>`, både som författare och incheckare. Skriv inga rader om AI-verktyg i meddelandet, som `Co-Authored-By` eller länkar till sessioner. Använd aldrig ägarens riktiga e-postadress, för repot är öppet för alla.
- Repot är öppet. Lägg aldrig in användarens foton eller mangasidor, inte heller som testdata.
- Commit-meddelanden på svenska.

## Enkel kod

- **Koden ska alltid vara lättläst och enkelt uppbyggd (keep it simple, stupid).** Raka funktioner och tydliga namn före abstraktioner och smarta knep.
- **Inga onödiga ramverk eller bibliotek.** Men bygg inte heller något svårbegripligt själv bara för att slippa ett. Blir den egna lösningen svårare att förstå än ramverket, föreslå ramverket för användaren.
- Funktioner gör en sak. Håll rader under 160 tecken och dela en fil som börjar göra flera saker.
- Kommentera varför, på svenska.

## Håll användaren uppdaterad

- Berätta i svaret vilka tekniska lösningar som valts och varför, **kortfattat**: en eller två meningar per val, på vanlig svenska.
- För in valet under **Teknikval** i `README.md` i samma commit.

## Köra och publicera

- Koden är TypeScript. Enda beroendet är kompilatorn: `npm ci` installerar den.
- `npm run check` kontrollerar typerna. `npm run build` gör appen i `dist/`. `npm start` bygger och visar den på http://localhost:8000.
- **Bygget är bara översättning, fil för fil.** `src/workers/las.ts` blir `dist/workers/las.js`, och `public/` kopieras oförändrad till `dist/`. Ändra aldrig i `dist/`; den checkas inte in.
- `.github/workflows/publicera.yml` bygger och publicerar på https://xerkses.github.io/manga-helper-app/. Inställningarna som behövs på GitHub står i `README.md`. Ett typfel stoppar publiceringen.
- Repot har inga tester. Bygg och kontrollera i Chromium i mobilstorlek, även med nätet avstängt efter nedladdningen. Det säger inget säkert om minne, röst eller hemskärm på iPhone.

## Flödet

Filerna nedan ligger i `src/`. I vilken mapp står i `README.md`.

1. `modeller.ts` laddar ned modellerna till cachen `mangahjalpen-modeller-1`, i bitar om 32 MB.
2. En ny PDF kan sparas i bokhyllan (`bocker.ts`) eller läsas utan att sparas. Sparade böcker öppnas på sidan man var på. `sida.ts` gör en bild av fotot eller PDF-sidan. Ett foto läses direkt. I en PDF bläddrar användaren till rätt sida och trycker på **Läs sidan**. PDF:en öppnas och stängs för varje sida. `forbered.ts` ritar nästa och förra sidan i bakgrunden, och `blad.ts` låter dem följa fingret. De släpps innan texten läses, så att minnet är fritt, och förbereds igen när man byter sida eller när arbetet i förväg är klart.
3. `las.ts` hittar textrutor, låter `ordning.ts` ordna dem och läser texten. Den lilla snabba modellen läser först. Är den inte säker (`sure`), eller är texten vågrät, läser den stora noggranna om bubblan. Den laddas först när den behövs. **Läs om sidan** läser allt med den noggranna. Är en modell osäker på en replik delas den mellan två spalter (`delar.ts`) och halvorna läses för sig, och så vidare. Vågrät text, som på omslag, rätas upp och delas i rader, och varje rad blir en egen bubbla. Den säkraste läsningen behålls. Blir det fler latinska bokstäver än säkert lästa japanska tecken är sidan troligen på engelska: då behålls bara säkra läsningar, användaren får veta det och nästa sida läses inte i förväg. Två bubblor som sitter ihop kan hittas som en ruta, och delas där tomrummet är bredare än en spalt (`touchingBubbles`). Säkert läst engelska på en japansk sida visas men översätts inte. En ruta som ligger runt minst två andra bubblor räknas som en dubblett och tas bort. Varje bubbla skickas och visas så fort den är läst, och den första väljs direkt. Medan sidan läses (`reading` i `app.ts`) går det inte att rätta, och ord och översättning startas först när allt är läst. **Läs om sidan** gör det igen med andra inställningar (`ATTEMPTS`), för samma bild ger annars alltid samma svar.
4. `ord.ts` delar upp alla repliker i ord och slår upp dem. Räkneord som 五日 och 一人 läses som i ordlistan (itsuka, hitori), för Kuromoji läser siffran för sig. Verb som 読める och 出せ, som saknas i ordlistan, slås upp som 読む och 出す (`verbBehind`). Ett okänt katakanaord jämförs med vanliga ord som ser likadana ut (`liknande.ts`), och appen föreslår ett byte men ändrar aldrig texten själv. Ett verb direkt före ett substantiv får en rad om att det beskriver ordet (`describes`). `spalter.ts` mäter spalterna i bilden, så att repliken visas med en rad per spalt. Ett ord delas aldrig, och stämmer längderna inte med texten visas repliken i ett stycke.
5. Översättningen görs två gånger. Direkt efter orden översätter `snabb.ts` alla repliker på en gång (`translateQuickly`), och texten visas med ”Förbättras …”. Sedan avslutas den, och `oversatt.ts`, som är långsam men låter bättre, gör om replikerna en i taget. Den nya texten byts in hel. Misslyckas den behålls den snabba texten. Misslyckas den snabba märks det inte, för den noggranna klarar sig själv. En replik som användaren trycker på går före. Den första bubblan väljs av sig själv när en sida läses, men inte när en sparad sida visas, för då ska man kunna bläddra vidare utan att panelen skymmer sidan. Saknas den snabba texten visas orden allt eftersom. Översättaren får texten med pauser från `pauser.ts`; den visade texten ändras inte. Upprepar modellen sig fyra gånger i rad avbryts den, och upprepningen tas bort. Ser resultatet oöversatt ut (`oversattkoll.ts`) görs ett försök till, och sedan får användaren veta att det är osäkert.
6. **I förväg** (`workAhead` i `app.ts`, kan stängas av): när en sida är läst och snabbt översatt läses nästa sida i boken, översätts snabbt och sparas (`forvag.ts`). Då finns den när man bläddrar. Sedan förbättras översättningen på sidan man är på, och sist på nästa sida, i läsordning. Medan nästa sida läses (`workingOnNext`) startas inte översättaren om man trycker på en bubbla, för minnet räcker inte. Var och en sparas direkt, så att det som är klart finns kvar om man bläddrar under tiden. Sedan stoppas översättaren. Allt användaren gör går före och avbryter det, också den replik som översätts just då. Bläddrar man till nästa sida innan den är klar läses den direkt. Det gäller bara böcker i bokhyllan; i andra PDF:er översätts sidan, och nästa läses när man bläddrar dit.
7. Rättas en text stoppas översättaren, orden görs om för den repliken och översättaren startas igen.
8. Texten, orden och översättningarna sparas med boken efter varje steg (`keepText` i `app.ts`). En läst sida visas direkt nästa gång. Enstaka foton och PDF:er som läses utan att sparas lämnar inget efter sig.

Vad varje fil gör, teknikvalen, licenserna och hur modellerna är ändrade står i `README.md`. Håll tabellerna där aktuella.

## Läsvyn

- **Överst** (`#bar`): tillbaka, sidnumret, kugghjulet och menyn. Sidnumret öppnar en ruta för att hoppa till en annan sida. Raden under (`#status`) säger alltid vad modellerna gör, till exempel ”Förbättrar 2 av 8 bubblor nästa sida”, och annars hur många bubblor sidan har (`showWork` och `setStatus` i `app.ts`). Menyn har **Rätta texten**, **Läs om sidan** och hur lång tid läsningen tog.
- **Längst ned** (`#tools`): dubbelpilarna ytterst byter sida i en bok. I mitten finns **Läs sidan**, eller enkla pilar mellan bubblorna när en är vald. `showTools` i `app.ts` är det enda stället som ändrar raden.
- **Panelen** (`panel.ts`) ligger ovanför raden och är låg eller hög. `makeRoom` i `app.ts` flyttar sidan om den valda bubblan är skymd. På bred skärm ligger panelen bredvid och visar alltid orden.
- **Undertext** (`undertext.ts`) är ett läge för den som bara vill läsa. Sidan och en engelsk replik i taget syns. Ett tryck var som helst ger nästa replik och efter den sista nästa sida, som läses direkt. Knapparna är gömda (`isBare` och klassen `bare`) tills man trycker på sidnumret, men syns alltid när sidan inte är läst. Orden slås ändå upp, för översättaren behöver pauserna och läget kan bytas mitt i en sida. Ett tryck avbryter inte förbättringen som pågår.
- **Undertext på stor skärm** (`uppslag.ts`, storlekar i `stil.css`): på höjden får hela sidan plats med texten under. På bredden visas två sidor, och texten ligger nederst på den sida som inte har den aktiva bubblan, så att den aldrig täcker det man läser (beslut av användaren). Bara en av sidorna är den man läser (`book.number`). Ett tryck går en sida i taget, men knapparna och svepet byter hela uppslaget. Omslaget står ensamt, och menyvalet **Para ihop sidorna annorlunda** flyttar ihopparningen en sida (`coverAlone`, sparas med boken). Breda sidor visas ensamma.
- **Inställningarna** (`#settings`) är en ruta som öppnas med kugghjulet, både på startsidan och i läsaren. Böcker och modeller går bara att ta bort från startsidan. Engelskan visas över den japanska texten, om användaren inte väljer under (`installningar.ts`).
- **Fysisk bok** (`kamera.ts` och `fysiskbok.ts`): en bok utan fil (`file: null`) som annars fungerar som en PDF, med bläddring och läsning i förväg. **Läs en fysisk bok** börjar alltid en ny bok. De ligger i bokhyllan som "Fotad bok 1", "Fotad bok 2" och så vidare tills de tas bort (beslut av användaren). Varje sida har en egen nyckel i databasen, så att sidor kan tas bort utan att de andras text följer fel sidnummer. `bocker.ts` skickar deras text till `fysiskbok.ts`. Användaren väljer **En sida** eller **Uppslag** i kameran, och ett uppslag delas i två sidor med högersidan först. Gissa inte det av formen: ett omslag som delvis är utanför bilden kan vara bredare än det är högt. På sista sidan blir knappen Nästa sida en kamera. Modellerna stoppas medan kameran är öppen. Boken hittas på att den är ljus eller har en annan färg än underlaget, som syns längs bildens kanter (`boksida.ts`). Hittas ingen sida, till exempel på ett vitt bord, används hela bilden.
- **Osäker läsning:** ligger modellens säkerhet under `SURE` i `las.ts` får bubblan `guessed`, och panelen ber användaren jämföra med bilden. Modellen kan också vara säker och ha fel, så lova aldrig att resten är rätt.
- Orden är en rad var. Tryck på raden för tecknen, böjningen och fler betydelser.

## Regler för koden

- **Typer:** data som flera filer delar beskrivs i `src/types/types.ts`. Använd inte `any`. Biblioteken i `public/vendor/` har egna korta typfiler i `src/types/vendor/`, med bara det appen använder.
- **Importera med filändelsen `.ts`.** Kompilatorn byter den till `.js`.
- **Adresser till filer i appen görs med `appUrl()`** (`src/utils/adress.ts`), för arbetarna ligger i en egen mapp.
- Adresserna till `models/` och `vendor/` på webben får inte ändras, för då måste användaren ladda ned modellerna igen.
- **Minnet är trångt på iPhone.** Appen har kraschat av det. Bara en tung arbetare i taget: avsluta den förra innan nästa startas. Allt sådant går genom `arbetare.ts`.
- **Hastigheten väljer användaren** under Inställningar. Lugn gäller från början, och appen byter aldrig läge själv. Går något fel i läget Snabb föreslår den bara Lugn.
- **Flera kärnor** bestäms i `karnor.ts` och kräver svarshuvudena från `sw.ts`. De gör också att filer från andra webbplatser bara kan hämtas med CORS.
- **Vid varje ändring av en fil som ingår i appen: höj versionen på två ställen, i `CACHE` i `src/sw.ts` och längst ned i `public/index.html`.** Annars får installerade appar inte ändringen. De ska vara lika. Formatet är 0.0.0: höj den mittersta siffran för nya funktioner (och nollställ den sista), den sista för rättningar. Användaren ser numret på startsidan och ska få veta det när något läggs upp. Nya filer ska in i `FILES` i `src/sw.ts`, annars startar appen inte utan nät.
- **Ändras innehållet i en fil i `public/models/` eller `public/vendor/` ska den få ett nytt namn.** `sw.ts` återanvänder dem från förra versionen.
- Modellernas storlekar i `modeller.ts` måste stämma på byten, annars avbryts nedladdningen. Adresserna till Hugging Face pekar på en fast version.
- Ändras översättarens eller läsmodellens filer måste användaren ladda ned dem igen. Undvik det, och säg till i förväg.
- `localStorage` får bara innehålla vilket steg som pågick (`steg`), för att kunna berätta om en krasch, valt utseende (`skin`), vald hastighet (`fart`) om nästa sida läses i förväg (`forvag`) och om panelen är hög eller låg (`panel`). Aldrig innehåll.
- Böckerna ligger i IndexedDB, `mangahjalpen`. Ändras hur de sparas måste gamla böcker följa med. Ändras orden, ordlistan eller hur de sparas: höj `WORDS_VERSION` i `app.ts`, så görs sparade ord och översättningar om. Bubblorna och användarens rättningar behålls. Blir själva läsningen bättre: höj `READ_VERSION` i `bocker.ts`, så läses gamla sidor på nytt, utom de som användaren har rättat.
- Det som skiljer utseendena åt hör hemma i `skin-*.css`, inte i JavaScript. Nytt i gränssnittet ska kontrolleras i alla tre.
- Uppläsning får bara använda röster med `localService`, eller Apples egna.
- Texter i appen är korta och på vanlig svenska.

## Kända problem

- Ikonen på hemskärmen visades en tid som ett M på användarens iPhone men fungerar nu. Orsaken är inte klarlagd, så ändra inte ikonlänken i `public/index.html` utan anledning.
- PDF:er med lösenord eller kopieringsskydd går inte att öppna.
- Översättningen är ungefärlig och kan bli fel på talspråk. Ordlistans första betydelse är inte alltid den rätta.
- Läsordningen kan bli fel på sidor utan tydliga ramar. Mellanrummen får vara vita eller svarta, men samma färg gäller för hela sidan.
- Bokhyllan är inte bekräftad på iPhone. Kopiorna försvinner troligen om appen tas bort från hemskärmen.
- Uppläsningen är inte bekräftad på iPhone.
