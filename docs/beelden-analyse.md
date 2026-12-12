# Echter en gevarieerder beeld: onderzoek, opties en panelreview

*11 december 2026. Een analyse, geen ontwerp: er is nog niets aan de app veranderd.*

Gevraagd: Waaier mist een manier om een route te rijden met echtere beelden
(Street View, video) of met een echtere of gevarieerdere weergave. Hoe kunnen we
dat inbouwen, wat zijn de opties, en wat zijn de afwegingen?

Zo is het aangepakt:

1. De huidige code gelezen.
2. Drie onderzoekers parallel, elk met webbronnen: straatbeeld, video en 3D-rendering.
3. Negen opties neutraal beschreven, zonder voorkeur.
4. Een panel van vijf reviewers die onafhankelijk scoorden: de renner en coach, de
   beheerder en architect, privacy/licenties/kosten, apparaten en prestaties, en een
   sceptische strateeg.

Elke reviewer las de code zelf. Hun bevindingen over de code zijn nagelopen; ze
kloppen.

## Samenvatting

- **Waaier heeft al echt beeld.** Open foto’s (Mapillary, Panoramax) en Google Street
  View zitten er al in. Het probleem is niet dát er geen echt beeld is, maar hoe het
  oogt: het springt elke 12 m, wisselt van seizoen en camera, en schakelt bij een gat
  hard naar de getekende weg.
- **Het panel is unaniem over de eerste stap: O8.** De getekende wereld wordt gevuld
  vanuit de echte omgeving: bos, dorp, dijk en zee, heide, rots, bruggen, plus herkenbare
  herkenningspunten, tijd van de dag, seizoen en weer. Het werkt op 100% van de ritten,
  ook met een eigen GPX, offline, op elk toestel en zonder derde partij. En het houdt
  wat samen rijden goed maakt: de achtervolgcamera, het wiel dat je volgt, de waaier.
  Gemiddeld 8,4 van 10; de nummer twee haalt 6,4. Hoe het eruit kan zien, met echte
  haarspeldbochten en een camera die bij een klim mee omhoog kijkt: de
  [mockups](mockups/o8/README.md). De Alpe d’Huez rijdt al zo, als proef:
  [de 3D-wereld](world3d.md).
- **De open foto’s eerst repareren, dan pas uitbreiden (O1).** Snel en goedkoop:
  - de horizon uit de foto zelf halen;
  - zacht overvloeien bij een gat;
  - minder geheugen gebruiken;
  - een keuze “Getekend”, want die bestaat nu niet.

  Echte vooruitbeweging tussen foto’s (zoals MapillaryJS dat doet) is pas zinvol als
  een meting laat zien dat de routes goed gedekt zijn.
- **Echte video (O4) is het enige echt “echte” beeld, maar de content is het product.**
  Begin met de variant die niets opslaat: de renner opent zijn eigen video met GPX.
  Daarna eventueel één gefilmde lus. Een gehoste videobibliotheek bouw je alleen als
  iemand jaren wil filmen en hosten.
- **Niet doen:** Apple Look Around (O3), video’s gemaakt uit straatfoto’s (O5) en
  Google Photorealistic 3D Tiles (O6). Look Around kan geen kijkrichting volgen. De
  fotovideo’s geven ghosting en botsen met de voorwaarden. De 3D Tiles zijn
  geblokkeerd voor nieuwe EER-projecten, smelten op fietshoogte en laten iPhones
  crashen. Google Street View (O2) blijft zoals het is.

## 1. Wat er nu is

Waaier heeft drie manieren om de weg te laten zien. Ze zitten achter één koppelvlak in
`web/js/view/`: `{live, by, setRoute(route), update(d), close()}`. `ride.js` roept elk
frame `update(d)` aan. Is `live` onwaar, dan tekent `world.js` de weg zelf.

