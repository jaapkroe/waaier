# Privacy statement: an example for who hosts Indoor Tourist

For whoever runs an Indoor Tourist server, in Dutch and in English. Fill in what is in
[brackets], leave out what your server does not offer, say what your reverse
proxy keeps, and put it where your riders find it. It describes Indoor Tourist as it is
in this repository ([the server](server.md)). It is not legal advice.

## Nederlands

[Naam] beheert Indoor Tourist op [indoor-tourist.example.org]. Vragen? [e-mailadres].

### In het kort

Er zijn geen accounts, geen cookies, geen trackers en geen advertenties. Je
naam, gewicht, FTP, hartslag, favoriete routes, instellingen en ritten staan op je
eigen toestel.
Je wist ze met de sitegegevens van je browser [of door de app te verwijderen].
Wat er van je toestel af gaat, staat hieronder. In de app staat het ook, bij
Hulp, onder Wie ziet wat.

### De server

Je groep staat alleen in het geheugen van de server. Een lege groep sluit na 15
minuten, en als je wegvalt blijft je plek 30 minuten vrij. Je browser stuurt een
willekeurig nummer mee. Daaraan herkent de groep je als je terugkomt: je krijgt
je plek en je rol (host, coach) terug, en wie eruit is gezet blijft eruit. De
anderen zien dat nummer niet, en het verdwijnt met de groep. [Houdt de server het
spellog bij: daarin staat een code, berekend uit dat nummer.] Zolang de groep er
is, onthoudt de server ook wie wie blokkeerde [en de laatste tien berichten die
ieder typte, voor een melding].

[Stopt de server terwijl jullie in een groep zitten, dan zet hij de groep in een
bestand, zodat je na de herstart verder rijdt: het plan en de route, en van elke
rijder de naam, de plek met haar sleutel, de FTP, hoe je rijder eruitziet, de
tijden van de rit, een code, berekend uit dat nummer, en wie wie blokkeerde. Er
staat geen adres of hartslag in. Zodra de server weer start, leest hij het en
gooit hij het weg.]

Op schijf bewaart de server alleen stukjes kaart, 3D-werelden, de clubs
(hieronder) [en het spellog].
Een toegangslog houdt hij niet bij. [Onze reverse proxy bewaart IP-adressen en
bezochte adressen [zo lang] / bewaart niets.]

Tegen misbruik telt de server per IP-adres wat er gebeurt, ook alleen in zijn
geheugen:

- verbindingen, groepen die je opende en ritten die je verstuurt: zolang ze er
  zijn;
- verkeerde codes en vragen aan een Endurain: 10 minuten;
- vragen aan Strava en intervals.icu: 2 minuten;
- stukjes kaart: 6 minuten;
- 3D-werelden: een uur;
- ritten alleen: een uur, ook per netwerk (de eerste drie getallen van een
  IPv4-adres, van een IPv6-adres de /48).

### Je groep

Je groep ziet je naam, je kleur, je renner en wat hij draagt, je FTP (en of die
geschat is), je drempelhartslag, en je maximale hartslag als je die zelf
invulde. Tijdens de rit ook je vermogen, trapfrequentie, hartslag, snelheid,
waar je rijdt, en je tijden.

Zet je *Mijn gewone hartslag delen* aan bij Instellingen, dan rekent je toestel
uit je laatste twintig ritten één getal uit: hoe snel je hart klopt
rond je FTP. De groep krijgt dat getal, zodat de coach ziet of hetzelfde
vermogen je vandaag meer kost dan anders. Je ritten zelf blijven op je toestel.
Het staat uit tot je het aanzet, en de server bewaart het alleen in het geheugen.

Je gewicht krijgt de groep niet, en naar je leeftijd vraagt de app niet. Een geschatte FTP komt
uit je laatste ritten, of anders uit je gewicht en je niveau, en dan afgerond op 25 W. Een geschatte maximale
hartslag blijft op je toestel. Stel je eigen zones in, dan krijgt de groep die wel. Je rijdt zelf ook
met de afgeronde FTP, zodat je doelen en je zones niet meer verraden.

Twee dingen kan een slimme meekijker toch uitrekenen:

