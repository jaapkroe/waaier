# Mockups van O8: de getekende wereld uit de echte omgeving

Bij [de analyse](../../beelden-analyse.md), optie O8. Het zijn schetsen. Ze laten zien hoe de
getekende weg eruit kan zien als hij gemaakt wordt uit de echte omgeving en de echte vorm
van de route.

Daarna gebouwd: de Alpe d’Huez als [3D-wereld in de app](../../world3d.md), als proef met
WebGL2. `pack.py` maakt daar de data voor uit `data/`.

**De route zoals hij is.** De weg wordt in echte 3D geprojecteerd vanuit de punten van
de route. Een haarspeldbocht draait dus echt om, en de volgende lus ligt boven je op de
helling. `world.js` begrenst bochten nu op ±1,2 rad, waardoor een haarspeld een flauwe
bocht wordt.

![Nu: een flauwe bocht](beelden/alpe-bocht-nu.jpg)
![O8: dezelfde plek, de haarspeld van bocht 18](beelden/alpe-bocht.jpg)
![O8: 26 m verder, door de bocht](beelden/alpe-bocht-2.jpg)

**De camera kijkt zoals een renner kijkt.** Hij rijdt 7 m achter je *over de weg zelf*
en kijkt naar een punt 20 m verderop op de weg. Daardoor:

- draait hij een bocht in voordat je erin zit;
- kantelt hij bij een klim mee omhoog, zodat de weg in beeld blijft.

Hoogtes worden 1,25× getekend, omdat hellingen op een scherm vlakker lijken. De
camera loopt geleidelijk mee, zoals tijdens het rijden.

Op de Cauberg (12%) kijkt hij 9° omhoog. Met een camera die vlak blijft kijken, schuift
de weg naar de bovenrand:

![O8: Cauberg, de camera kijkt mee omhoog](beelden/cauberg-steil.jpg)
![Ter vergelijking: de camera kijkt niet mee](beelden/cauberg-steil-vlak.jpg)

**Wat erlangs staat, komt uit echte data**, voor elke route vooraf gebakken door
`bake.py`:

| Wat | Waaruit |
|---|---|
| Bos, akker, wei, heide, dorp, water, zee, rots | Overture Maps (uit OpenStreetMap), met ESA WorldCover als basis |
| De gebouwen, met hun hoogte en daken | Overture Maps, gebouwen op de plek waar ze echt staan |
| De pijlerkoppen van de Oosterscheldekering | Overture Maps; gebouwen die in het water staan, tekent de mockup als beton |
| Losse bomen en bomenrijen | Overture Maps |
| Hagen, muren, hekken (zoals langs de weg over de Posbank) en windmolens | Overture Maps |
| De andere wegen en fietspaden | Overture Maps |
| Wat voor weg de route zelf is (fietspad, provinciale weg) | Overture Maps |
| Het terrein | Terrarium-hoogtetegels; voor Alpe d’Huez ook de bergen tot 25 km ver |

Met de hand toegevoegd zijn alleen de borden van Alpe d’Huez: *Virage n* in de
haarspeldbochten, die uit de vorm van de route volgen, en de kilometerpaaltjes.

![Alpe d’Huez op 1.490 m](beelden/alpe-hoog.jpg)
![Alpe d’Huez, avondlicht](beelden/alpe-avond.jpg)
![Posbank](beelden/posbank-heide.jpg)
![Oosterscheldekering](beelden/zeeland-kering.jpg)
![Oosterscheldekering, mist](beelden/zeeland-mist.jpg)
![Zevenheuvelen, herfst](beelden/zevenheuvelen-bos.jpg)

## Maken

```sh
python3 -m venv /tmp/v && /tmp/v/bin/pip install pyarrow shapely numpy pillow
node docs/mockups/o8/routes.mjs > /tmp/routes.json
/tmp/v/bin/python docs/mockups/o8/bake.py /tmp/routes.json     # → data/, ±10 min
node docs/mockups/o8/shoot.mjs                                  # → beelden/, met Playwright
/tmp/v/bin/python docs/mockups/o8/pack.py alpe                  # → web/worlds/alpe.bin, voor de app
```

De scènes staan in `scenes.mjs`. Een losse scène bekijken: serveer de repository en open
`docs/mockups/o8/index.html?route=alpe&d=2270`. Daarbij kun je meegeven:

- `light`: `day`, `evening` of `fog`;
- `season`: `summer` of `autumn`;
- `now=1`: tekent dezelfde plek zoals `world.js` dat nu doet;
- `pitch=flat`: tekent met een camera die niet mee omhoog kijkt.

`data/` staat niet in git; maak het opnieuw met `bake.py`.

Eén beeld tekenen duurt in Chromium 250 tot 500 ms. Voor een stilstaand beeld is dat
genoeg, maar niet om te rijden. De app tekent het daarom met WebGL2, in 0,5 à 1 ms
rekentijd per beeld ([hoe](../../world3d.md)).

Data: Overture Maps Foundation, release 2026-11-18 (© OpenStreetMap-bijdragers, ODbL;
ESA WorldCover, CC BY 4.0). Hoogtes: Terrarium-tegels (Mapzen, AWS Open Data; onder
andere SRTM, GMTED en EU-DEM).