| Weergave | Hoe | Sterk | Zwak |
|---|---|---|---|
| **Getekende weg** (`world.js`) | Canvas 2D, pseudo-3D. Een rood fietspad door polder, heuvels of bergen; welke van de drie volgt alleen uit de hoogtes. Populieren, koeien, eiken, dennen en knooppuntpaaltjes worden per hash geplaatst. | Overal, offline, licht en vriendelijk. Renners trappen mee en gaan staan als het zwaar is. De waaier en de namen kloppen. | Generiek: overal dezelfde dingen. De echte omgeving (bos, dorp, duin, water, rots) komt er niet in. Alpe d’Huez wordt dennen op gras. Een haarspeldbocht wordt een flauwe bocht, omdat bochten op ±1,2 rad zijn begrensd. |
| **Open foto’s** (`street.js`) | Mapillary en Panoramax, per 200 m opgevraagd. Eén foto per 12 m, 4 vooruit geladen. WebGL toont een panorama door een lens van 75°; de foto zoomt in van 1 naar 1,4 en vloeit over in de volgende. | Echt, gratis en open gelicenseerd. Mapillary en Panoramax krijgen een vraag per stuk route (bbox), geen positie per seconde. | Een diashow die elke 12 m verspringt; bij 40 km/h is dat een puls per 1,1 s. Seizoen en camera wisselen. Bij een gat schakelt het hard naar de getekende weg. De renners staan op een vaste horizon (`world.js:68`). Kost **0,4 tot 1,2 GB per uur**, ongeveer evenveel als 720p-video. Houdt tot ±11 panorama’s als texture vast (90 tot 180 MB). |
| **Google Street View** (`google.js`, `streetview.html`) | Het Maps JS-panorama in een eigen frame met een eigen CSP, opt-in per renner. | Bijna elke weg. | Springt van panorama naar panorama. Google ziet waar je rijdt. `getPanorama` wordt elke 9 m aangeroepen. Er staan geen renners in. |

Bevindingen uit het panel over de huidige code:

- **Een renner kan de foto’s niet uitzetten.** `me.view` staat in `store.js`, maar
  wordt nergens gelezen. De keuze “Straatbeeld” verschijnt alleen als er een
  Google-sleutel is.
- **Fotomodus wordt nooit getest.** `test/ui/lib.mjs` blokkeert alle externe hosts.
- **Het koppelvlak is informeel.** `Street` heeft geen `close()`, en welke weergave
  het wordt, ligt vast in `ride.js`.
- **Van de vaste routes rijden alleen Oosterscheldekering en Alpe d’Huez terug**, via
  `place()`. Posbank is als lus gebouwd, met de afdaling erin (`back: true` in
  `routes.mjs`).
- **De bundel kan geen grote bestanden dragen.** `//go:embed all:web` met een image
  `FROM scratch` en een ETag per versie: alles in `web/` gaat in de binary en in de
  cache van de service worker, en wordt na elke deploy opnieuw gedownload. Video of
  grote 3D-data kunnen daar dus niet in.
- **Open foto’s laden standaard, zonder dat de renner ervoor kiest.** `store.js` zet
  `street: 'free'` als standaard. Daardoor krijgen Meta (Mapillary) en Panoramax het
  IP-adres van de renner en de stukken route die hij rijdt. Begint een eigen GPX thuis,
  dan verraadt die bbox waar de renner woont. Tegelijk zegt de app: “Je gegevens en
  ritten staan alleen op dit apparaat.”
- **De OSM-licentie staat er nog niet goed.** `routes.json` is al afgeleid van OSM, dus
  een ODbL-database. De lobby toont alleen “Routes: © OpenStreetMap”, zonder link en
  zonder licentielabel.
- **Het videogesprek is de zwaarste last op het toestel, niet het landschap.** Het is
  een mesh: elk toestel codeert zijn camera tot 7 keer, 480×360 bij hooguit 24 fps,
  samen 1,8 Mbit/s. Elk landschap komt daar bovenop.

Wat al klaarligt en een nieuwe bron hergebruikt:

- **Het koppelvlak.** Een nieuwe bron (video, 3D) is een klasse in `web/js/view/` plus
  een keuze in `me.js`.
- **`world.draw({bare: true})`** tekent alleen de renners, over een andere achtergrond.
- **Het isolatiepatroon van `streetview.html`**: code van een derde partij in een frame
  met een eigen CSP, alleen voor wie ervoor kiest.
- **`scripts/routes.mjs`** bouwt `routes.json` vooraf. Daar kan per route voorgekookte
  informatie bij: landgebruik, gekozen foto-ID’s, een video-index.

## 2. De negen opties