- je gewicht, uit je vermogen en je snelheid, in een rit op echte watts (een
  wedstrijd, of elke rit die niet op FTP %-niveau gaat);
- ongeveer je geschatte maximale hartslag, in een training op ERG met een
  plafond voor je hartslag, aan het moment waarop je watts zakken.

De hele groep ziet de route, ook een eigen bestand. In hun ritten wordt die
bewaard zonder de plaatsen en zonder de naam.

Na de rit stuurt je telefoon de groep een paar getallen: tijd, afstand, je
vermogen als deel van je FTP, hartslag, tijd op doel en tijd in elke zone. Je
watts laat de app alleen zien aan wie de training leidt. De server houdt ze vast
tot de volgende rit begint. Wie meekijkt zonder fiets stuurt niets, en wie de
rit bij het stoppen verwijdert ook niet.

Het toestel van wie de training leidt houdt tijdens de rit per seconde je
vermogen, trapfrequentie en hartslag bij, voor de grafieken en tabellen van het
coachscherm. Daaruit schat het ook wat je nog over hebt (stamina) en of je hart
sneller klopt dan bij je watts te verwachten is. Dat staat alleen in het geheugen van de app, tot de volgende rit
begint of de app dichtgaat. Wie leidt kan er een bestand van bewaren met
gemiddelden, ook per interval. Naar de server gaat er niets van.

### Een open rit en een club

De host of de coach kan de rit open zetten. Dan ziet iedereen op deze server de
groep, met de naam van de host, de route en de training, en kan iedereen zonder
code meedoen.

Een club slaapt als hij leeg is. Hij blijft tot er acht weken niemand kwam (acht
dagen, als er nog nooit gereden werd). Zijn naam, code, plan, route en vaste tijd
staan zolang ook in een klein bestand op de server, met of er gereden werd en
wanneer de laatste wegging, zodat de link na een herstart blijft werken. Er staat
niet in wie er reed, en geen naam of adres van een rijder. Van de host en de
coach staat er alleen een code in, berekend uit dat willekeurige nummer van hun
browser. Een eigen route staat er wel in, met waar hij begint. [Bewaart jouw
server de clubs niet, zonder `CLUBS_FILE`? Schrijf dan: dat alles blijft in het
geheugen, tot de server opnieuw start.]

Alleen in zijn geheugen houdt de server bij vanaf welk netwerk een club zijn naam
kreeg (de eerste drie getallen van een IPv4-adres, van een IPv6-adres de /48),
niet het adres.

### De groepspas

[Alleen met `HOST_PASS=on`.] Wie een groep wil laten rijden, koopt een pas bij de
App Store of Google Play. De betaling regelt die winkel, onder zijn eigen
voorwaarden; wij krijgen je naam, adres en rekening niet. Je telefoon stuurt het
bewijs van de winkel naar de server. Die kijkt of het echt is en onthoudt alleen
tot wanneer jouw groep mag rijden, niet wie betaalde. Het bewijs zelf, met het
nummer van je bestelling, bewaart hij niet.

### Het spellog

[Als deze server het bijhoudt, met `-games`. Zo niet, laat dit dan weg.]

De server schrijft op wie er reed, wanneer en hoe ver. Dat geldt voor elke rit
in een groep, en voor elke rit alleen die je bewaart. Er staat in:

- je naam in de groep, je IP-adres (van een IPv6-adres de /64) en je browser
  (zijn User-Agent), en een code, berekend uit het willekeurige nummer van je
  browser;
- het plan in het kort: rit, training of verkennen, de route, de naam van de
  training, en met welke groep je groep meereed;
- het begin, het eind en hoeveel meter je reed.

Je hartslag, vermogen, snelheid, trapfrequentie, gewicht, leeftijd en FTP staan
er nooit in. Je gemiddelde snelheid volgt wel uit de tijd en de afstand. Van een
eigen route of training staat er alleen dat het een eigen is, niet de naam, en
van een eigen startplek bij het verkennen niet waar die is. Wie alleen meekijkt
of coacht staat er niet in.

