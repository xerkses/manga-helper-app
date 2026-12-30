# Mangahjälpen

Webbapp som läser japansk manga på enheten: hittar pratbubblor, läser texten och översätter till engelska. Bilder lämnar aldrig enheten och sparas inte.

Appen är statiska filer och behöver en https-adress. Prova lokalt: `python3 -m http.server` och öppna `http://localhost:8000`. Modellerna (cirka 343 MB) sparas på enheten första gången: läsmodellen från Hugging Face, resten från den här mappen.

| Fil | Gör |
|---|---|
| `app.js` | skärmen, nedladdning, start av arbetarna |
| `las.js`, `ordning.js` | hittar bubblor, läser text, läsordning |
| `oversatt.js` | översätter |
| `modeller.js` | modellfiler och lagring |
| `sw.js` | gör att appen startar utan nät (höj numret i `CACHE` vid varje ändring) |

## Modeller och licenser
- `models/bubblor.onnx`: comic-text-detector (GPL-3.0), ändrad: bara delen som ger textrutor är kvar.
- manga-ocr (Apache-2.0), hämtas från Hugging Face.
- `models/oversattare/`: LFM2-350M-ENJP-MT från Liquid AI (LFM Open License v1.0, se `LICENSE` där, med gräns för kommersiell användning). **Ändrad:** ordlistan är packad till 4 bitar, positionstabellen kortad och bara sista ordets sannolikheter räknas ut. Vikterna är delade i filer om 30 MB.
- `vendor/`: ONNX Runtime Web (MIT, Microsoft), Transformers.js (Apache-2.0, se `vendor/LICENSE-transformers.txt`).
- Appens egen kod: GPL-3.0, se `LICENSE`.
