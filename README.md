# Halálzóna (East Front 2026)

Belső nézetes 3D háborús játék böngészőben. Két csapat próbál átjutni a másik drónokkal ellenőrzött halálzónáján,
hogy az ellenséges hátországban egyszerre mind a három zászlóját kitűzze. Mindenki a saját hátországában éled, ami az előretolt fronttal együtt előrébb tolódik (homokzsákos drónkezelő-állások csak az eredeti hátországban vannak). A beszivárgók számának különbsége tolja a közös frontot; akihez közelebb kerül, annál lassabb az újraéledés, annál tovább tart levennie a zászlókat, és zászlót csak az tűzhet ki, akinek a javára eltolódott. A 12. perctől végjáték: a kitűzött zászló nem vehető le, és a 20. perc után is a harmadik zászlóig megy a meccs. Jelenleg egyjátékos, botokkal (16 a 16 ellen).
Minden játékosnál négy tárgy van (1–4): kés, pisztoly, géppuska, 3 kézigránát; az értékeik a `src/config.ts` `WEAPONS` és `NADE` részében állíthatók.

Ellentámadás (`surge` a `src/config.ts`-ben): csapatonként háromszor, ha az ellenség zászlót tűz ki náluk, vagy ha 40 mp-ig 300 méternél jobban visszaszorítják őket. 75 mp-ig gyorsan élednek, a front a javukra lendül, a támadók utánpótlása lelassul. Hosszabbításban már nincs.
A házak, falak, homokzsákok, roncsok és fák szétlőhetők és szétrobbanthatók, a robbanások krátert vájnak a talajba (`BREAK` a `src/config.ts`-ben).
A pálya szélein földutak futnak, mentükön motorkerékpárok állnak (`bike` a `src/config.ts`-ben): ketten ülhetnek rájuk, gyorsabbak a gyalogosnál, de mindig lassabbak a drónnál. Térfelenként van egy platós kocsi is (`truck`): vezető, anyósülés, a platón bárhányan, ők lőhetnek is. Az álló járművek a fronttal együtt tolódnak. A drónkezelő is vezethet és utazhat, de csak a hátország széléig; utasként menet közben is indíthat drónt.

## Futtatás

```bash
npm install
npm run dev      # fejlesztői szerver
npm run desktop  # játék saját ablakban (Electron)
npm run package  # Windowsos csomag a release/ mappába (más: node desktop/package.cjs linux x64)
npm run build    # egyetlen önálló fájl: dist/index.html
npm run sim      # bot–bot meccsek grafika nélkül (npm run sim -- <meccsek> <kezdő seed>)
```

`test/shots.cjs` és `test/closeup.cjs` Playwrighttal ellenőrzi a lefordított játékot, és képernyőképeket ment.

## Felépítés

| Fájl | Feladat |
|---|---|
| `src/config.ts` | Minden hangolható érték: távolságok, sebességek, sebzés, észlelés, létszám |
| `src/terrain.ts` | Véletlen, középpontosan szimmetrikus terep, fák, épületek, sugárkövetés |
| `src/sim.ts` | A játékszabályok; nem függ a böngészőtől, így szerveren is futtatható |
| `src/bikes.ts` | Motorkerékpárok és platós kocsik: vezetés, le- és felszállás, bukás, robbanás |
| `src/bots.ts` | Gyalogos- és drónkezelő botok, útkeresés |
| `src/view.ts`, `src/models.ts` | Three.js megjelenítés |
| `desktop/` | Az asztali ablak és a csomagolás |
| `src/hud.ts`, `src/input.ts`, `src/audio.ts`, `src/main.ts` | Kijelzők, irányítás, hang, menü és játékciklus |

A játékosok és a botok ugyanazon a `Cmd` típuson keresztül irányítanak: többjátékos módban ezt kell majd a hálózaton átküldeni.

## Frissítés kiadása

Az asztali program indításkor a `main` ág `update/` mappáját nézi, és csak az új játékfájlt (kb. 1 MB) tölti le,
ellenőrzőösszeggel. Kiadáshoz növeld a `version` értékét a `package.json`-ban, majd:

```bash
npm run update
```

A megváltozott `update/` mappát a `main` ágra kell feltölteni. Új teljes csomag csak akkor kell, ha a `desktop/main.cjs` vagy az Electron változik.

Ellenőrzések: `node test/drone.ts` (a drón szabályai), `node test/attack.ts` (a front és az éledési hely mozgása), `node test/weapons.ts` (a fegyverek szabályai), `node test/bikes.ts` és `node test/bikes.cjs <mappa>` (motorok és földutak), `node test/away.cjs <mappa>` (ablakváltás), `node test/weather.ts` és `node test/weather.cjs <mappa>` (eső és köd), `node test/destroy.ts` (a rombolás szabályai), `node test/destroy.cjs <mappa>` (a rombolás képei), `node test/items.cjs <mappa>` (tárgyak a képernyőn), `xvfb-run -a node test/updater.cjs <program>` (a frissítő).

## Próbajelenet

A főmenü **Próbajelenet** gombja egy külön pályarészt nyit meg az élethűbb látvánnyal: derékig érő fű, fasor, földút, kráterek és romos ház, gyalogosként és FPV drónról nézve. A meccsekre nincs hatással. A kódja: `src/trial.ts`, a tesztje: `test/trial.cjs`.

A talaj, a falak, a kéreg, a cserép és a levelek képei a [Poly Haven](https://polyhaven.com) fotózott, CC0 licencű (szabadon felhasználható) textúráiból készültek: brown_mud_dry, brown_mud_03, withered_grass, forest_leaves_03, damaged_plaster, red_brick_plaster_patch_02, bark_brown_02, clay_roof_tiles_02, weathered_planks, shrub_01, shrub_02, jacaranda_tree. Összeállításuk: `src/tex/pack.py`.