Blokkeer of meld je een renner, dan komt dat er ook in, met van jullie allebei
de naam, het IP-adres, de browser en die code, ook als je alleen meekijkt. Bij
een melding staat erbij waarom, wat je erbij schreef en de laatste tien
berichten die de ander typte. [Naam] leest de meldingen en kan iemand weren. De
code of het IP-adres van wie geweerd is, staat in een bestand op de server tot de
wering is opgeheven.

Verwijder je een rit alleen bij het stoppen, of is hij te kort om te bewaren,
dan gaat hij er niet heen. Verwijder je hem later bij Mijn ritten, dan blijft
hij in het spellog staan.

Het blijft twaalf maanden en gaat dan weg. [Naam] gebruikt het voor [een
overzicht van de ritten en om misbruik te zien].

### Bellen

Bellen is een keuze. Geluid en beeld gaan versleuteld (DTLS-SRTP) rechtstreeks
van toestel naar toestel. De anderen in het gesprek zien daarbij je IP-adres, en
de STUN-server [stun.example.org] ook. Lukt een directe verbinding niet, dan
gaat het gesprek versleuteld via onze TURN-server [turn.example.org]. Die ziet
je IP-adres en hoeveel je verstuurt, niet wat. Vergelijk je in de groep de
veiligheidscode, dan weet je dat niemand meekijkt, ook wij niet.

De stem die je tijdens de rit hoort, als je die aanzet, is er een van je eigen
toestel. Wat hij zegt gaat nergens heen.

### De kaart

De kaart onder een rit of een route is [die van OpenStreetMap]. Onze server
haalt de stukjes bij [tile.openstreetmap.org]: alleen van waar je reed, waar de
route gaat, waar je de kaart heen sleept of waar je een startplek zoekt, zonder
je IP-adres en zonder wie je bent. Hij bewaart ze vier weken, zonder wie ze
vroeg.

### De 3D-wereld van je eigen route

[Als deze server het aanbiedt. Zo niet, laat dit dan weg.]

Open je een eigen route, een GPX- of FIT-bestand, dan stuurt je browser de
punten en de naam naar onze server. Die maakt er een 3D-wereld van uit de
kaartgegevens van dat gebied (Overture Maps, ESA WorldCover) en de hoogtes, en stuurt je de
hoogtes als je bestand er geen heeft. De kaartgegevens vraagt hij bij Amazon S3 (in de VS en Duitsland), de hoogtes bij
Mapterhorn (via Cloudflare). Die zien welk gebied, niet van wie.

De server bewaart de wereld, en daaraan is te zien waar de route loopt. De naam
van de route en wie erom vroeg bewaart hij niet. De wereld heet naar een
vingerafdruk van de punten. Wie dezelfde route heeft krijgt dezelfde wereld,
zoals je groep, en wie hem niet heeft kan haar niet raden. Hij verdwijnt als
niemand hem [acht weken] ophaalde, of eerder als de ruimte op is. De
kaartgegevens die de server las, bewaart hij een tijd (hooguit 1 GB) en de
hoogtes vier weken, zonder wie ze vroeg.

### Verkennen

[Als deze server het aanbiedt. Zo niet, laat dit dan weg.]

Verken je, dan vraagt je browser onze server vanaf het begin om het land binnen
3 km van je dat niet in de 3D-wereld van de route zit, steeds een vierkant van 4
km. Begin je op een eigen plek op de kaart, dan vraagt hij zodra je die kiest om
een vierkant eromheen; de plek zelf blijft op je toestel. In een groep krijgt
iedereen die plek te zien, als plan van de rit, en de server bewaart haar zolang
de groep of de club er is. De server maakt daar op dezelfde manier een 3D-wereld van. Hij krijgt dus te zien waar je verkent, en
Amazon en Mapterhorn zien welk gebied, niet van wie.

De server bewaart het vierkant voor iedereen die daar verkent, zonder wie erom
vroeg. Het verdwijnt zoals de wereld van een eigen route.

### Straatbeeld

Straatbeeld is een keuze, en Mapillary en Panoramax tonen nooit foto's bij een
eigen GPX-route. De eerste keer zegt de app wie wat krijgt, en pas als je het
dan aanzet gaat er iets heen.