| | Optie | Wat | Belangrijkste feiten |
|---|---|---|---|
| O1 | **Vloeiender open straatbeeld** | (a) De vaste routes vooraf cureren: per stuk één reeks, opgeslagen als ID’s. (b) Echte vooruitbeweging: het panorama op eenvoudige geometrie projecteren (grondvlak en zijwanden) en de camera continu verplaatsen. (c) Kleur gelijktrekken, zacht overvloeien bij een gat, de horizon uit de foto. | Mapillary geeft per foto de pose: `computed_rotation`, `computed_altitude`, `atomic_scale`, `sfm_cluster` en `mesh`. MapillaryJS beweegt tussen foto’s die tot 20 m uit elkaar liggen; onze 12 m past daarin. MapillaryJS zelf is 264 KB gzip, met een eigen three.js en `new Function` (dat blokkeert de CSP), dus de beweging liever in onze eigen shader. Mapillary-URL’s verlopen, dus ID’s bewaren. Licentie CC BY-SA 4.0. Panoramax geeft alleen de kijkrichting, geen 3D. |
| O2 | **Google Street View verder** | Laten bewegen in plaats van springen, of de panorama’s zelf tekenen met de Map Tiles API. | Dynamic Street View: 5.000 gratis per maand, daarna $14 per 1.000. Street View-tiles: 100.000 gratis, daarna $2 per 1.000, maar maximaal 15.000 per dag per project. Zelf tekenen kost ±18.000 tiles per rituur, dus het quotum is na één rit op. Cachen en offline zijn verboden. Voor nieuwe EER-projecten (sinds 8 juli 2025) geeft de Map Tiles API een 403, dus zelf tekenen valt af. |
| O3 | **Apple Look Around** | Via MapKit JS of native in de iOS-schil. | Sinds WWDC25 in MapKit JS. Er is geen manier om de kijkrichting te zetten of langs een pad te bewegen, ook niet native (volgens Apple DTS: “no supported way”). Kan dus geen route volgen. |
| O4 | **Echte video, gesynchroniseerd met je snelheid** | Een `view/video.js` achter hetzelfde koppelvlak. De index is t(d), de videotijd per meter, een pure functie. Andere renners worden er Rouvy-achtig in getekend. | Rouvy heeft ±1.500 AR-routes, FulGaz 4K, Kinomap 40.000+ video’s van gebruikers. Bij lage snelheid hapert het: gefilmd op 25 km/h en gereden op 8 km/h geeft bij 60 fps nog 19 nieuwe beelden per seconde, bij 30 fps maar 10. WebKit hapert bij wisselende afspeelsnelheid. Advies: H.264 1080p60, een keyframe per seconde, progressieve MP4 met Range. Hosting: 50 renners ≈ 1,3 TB per maand (1080p). YouTube valt af, de voorwaarden verbieden het. Creative Commons-aanbod is verwaarloosbaar. |
| O5 | **Video gemaakt uit straatfoto’s** | Offline: stabiliseren, beelden ertussen interpoleren (RIFE/FILM) en coderen. | Geen bestaand gereedschap. 5 tot 12 m tussen foto’s geeft ghosting. Mapillary’s voorwaarden verbieden volgens een moderator bulkdownloads. De video valt onder CC BY-SA. |
| O6 | **Google Photorealistic 3D Tiles** | Googles fotogrammetrische 3D-wereld met three.js of Cesium. | 1.000 sessies per maand gratis, daarna $6 per 1.000. 403-fouten voor nieuwe EER-projecten. Cachen en offline zijn verboden. Smelt op fietshoogte (“melted trees, blobby cars”). Geheugencrashes op iPhone. |
| O7 | **3D-wereld uit open data** | three.js (185 KB gzip, MIT). Per route een corridor met hoogtes, luchtfoto, gebouwen en bomen. | Nederland: PDOK-luchtfoto 8/25 cm (CC BY), AHN 0,5 m (CC0), 3D BAG LoD2.2 (CC BY), BGT (CC0). Frankrijk: IGN (Etalab 2.0). Per route ±2 MB hoogtes plus 3 tot 6 MB luchtfoto op 1 m. Eerdere voorbeelden: Biketerra, GPXplore, Pedalsim. Een luchtfoto op fietshoogte oogt vlak. |
| O8 | **Gevarieerde getekende wereld uit de echte omgeving** | `world.js` blijft, maar het landschap komt per 10 m links en rechts uit OSM-landgebruik (WorldCover als terugval): bos, akker, wei, dorp, water, duin, heide, rots, plus het wegtype, bruggen en tunnels. Daarbij tijd van de dag, seizoen en weer. | Vooraf gebakken in `routes.json`: een paar KB gzip per route. Een eigen GPX vraagt één opvraging bij Overpass, via de eigen server, die niets bewaart. `world.js` is al een klassieke pseudo-3D-racer met een segmentstructuur. |
| O9 | **Neurale en generatieve technieken** | Gaussian splats van een echte weg, wereldmodellen (Genie 4) en diepteschatting op foto’s. | Spark is 957 KB gzip, 10 keer de hele app. Wereldmodellen draaien bij een derde partij, volgen de echte route niet en kunnen geen groep in één wereld houden. Diepte op het toestel is te traag. |

