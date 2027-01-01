# SnowRush 3D

Wyścig snowboardowy 3D w przeglądarce: kaskaderskie triki, supermoce, ukryte ścieżki, postacie anime i realistyczne góry, a do tego neonowa przyszłość, wulkan i lodowe jaskinie.

![Neo-Lodowiec 2099](docs/neon.jpg)
![Alpejski Grzbiet](docs/alps.jpg)
![Kanion Zachodu](docs/sunset.jpg)

![Gniew Wulkanu](docs/volcano.jpg)
![Kryształowe Jaskinie](docs/caves.jpg)
![Przełęcz Zamieci](docs/storm.jpg)
![Ukryta ścieżka w tunelu](docs/secret.jpg)

## Trasy

Wyścig trwa około 2,5 minuty.

| Trasa | Co ją wyróżnia |
| --- | --- |
| Alpejski Grzbiet | słońce, las, dobra na początek |
| Kanion Zachodu | strome ściany, wielkie skocznie, dużo skał |
| Neo-Lodowiec 2099 | noc, zorza, neony, najwięcej poręczy |
| Gniew Wulkanu | rzeki lawy za linią trasy odbierają Równowagę |
| Kryształowe Jaskinie | lodowe tunele ograniczają wysokość lotu |
| Przełęcz Zamieci | wiatr spycha na boki, a lawina porywa maruderów |

## Uruchomienie

```
npm start
```

Potrzebny jest Node.js. Gra otworzy się pod `http://127.0.0.1:5174`. Nie ma kroku budowania. Plik `index.html` otwarty bezpośrednio z dysku nie zadziała, bo przeglądarka blokuje wtedy moduły.

Adres z `?demo` na końcu włącza autopilota.

## Sterowanie

| Klawisz | Na śniegu | W powietrzu |
| --- | --- | --- |
| A / D lub strzałki | skręt | obrót |
| W / S | zjazd w przysiadzie / hamulec | salto w przód / w tył |
| Spacja | przytrzymaj i puść: skok | |
| J / K | | chwyt Indy / Method |
| L | supermoc ze skrzynki | supermoc ze skrzynki |
| Shift | dopalacz | dopalacz |
| Esc / M | pauza / dźwięk | |

Działa też pad: A skok, X i Y chwyty w locie, B supermoc, RT dopalacz.

## Zasady

- Triki, pierścienie, poręcze i nokauty ładują dopalacz. Seria trików podnosi mnożnik.
- Lądowanie w połowie salta kończy się upadkiem. Obrót o 180° jest w porządku.
- Upadki liczy fizyka (`src/ragdoll.js`), więc każdy wygląda inaczej. Liczy się prędkość, obrót i przyczyna: złapana krawędź, wybuch, impuls EMP, drzewo, lawa albo lawina.
- Rywali spowalniają tylko supermoce ze skrzynek: rakieta i mina wybuchają, a fala EMP odbiera sterowność wszystkim w pobliżu. Tarcza chroni.
- Drzewo trafione środkiem zatrzymuje i zrzuca śnieg z korony, niska skała przerzuca zawodnika górą, a zahaczenie barkiem obraca i zabiera Równowagę.
- Zderzenia z rywalami przekazują pęd. Lekkie wytrącają z równowagi, a wjazd z dużą różnicą prędkości przewraca wolniejszego.
- Gdy Równowaga spadnie do zera, zawodnik się przewraca. Po chwili spokoju pasek się odnawia.
- Każda trasa ma trzy ukryte ścieżki. Wejście zasłania zaspa za krawędzią trasy, obok której świeci para kryształów. Trzeba się przez nią przebić. W środku czekają doładowania i skrzynka, a przejazd całej ścieżki daje 500 punktów i dopalacz. Menu pokazuje, ile ich już znasz.

## Kod

| Plik | Rola |
| --- | --- |
| `src/track.js` | trasy i pole wysokości |
| `src/sim.js` | fizyka, triki, supermoce, AI (bez grafiki) |
| `src/world.js` | teren, las, niebo, neony |
| `src/riders.js`, `src/outfit.js` | postacie, pozy, stroje |
| `src/fx.js` | cząsteczki, ślady, dźwięk |
| `src/main.js` | pętla gry, kamera, HUD, menu |

`npm test` sprawdza logikę i rozgrywa pełny wyścig AI na każdej trasie. `tools/fetch-assets.mjs` pobiera i kompresuje zasoby od nowa.

## Zasoby i licencje

| Zasób | Źródło | Licencja |
| --- | --- | --- |
| Niebo HDR, śnieg, skały, igły i kora jodły | [Poly Haven](https://polyhaven.com) | CC0 |
| Postacie: Vita, Vivi, Victoria Rubin, Sendagaya Shino, Sendagaya Shibu, Darkness Shibu, Sakurada Fumiriya, HairSample Male | VRoid (pixiv), kopia z [madjin/vrm-samples](https://github.com/madjin/vrm-samples) | CC0 |
| three.js, three-vrm | `vendor/` | MIT |
| Barlow Condensed | `vendor/fonts/` | OFL 1.1 |

Muzyka i dźwięki są generowane w kodzie.