- **Mapillary** (van Meta) en **Panoramax** krijgen je IP-adres en de stukken
  route die je rijdt, onder hun eigen voorwaarden. Heeft deze server geen
  Mapillary-token, dan kun je er zelf een invullen. Dat blijft op je toestel en
  gaat alleen naar Mapillary. Mapillary weet dan ook dat jij het bent.
- [**Google** ziet je route en je IP-adres, onder de voorwaarden van Google.]

[Met `STREET_PHOTOS=off` kan de app Mapillary en Panoramax niets vragen. Google is er alleen met een `GOOGLE_MAPS_KEY`.]

### Strava, intervals.icu en Endurain

Die koppel je zelf: Strava met een Strava-app van jezelf, Endurain op je eigen
adres op internet. Een rit gaat er alleen heen als jij hem verstuurt, of vanzelf
als je dat aanzet. Een rit op de proeftrainer gaat nooit vanzelf.

Mee gaat de naam van de rit, en naar Strava en intervals.icu ook een paar
regels: de route of training, met hoeveel anderen je reed (niet wie), je plaats
in een wedstrijd, je vermogen en TSS, en of je FTP geschat is. Is intervals.icu
gekoppeld, dan haalt de app daar je fietstraining van vandaag op.

Je sleutels, het ID en geheim van je Strava-app en het adres van je Endurain
staan op je toestel. De server geeft ze door als dat nodig is en bewaart ze
niet. De code waarmee Strava terugkomt, gaat meteen door naar je browser.

### Een back-up

Die maak je zelf, als bestand op je toestel. Je sleutels en je Mapillary-token
gaan er niet in mee. Ook niet wat je in een groep bent (dat willekeurige nummer,
je plek, de sleutel van een club, een tweede scherm), want anders zou een ander
toestel dezelfde persoon zijn. Of je straatfoto's wilt, en of een rit vanzelf
verstuurd wordt, kies je op elk toestel opnieuw.

### Je rechten

[Houdt deze server het spellog bij:] Vraag [e-mailadres] wat er in het spellog over je staat, of om het te wissen.
Verder bewaart de server niets over je, en is er bij ons niets in te zien, te
verbeteren of te wissen. Wat op je toestel staat, beheer je zelf. Een klacht kun
je indienen bij de Autoriteit Persoonsgegevens.

## English

[Name] runs Indoor Tourist at [indoor-tourist.example.org]. Questions? [e-mail address].

### In short

There are no accounts, no cookies, no trackers and no ads. Your name, weight,
FTP, heart rate, favourite routes, settings and rides are on your own device. You delete them with
your browser's site data [or by removing the app]. What leaves your device is
below. The app says it too, in Help, under Who sees what.

### The server

Your group is only in the server's memory. An empty group closes after 15
minutes, and when you drop out your place waits for 30. Your browser sends a
random number along. By that the group knows you when you come back: you get
your place and your role (host, coach) back, and whoever was put out stays out.
The others do not see that number, and it goes when the group goes. [If the
server keeps the game log: that has a code, worked out from that number.] While
the group is there the server also remembers who blocked whom [and the last ten
messages each one typed, for a report].

[If the server stops while you are in a group, it puts the group in a file, so
that you ride on after the restart: the plan and the route, and of each rider
the name, the place with its key, the FTP, how your rider looks, the times of
the ride, a code worked out from that number, and who blocked whom. It has no
address or heart rate. As soon as the server starts again, it reads the file and
throws it away.]

On disk the server keeps only pieces of map, 3D worlds, the clubs (below) [and
the game log]. It
keeps no access log. [Our reverse proxy keeps IP addresses and the addresses
asked for [for how long] / keeps nothing.]

Against abuse the server counts per IP address what happens, also only in its
memory:

- connections, groups you opened and rides you are sending: while they are
  there;
- wrong codes and requests to an Endurain: 10 minutes;
- requests to Strava and intervals.icu: 2 minutes;
- pieces of map: 6 minutes;
- 3D worlds: an hour;
- rides alone: an hour, also per network (the first three numbers of an IPv4
  address, the /48 of an IPv6 address).

### Your group

Your group sees your name, your colour, your rider and what it wears, your FTP
(and whether it is estimated), your threshold heart rate, and your maximum heart
rate if you filled it in. During the ride also your power, cadence, heart rate,
speed, where you ride, and your times.