## 3. Het panel

Elke reviewer kreeg dezelfde beschrijving van de context en de opties, zonder mijn
voorkeur, en las zelf de code. Scores van 1 tot 10 vanuit de eigen invalshoek:

| Optie | Renner/coach | Beheer/architectuur | Privacy/licentie/kosten | Apparaten | Scepticus | **Gem.** |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| O8 Gevarieerde getekende wereld | 7 | 9 | 9 | 9 | 8 | **8,4** |
| O1 Vloeiender open straatbeeld | 6 | 7 | 7 | 7 | 5 | **6,4** |
| O4 Echte video | 7 | 4 (lokaal 6) | 8 (lokaal 10) | 7 | 4 | **6,0** |
| O7 3D uit open data | 5 | 3 | 7 | 4 | 3 | **4,4** |
| O2 Google verder | 3 | 3 | 3 | 3 | 3 | **3,0** |
| O5 Video uit straatfoto’s | 2 | 1 | 4 | 5 | 1 | **2,6** |
| O9 Neuraal/generatief | 2 | 1 | 3 | 2 | 2 | **2,0** |
| O3 Apple Look Around | 1 | 1 | 2 | 2 | 1 | **1,4** |
| O6 Google 3D Tiles | 2 | 1 | 1 | 1 | 1 | **1,2** |

Top 3 per reviewer:

| Reviewer | 1 | 2 | 3 | Nooit |
|---|---|---|---|---|
| Renner/coach | O8 | O4 | O1 (gecureerd, met echte beweging) | O3, O5, O6, wereldmodellen |
| Beheer/architectuur | O8 | O1 (eerst c, dan b) | O4 lokaal | O3, O5, O6, O7 als vervanging, O9 |
| Privacy/licentie/kosten | O8 | O4 (eerst lokaal, dan eigen films) | O1 (gecureerd, met privacyfix) | O6, Genie (O9b), O3, O2 zelf tekenen |
| Apparaten | O8 | O1 (met reparaties) | O4 v1 | O6, diepte op het toestel, een live gegenereerde wereld |
| Scepticus | O8 | O1 (alleen a en c) | O4 als proef of met eigen bestand | O3, O5, O6, O7 als vervanging, een gehoste videobibliotheek |

### Waar het panel het over eens is

- **O8 eerst.** Geen enkele reviewer zet iets anders bovenaan. Het werkt voor elke rit
  en elke GPX en kost geen beeldsnelheid. Als vangnet maakt het O1 en O4 beter: een gat
  in de foto’s vloeit over in een getekende wereld die erbij past, bos in bos.
- **Herkenbaarheid komt van herkenningspunten, niet van landklassen.** Denk aan de
  pijlers van de Oosterscheldekering, de genummerde haarspeldbordjes op Alpe d’Huez,
  molens en kerktorens uit OSM, op hun echte plek. Een uur handwerk per route is genoeg.
- **O3, O5 en O6 vallen af**, om redenen die geen werk oplost: geen kijkrichting,
  ghosting en bulkverbod, EER-blokkade en smelten.
- **O2 bevriezen.** Het frame kost niets om te houden. Elke stap verder voegt kosten,
  voorwaarden en privacyrisico toe aan de rekening van elke zelfhoster.
- **De goedkope O1-reparaties (c) zijn altijd goed.**

### Waar het panel het oneens is

- **Hoeveel video waard is.** Renner en apparaten geven O4 een 7: het is het enige
  echte beeld, en hardware-decodering is energiezuinig. Architect en scepticus geven
  een 4: zonder crew, opslag en bibliotheek wordt het een permanente contentklus, en
  zes films vervelen. Ze komen samen bij de lokale variant: je eigen video met GPX,
  zonder hosting.
- **Of echte beweging tussen foto’s (O1b) het waard is.** Dat hangt af van de dekking,
  en niemand heeft die gemeten. Iedereen noemt een drempel: zonder ±60% dekking niet,
  en met minstens 80 tot 95% in één reeks wel.
- **O7 later of nooit.** De renner (5) en privacy (7) zien er iets in. Je krijgt echte
  haarspeldbochten en beide richtingen, alles is open data, en tijdens de rit lekt
  niets. Beheer, apparaten en scepticus zien een verdubbelde bundel, maandelijks
  brekende three.js-releases en hitte naast het gesprek: “een zwakkere Biketerra”.

## 4. De afwegingen

1. **Realisme of dekking.** Foto’s en video zijn er alleen waar iemand fotografeerde
   of filmde. De getekende wereld is er overal. Elke echte bron heeft dus een vangnet
   nodig, en hoe beter dat vangnet bij het echte beeld past, hoe minder de wissel stoort.
2. **Realisme of samen rijden.** Foto’s en video zetten je in de eerste persoon op
   ooghoogte. Je verliest je eigen renner en het wiel waar je 1 m achter zit: de kern
   van Waaier. De getekende achtervolgcamera (6,5 m terug, 2,5 m hoog) toont beide.
   Een echte bron heeft een antwoord nodig: de pack-strip, een schim van jezelf, of
   renners erin getekend met een kloppende horizon. Een camerapose per frame is daarbij
   nodig: bij 1° afwijking staat een renner op 20 m al 0,35 m naast de weg.
3. **De content is het product.** Bij video draait het om filmen (de terugweg apart),
   gezichten en kentekens blurren (AVG) en jaren hosten. Waaier heeft geen accounts,
   slaat niets op en bundelt alles in één binary. Een eigen, lokaal bestand past daarbij;
   een gehoste bibliotheek niet zonder een tweede beheerder. Wat het kost:

   | Schaal | Verkeer (1080p) | Kosten |
   |---|---|---|
   | 50 renners | ±1,3 TB per maand | €0 extra binnen de 20 TB van een Hetzner-VPS |
   | 5.000 renners | ±130 TB per maand | €150 tot 300 per maand |

   Een eenmalige download van een route naar het toestel (OPFS) scheelt bij vaste
   routes ±90% van het herhaalverkeer.
4. **Privacy en afhankelijkheid.** Bij Google en Apple ziet een derde partij elke
   positie, en voorwaarden en prijzen veranderen (de EER-regels van juli 2025). Ook bij
   open foto’s kijkt een derde partij mee: Meta krijgt nu standaard IP-adres en
   routestukken. Wat vooraf gebakken is (O8, gecureerde foto’s op de eigen server, eigen
   video’s) lekt niets tijdens de rit. Open data (OSM, Mapillary, Panoramax, PDOK) kost
   alleen naamsvermelding, en die moet wel kloppen. Echte beweging tussen foto’s en
   kleurcorrectie maken van een foto een bewerking, dus bij CC BY-SA ook “bewerkt”
   vermelden.
5. **Het apparaatbudget is al deels op.** Het gesprek codeert tot 7 streams. Wat erbij
   komt moet zuinig zijn: O8 en video met hardware-decodering wel, full-screen 3D en
   on-device AI niet. Het toestel bijsturen op frametijd ontbreekt nu helemaal.
6. **Herkenbaar is iets anders dan fotorealistisch.** Wie de Posbank op rijdt, herkent
   de heide, het uitzicht en de bocht bij de top, niet de korrel van een foto. Daar
   kan een kleine, vrije app zich onderscheiden van Rouvy en Biketerra, in plaats van
   een zwakke kopie te zijn. De kracht van Waaier is de kamer: gesprek, coach,
   vrienden, geen accounts, zelf gehost.

## 5. Advies: een stappenplan

**Stap 0, dagen: meten en kiezen.**

- Voeg “Getekend” toe als derde keuze naast “Open foto’s” en “Google”, door `me.view`
  te gebruiken. Dan kiezen renners zelf, en dat is meteen de goedkoopste test van de
  vraag of ze echt beeld willen.
- Draai `choose()` offline over de zes routes en een paar club-GPX’en. Meet:
  - het percentage gevulde vakken van 12 m;
  - het aandeel uit één reeks;
  - het aandeel vanaf het fietspad;
  - de mediane leeftijd van de foto’s.
- Een bijsturing op frametijd: de pixelratio omlaag als een frame meer dan ±20 ms
  kost. Dat helpt elke weergave.