Turn on *Share my usual heart rate* in Settings, and your device works out one
number from your last twenty rides: how fast your heart beats around
your FTP. The group gets that number, so that the coach sees whether the same
power costs you more today than usual. The rides themselves stay on your device.
It is off until you turn it on, and the server keeps it in memory only.

The group does not get your weight, and the app does not ask your age. An estimated FTP comes
from your last rides, or else from your weight and your level, and is then rounded to 25 W. An estimated maximum heart
rate stays on your device. Zones of your own, if you set them, do go to the group. You ride by that rounded
FTP yourself too, so that your targets and your zones give nothing more away.

Two things a clever onlooker can still work out:

- your weight, from your power and your speed, in a ride on real watts (a race,
  or any ride that is not on the FTP % level);
- roughly your estimated maximum heart rate, in a workout with a ceiling for your
  heart rate, from the moment your target drops: whoever leads sees that.

The whole group sees the route, a file of your own too. In their rides it is
kept without its places and without its name.

After the ride your phone sends the group a few numbers: time, distance, your
power as a share of your FTP, heart rate, time on target and time in each zone.
The app shows your watts only to whoever leads the workout. The server holds
them until the next ride starts. Who watches without a bike sends nothing, nor
does who deletes the ride as they stop.

During the ride the device of whoever leads the workout keeps your power,
cadence and heart rate second by second, for the graphs and tables of the
coach's screen. From those it also estimates what you have left (stamina) and
whether your heart beats faster than your watts would suggest. That is only in the app's memory, until the next ride starts or
the app closes. Whoever leads can save a file of it with averages, also of each
interval. Nothing of it goes to the server.

### An open ride and a club

The host or the coach can open the ride. Then everyone on this server sees the
group, with the host's name, the route and the workout, and can join without a
code.

A club sleeps when it is empty. It stays until nobody came for eight weeks (eight
days, when nobody ever rode in it). For that long its name, code, plan, route and
weekly time are also in a small file on the server, with whether anyone rode and
when the last one left, so that the link keeps working after a restart. It does
not say who rode, and has no name or address of a rider. Of the host and the
coach it has only a code, worked out from that random number of their browser. A
route of your own is in it, with where it starts. [Does your server not keep the
clubs, without `CLUBS_FILE`? Then write: all that stays in its memory, until the
server restarts.]

Only in its memory the server keeps from which network a club got its name (the
first three numbers of an IPv4 address, the /48 of an IPv6 address), not the
address.

### The group pass

[Only with `HOST_PASS=on`.] Who wants a group to ride buys a pass at the App Store
or Google Play. That store handles the payment, under its own terms; we do not get
your name, address or account. Your phone sends the store's proof to the server.
It checks that the proof is real and remembers only until when your group may
ride, not who paid. The proof itself, with the number of your order, it does not
keep.

### The game log

[If this server keeps one, with `-games`. If not, leave this out.]

The server writes down who rode, when and how far. That goes for each ride in a
group, and for each ride alone that you keep. It has:

- your name in the group, your IP address (of an IPv6 address the /64) and your
  browser (its User-Agent), and a code, worked out from the random number of
  your browser;
- the plan in short: a ride, a workout or exploring, the route, the workout's
  name, and which group your group rode along with;
- the start, the end and how many metres you rode.

Your heart rate, power, speed, cadence, weight, age and FTP are never in it.
Your average speed does follow from the time and the distance. Of a route or
workout of your own it says only that it is your own, not its name, and of a
place of your own where you started exploring not where it is. Who only watches
or coaches is not in it.

If you block or report a rider, that goes in too, with the name, the IP address,
the browser and that code of both of you, also when you only watch. A report has
why, what you wrote with it and the last ten messages the other typed. [Name]
reads the reports and can ban someone. The code or IP address of who is banned
is in a file on the server until the ban is lifted.

A ride alone that you delete as you stop, or that is too short to keep, does not
go there. Delete it later under My rides, and it stays in the game log.

It stays twelve months and then goes. [Name] uses it for [an overview of the
rides and to see abuse].