- De licentie en privacy rechtzetten:
  - open foto’s een bewuste keuze maken, en zeker niet standaard bij een eigen GPX;
  - de tekst “alleen op dit apparaat” corrigeren;
  - “© OpenStreetMap contributors” linken naar openstreetmap.org/copyright;
  - `routes.json` en `routes.txt` als ODbL 1.0 labelen;
  - zelfhosters een voorbeeld-privacyverklaring geven.

**Stap 1, ±een week: O1c, de foto’s repareren.**

- De horizon uit `computed_rotation`, en die in `bare` gebruiken in plaats van 0,5,
  zonder dat de helling dubbel telt.
- Zacht overvloeien bij een gat, met hysterese: pas naar foto’s als er minstens 500 m
  vooruit gedekt is.
- 4 tot 5 textures vasthouden in plaats van ±11.
- Decoderen met `createImageBitmap` en de upload één foto vooruit doen.
- Een kleurmatch tussen reeksen.
- Een lokale testfixture, zodat fotomodus getest wordt.

**Stap 2, enkele weken: O8 voor de vaste routes.**

- `scripts/land.mjs` haalt eenmalig OSM op en schrijft een `land.txt` die mee in git
  gaat, zoals `routes.txt`. `routes.mjs` pakt die in `routes.json`.
- `engine/land.js` (zonder DOM, getest) classificeert per punt, links en rechts, en
  strijkt de klassen glad over minstens 150 m.
- `world.js` kiest daaruit de sprites. Nieuwe sprites komen in een `view/scenery.js`
  en staan in `sw.js`.
- Vijf tot tien herkenningspunten per route.
- Tijd van de dag en seizoen, met een vastgezette klok in de UI-audit, zodat namen
  ook bij schemer contrast 4,5 halen.
- Let op: links en rechts wisselen als een route terug wordt gereden.

**Stap 3: O8 voor een eigen GPX.** De host vraagt het landgebruik één keer op via de
eigen server, die niets bewaart. Het gaat mee in het `route`-bericht (de limiet is
400 KB; `docs/server.md` aanpassen). Valt de opvraging weg, dan blijft het zoals nu.

**Stap 4, als proef: O4 lokaal.**

- De renner opent een eigen video met een GPX met tijden. Daarvoor moet `parseGpx`
  `<time>` gaan bewaren.
- `engine/video.js` rekent t(d) uit en stuurt de afspeelsnelheid, met een dode zone.
- De renners worden getekend op `requestVideoFrameCallback`.
- Server, CSP en service worker veranderen niet: blob: is al toegestaan.
- Daarna eventueel één gefilmde lus (Posbank of Cauberg, dan is er geen terugfilm
  nodig), 60 minuten getest op een iPad met een gesprek. Hosting alleen vanuit een
  eigen mediamap of volume, nooit in `web/`.

**Stap 5, alleen als de metingen het rechtvaardigen.**

- **O1b, echte beweging tussen foto’s:** als de dekking in één reeks boven ±80% ligt.
  Met eigen proxygeometrie, niet met Mapillary’s meshes, die een extra CDN en
  protobuf vragen.
- **O7:** als O8 na weken eentonig blijkt én een prototype 30 fps houdt op een iPad
  met een gesprek.
- **O9:** op de kijklijst.

**Niet doen:** O3, O5, O6. O2 laten zoals het is.

## 6. Wat nog niet zeker is

- Hoe goed de zes routes en typische club-GPX’en gedekt zijn door Mapillary en
  Panoramax: nergens cijfers gevonden. Dat beslist over O1b.
- Of `playbackRate` in de WKWebView-schil soepel blijft tussen 0,3× en 2×. WebKit
  heeft bekende haperingen; dat beslist tussen O4 v1 en v2 (WebCodecs).
- Of Google `getPanorama` (elke 9 m, ±3.000 keer per rituur) los factureert.
  `setPano` is waarschijnlijk gratis: Google rekent per aangemaakt panorama. Controleer
  het factuurrapport en zet een quotumplafond. Als het wel geteld wordt, kunnen 50
  renners maandelijks honderden tot duizenden dollars kosten.
- Of Valhalla’s hoogtedata (waarschijnlijk EU-DEM) een Copernicus-vermelding vraagt die
  Waaier nog niet toont.
- WebGPU in WKWebView, en de prestaties van diepteschatting en splats op een
  middenklasse-tablet.
- Mapterhorns licentie, CORS bij PDOK en de Géoplateforme, en de licentie van IGN in
  Panoramax (Etalab of CC BY).
- Licentievalkuilen bij latere stappen. Van Depth Anything V2 is alleen Small
  Apache-2.0; Base en Large zijn CC BY-NC. De originele splatting-code van INRIA is
  niet-commercieel; gsplat en Brush zijn Apache-2.0.
- Wat renners echt doen. Waaier meet niets: workouts tegenover routes, solo tegenover
  groep, telefoon tegenover tv. Stap 0 is daarom vragen en laten kiezen.

## Bronnen (selectie)

- Google Maps Platform, prijzen en vrije limieten sinds maart 2025:
  https://developers.google.com/maps/billing-and-pricing/pricing,
  https://developers.google.com/maps/billing-and-pricing/march-2025
- Map Tiles API, EER-aanpassingen: https://developers.google.com/maps/comms/eea/map-tiles;
  beleid: https://developers.google.com/maps/documentation/tile/policies
- Street View-tiles: https://developers.google.com/maps/documentation/tile/streetview;
  Static en EER: https://developers.google.com/maps/comms/eea/street-view-static
- Photorealistic 3D Tiles op fietshoogte: https://news.ycombinator.com/item?id=36000631,
  https://smallsf.com/about; iPhone-geheugen:
  https://community.cesium.com/t/ios-memory-crash-with-google-3d-tiles/33037
- Apple Look Around in MapKit JS: https://developer.apple.com/videos/play/wwdc2025/204/,
  https://developer.apple.com/forums/thread/814098,
  https://developer.apple.com/forums/thread/763656
- Mapillary API en licentie: https://www.mapillary.com/developer/api-documentation/,
  https://help.mapillary.com/hc/en-us/articles/115001770409
- Panoramax: https://docs.panoramax.fr/api/dev/STAC_compatibility,
  https://wiki.openstreetmap.org/wiki/Panoramax
- Rouvy: https://support.rouvy.com/hc/en-us/articles/33978637248785-How-to-Record-the-Best-Video-for-ROUVY-Route-Creator,
  https://unity.com/resources/rouvy-indoor-cycling-XR
- FulGaz-bandbreedte: https://feedback.fulgaz.com/articles/360019932531-how-we-deliver-fulgaz-video-content-to-you
- Kinomap: https://support.kinomap.com/hc/en-us/articles/360015042012-How-to-record-a-geolocated-video
- Video op lage snelheid (Univ. Surrey, CVMP 2022):
  https://www.cvssp.org/projects/4d/cycling_vid_cvmp2022/
- playbackRate en WebKit: https://developer.chrome.com/blog/media-updates-in-chrome-63-64,
  https://bugs.webkit.org/show_bug.cgi?id=229413
- YouTube-ontwikkelaarsbeleid: https://developers.google.com/youtube/terms/developer-policies-guide
- GoPro GPMF: https://github.com/gopro/gpmf-parser
- PDOK-luchtfoto: https://www.pdok.nl/-/nu-hoge-resolutie-luchtfoto-2024-bij-pdok;
  3D BAG: https://3dbag.nl/en/download;
  BGT: https://api.pdok.nl/lv/bgt/ogc/v1
- ESA WorldCover: https://zenodo.org/records/7254221;
  Mapterhorn: https://protomaps.com/blog/mapterhorn-terrain/
- Spark 2.0: https://www.worldlabs.ai/blog/spark-2.0;
  Genie 4: https://blog.google/innovation-and-ai/technology/developers-tools/genie-4-in-gemini-api/
- Pseudo-3D-racer: https://codeincomplete.com/articles/javascript-racer;
  Arnis (landgebruik uit OSM en WorldCover):
  https://deepwiki.com/louis-e/arnis/3.4-ground-and-terrain-generation

Gemeten in deze sessie, via npm:

| | Versie | Licentie | Grootte gzip |
|---|---|---|---|
| three.js | r187 (okt 2026) | MIT | 185 KB geminificeerd |
| MapillaryJS | 4.1.2 (nov 2023) | MIT | 264 KB |
| hls.js light | 1.7.5 | Apache-2.0 | 117 KB |
| Spark | 2.4.0 | MIT | 957 KB |

Ter vergelijking: de eigen code van Waaier is ±92 tot 104 KB gzip.