### Calls

A call is a choice. Sound and video go encrypted (DTLS-SRTP) straight from
device to device. The others in the call see your IP address, and so does the
STUN server [stun.example.org]. When a direct connection does not work, the call
goes encrypted through our TURN server [turn.example.org]. It sees your IP
address and how much you send, not what. Compare the safety code in the group,
and you know that nobody listens in, not even us.

The voice you hear during the ride, if you turn it on, is one of your own
device. What it says goes nowhere.

### The map

The map under a ride or a route is [OpenStreetMap's]. Our server gets the pieces
from [tile.openstreetmap.org]: only of where you rode, where the route goes,
where you drag the map to or where you look for a start, without your IP address
and without who you are. It keeps them for four weeks, without who asked.

### The 3D world of your own route

[If this server offers it. If not, leave this out.]

When you open a route of your own, a GPX or FIT file, your browser sends its
points and its name to our server. That makes a 3D world of it from the map data
of that area (Overture Maps, ESA WorldCover) and the heights, and sends you the heights if your file has
none. It asks Amazon S3 (in the US and Germany) for the map data and Mapterhorn (through
Cloudflare) for the heights. They see which area, not whose.

The server keeps the world, and that shows where the route goes. It does not
keep the route's name or who asked. The world is named after a fingerprint of
the points. Whoever has the same route gets the same world, as your group does,
and whoever does not have it cannot guess it. It goes when nobody fetched it for
[eight weeks], or sooner when room runs out. The map data the server read it
keeps for a while (1 GB at most) and the heights for four weeks, without who
asked.

### Exploring

[If this server offers it. If not, leave this out.]

When you explore, or ride on alone past the end of a route, your browser asks
our server from then on for the land within 3 km of you that is not in the 3D
world of the route, a square of 4 km at a time. If you start at a place of your
own, it asks for a square round that as soon as you choose it; the place itself
stays on your device. In a group everyone in it gets to see that place, as the
plan of the ride, and the server keeps it as long as the group or the club is
there. The server makes a 3D world of that in the same way. So it
gets to see where you explore, and Amazon and Mapterhorn see which area, not
whose.

The server keeps the square for everyone who explores there, without who asked.
It goes as the world of a route of your own does.

### Street view

Street view is a choice, and Mapillary and Panoramax never show photos on a GPX
route of your own. The first time, the app says who gets what, and only when you
turn it on there does anything go to them.

- **Mapillary** (of Meta) and **Panoramax** get your IP address and the
  stretches of road you ride, under their own terms. When this server has no
  Mapillary token, you can fill in one of your own. It stays on your device and
  goes only to Mapillary. Mapillary then also knows it is you.
- [**Google** sees your route and your IP address, under Google's terms.]

[With `STREET_PHOTOS=off` the app cannot ask Mapillary and Panoramax anything. Google is only there with a `GOOGLE_MAPS_KEY`.]

### Strava, intervals.icu and Endurain

You link these yourself: Strava with a Strava app of your own, Endurain at your
own address on the internet. A ride goes there only when you send it, or by
itself if you turn that on. A ride on the demo trainer never goes by itself.

Along goes the ride's name, and to Strava and intervals.icu a few lines: the
route or workout, with how many others you rode (not who), your place in a race,
your power and TSS, and whether your FTP is estimated. With intervals.icu
linked, the app fetches your bike workout of today there.

Your keys, the ID and secret of your Strava app and the address of your Endurain
are on your device. The server passes them on when needed and does not keep
them. The code Strava comes back with goes straight on to your browser.

### A backup

You make it yourself, as a file on your device. Your keys and your Mapillary
token do not go in it. Nor does what you are in a group (that random number,
your place, the key of a club, a second screen), or another device would be the
same person. Whether you want street photos, and whether a ride goes somewhere
by itself, you choose anew on each device.

### Your rights

[If this server keeps the game log:] Ask [e-mail address] what the game log has about you, or to delete it. Beyond that the server keeps nothing about you,
and there is nothing with us to see, correct or delete. What is on your device
is yours to manage. In the Netherlands you can complain to the Autoriteit
Persoonsgegevens, elsewhere in the EU to your own data protection authority.
