# Privacy statement: an example for who hosts Waaier

An example, in Dutch and English, for whoever runs a Waaier server. Fill in
what is in [brackets], leave out what your server does not offer, say what
your reverse proxy keeps, and put it where your riders find it. It
describes Waaier as it is in this repository ([the server](server.md)); it is
not legal advice.

## Nederlands

**Wie.** [Naam] beheert Waaier op [waaier.example.org]. Vragen:
[e-mailadres].

**Geen account.** Je maakt geen account. Je naam, gewicht, FTP, hartslag,
instellingen en ritten staan in je browser, op je eigen toestel, en je
wist ze met de sitegegevens van je browser. [Biedt deze server een app aan:]
In de app staan ze in de app; je wist ze door hem te verwijderen, en alleen
rijden doet hij zonder deze server. Wat ervan je toestel verlaat,
staat hieronder. [Als deze server het spellog bijhoudt:] Van elke
groepsrit, en van een rit alleen die je bewaart, zijn dat het begin en het
eind, het plan in het kort (de route, de naam van de training, met welke
groep je groep meereed) en de afstand, met je naam, je IP-adres en je
browser.

**De server** bewaart niets op schijf, behalve kaartstukjes (bij De kaart
en De 3D-wereld van je eigen route), die 3D-werelden
en het spellog hieronder als hij dat bijhoudt, en houdt geen toegangslog
bij. Een groep bestaat alleen in zijn geheugen: een lege groep sluit na 15
minuten, een plek blijft 30 minuten. Om misbruik te beperken telt hij, ook
alleen in zijn geheugen, per IP-adres de verbindingen, de groepen die het
opende en de ritten die het verstuurt, zolang die er zijn, verkeerde codes
en vragen aan een Endurain 10 minuten lang, vragen aan Strava en
intervals.icu 2 minuten lang, de ritten alleen die het meldde of probeerde
te melden een uur lang, ook per netwerk (de eerste drie getallen van een
IPv4-adres, van een IPv6-adres het eerste deel, zijn /48), de
kaartstukjes die het liet halen 6 minuten lang, en de werelden die het
liet maken een uur lang. [Onze reverse proxy bewaart IP-adressen en
bezochte adressen [zo lang] / bewaart niets.] Je browser stuurt een
willekeurig nummer mee,
zodat je bij terugkomst je plek en je rol (host, coach) terugkrijgt en wie
uit de groep is gezet er niet meer in komt; de groep houdt het vast zolang
hij bestaat, de anderen zien het niet.

**Je groep** ziet je naam, je FTP (en of die geschat is), je maximale
hartslag als je die zelf gaf, je drempelhartslag, je kleur en hoe je renner
eruitziet en wat hij draagt, en tijdens de rit je vermogen,
trapfrequentie, hartslag, snelheid, waar je rijdt en in een wedstrijd je
tijden. Niet je gewicht en je leeftijd. Een geschatte FTP komt uit je
gewicht en niveau, een geschatte maximale hartslag uit je leeftijd, en uit
het precieze getal zijn die terug te rekenen: daarom is een geschatte FTP
afgerond op 25 W, en krijgt de groep een geschatte maximale hartslag niet
(de coach ziet je hartslag dan alleen in slagen per minuut). Je rijdt zelf ook met die afgeronde FTP, dus
je doel in een workout, de watts van je trainer op ERG en je zones na de
rit zeggen niet meer. Wel kan wie meekijkt, in een workout met een plafond
voor je hartslag op ERG, aan het moment waarop je watts zakken ongeveer je
geschatte maximum zien. En in een rit op echte watts (een wedstrijd, of niet
op FTP %-niveau) kunnen de anderen je gewicht uitrekenen uit je vermogen
en je snelheid. Iedereen in de groep
ziet de route, ook een eigen GPX-bestand; hun ritten bewaren de GPX van een
ander wel zonder plaatsen en zonder zijn naam, zodat hij met hun rit nergens
heen gaat.

**Het spellog** [als deze server het bijhoudt, met `-games`; laat dit anders
weg, en zeg dan bij De server dat hij niets anders dan kaartstukjes op
schijf bewaart. Met `-games ""` houdt hij niets bij]. Van elke rit in een
groep schrijft de server op wie meereed, wanneer en hoe ver: je naam in de
groep, je IP-adres (van een IPv6-adres het eerste deel, je /64), je browser
(zijn User-Agent), het plan in het kort (rit of training, de route en haar
naam, de naam van de training, met welke groep je groep meereed) en hoeveel
meter je reed. Van een rit alleen stuurt de app aan het eind je naam, het
plan in het kort, hoe lang geleden de rit begon en hoeveel meter je reed; de
server zet dat erin, met je IP-adres en je browser. Een rit alleen die je
bij het stoppen verwijdert, of die te kort is om te bewaren, gaat er niet
heen; verwijder je hem later bij Mijn ritten, dan blijft hij in het spellog.
Van een eigen GPX-route staat er alleen dat het een eigen route is, en van
een eigen training, ook een uit intervals.icu, alleen dat het een eigen
training is: niet hun naam. Je hartslag, vermogen, snelheid, trapfrequentie,
gewicht, leeftijd en FTP staan er nooit in; wel volgt je gemiddelde snelheid
uit het begin, het eind en de afstand van een rit. Wie alleen meekijkt of
coacht zonder fiets en een tweede scherm staan er niet in. Het blijft twaalf
maanden en gaat dan weg. [Naam] gebruikt het voor [een overzicht van de
ritten en om misbruik te zien]. In de hulp van de app, onder Wat gaat
waarheen, staat of deze server het bijhoudt.

**Na de rit** stuurt je telefoon de groep een paar getallen van je rit: tijd,
afstand, je vermogen als deel van je FTP, hartslag, tijd op doel en de tijd
in elke zone; je watts laat de app alleen zien aan wie de training leidt.
De server houdt ze in zijn geheugen tot de volgende rit begint. Wie
meekijkt zonder fiets, stuurt niets, en wie de rit bij het stoppen
verwijdert ook niet.

**Een open rit** kiest de host of de coach: dan ziet iedereen op deze server
de groep, met de naam van de host, de route en de training, en kan hij
zonder code meedoen. **Een club** sluit niet als hij leeg is, maar slaapt:
zijn naam, plan, route, vaste tijd en wie er host en coach zijn (dat
willekeurige nummer) blijven in het geheugen van de server, tot die opnieuw
start of er acht weken niemand kwam (acht dagen, als er nog nooit gereden
werd). Van wie hem in de app een naam gaf, houdt hij zolang alleen het
netwerk bij (de eerste drie getallen van een IPv4-adres, van een IPv6-adres
het eerste deel, zijn /48), niet het adres.

**Bellen** is een keuze. Geluid en beeld gaan versleuteld (DTLS-SRTP)
rechtstreeks van toestel naar toestel; de anderen in het gesprek zien daarbij
je IP-adres. De STUN-server [stun.example.org] ziet je IP-adres, om de weg te
vinden. Lukt een directe verbinding niet, dan gaat het gesprek versleuteld
via onze TURN-server [turn.example.org]: die ziet je IP-adres en hoeveel je
verstuurt, niet wat. De server geeft de beschrijvingen van het gesprek door;
vergelijk je de veiligheidscode in de groep, dan weet je dat niemand
meekijkt, ook wij niet.

**De geluiden** van je rit maakt je browser zelf. De stem, als je die
aanzet, is er een van je eigen toestel: wat hij zegt gaat nergens heen.

**De kaart** onder je rit, bij de uitslag, onder een route die je
bekijkt, en in de hoek tijdens het rijden als je die kiest, is [CyclOSM, de fietskaart van OpenStreetMap]. Je browser haalt
hem bij onze server; die vraagt [tile-cyclosm.openstreetmap.fr] om de
kaartstukjes van waar je reed of de route gaat, zonder je IP-adres en
zonder wie je bent, en bewaart ze vier weken op schijf, zonder wie ze
vroeg.

**De 3D-wereld van je eigen route** (een proef) [als deze server het
aanbiedt; laat dit anders weg]. Vraag je de 3D-wereld rond een eigen
GPX-route, dan stuurt je browser de punten en de naam van de route naar
onze server, die de wereld maakt uit de kaartgegevens van dat gebied
(Overture Maps) en de hoogtes. Die vraagt hij bij Amazon S3 (in de VS),
zonder je IP-adres en zonder wie je bent: Amazon ziet welk gebied, niet van
wie. De server bewaart de wereld, waaraan te zien is waar de route loopt,
maar niet de naam van de route of wie erom vroeg. De wereld heet naar een
vingerafdruk van de punten, die je zonder de route niet raadt: wie dezelfde
route heeft, of die vingerafdruk, krijgt dezelfde wereld, zoals je groep als
jullie haar samen rijden; hun browser vraagt er af en toe naar. Hij
verdwijnt als niemand hem [acht weken] heeft opgehaald, of eerder als de
ruimte op is. De server bewaart ook de kaartgegevens die hij las een tijd
(hooguit 1 GB) en de hoogtekaartjes vier weken, zonder wie ze vroeg.

**Straatfoto’s** zijn een keuze (Straatbeeld, naast 2D en 3D), en nooit bij
een eigen GPX-route. Kies je ze, dan krijgen Mapillary (van Meta) en
Panoramax je IP-adres en de stukken route die je rijdt, onder hun eigen
voorwaarden. Heeft deze server geen Mapillary-token, dan kun je er zelf een
invullen: die blijft op je toestel en gaat alleen naar Mapillary, met elke
vraag om foto’s; Mapillary weet daarmee ook dat jij het bent. Staan
straatfoto’s op de server uit (`STREET_PHOTOS=off`), dan mag de app die twee
niet eens vragen.

**Google Street View** is een keuze. Kies je het, dan ziet Google je route
en je IP-adres, onder de voorwaarden van Google.

Kies je Straatbeeld de eerste keer, dan zegt de app eerst wie wat krijgt;
pas als je het daar aanzet, gaat er iets heen.

**Strava, intervals.icu en Endurain** koppel je zelf, bij Koppelen: Strava
met een Strava-app van jezelf, Endurain op je eigen adres op internet. Een
rit gaat er alleen heen als jij hem verstuurt, of vanzelf na elke rit als je
dat kiest; een rit op de proeftrainer nooit vanzelf. Met zijn naam, en
naar Strava en intervals.icu een paar regels erbij: de route of training, met
hoeveel anderen (niet wie), je plaats in een wedstrijd, je vermogen en TSS,
en of je FTP geschat is. Je sleutels, het ID en geheim van je Strava-app en
het adres van je Endurain staan op je toestel; de server geeft ze door als
het nodig is, bij het koppelen en het versturen, en bewaart ze niet. Ook de
code waarmee Strava terugkomt, gaat meteen door naar je browser. Is
intervals.icu gekoppeld, dan haalt de app daar ook je fietstraining van
vandaag op.

**Een back-up** van je ritten en instellingen maak je zelf, als bestand op je
toestel. Je sleutels gaan er niet in mee, je Mapillary-token ook niet, en ook niet wat je browser in een
groep is: zijn willekeurige nummer, de sleutel van een club waarvan je host
bent, je plek, een tweede scherm. Een ander toestel met een kopie zou daar
dezelfde persoon zijn, met dezelfde rol. Ook niet of je straatfoto’s wilt,
of elke rit vanzelf wilt versturen: dat kies je op elk toestel zelf.

**Geen cookies, geen trackers, geen advertenties.**

**Je rechten.** Houdt deze server het spellog bij, dan staan daarin je
naam, je IP-adres en je browser: vraag [e-mailadres] wat er over jou in
staat, of om het te wissen. Verder bewaart de server niets over je, en is
er bij ons niets in te zien, te verbeteren of te wissen. Wat op je toestel
staat, beheer je zelf. Een klacht kun je indienen bij de Autoriteit
Persoonsgegevens.

## English

**Who.** [Name] runs Waaier at [waaier.example.org]. Questions:
[e-mail address].

**No account.** You make no account. Your name, weight, FTP, heart rate,
settings and rides are in your browser, on your own device, and you delete
them with your browser's site data. [If this server offers an app:] In the
app they are in the app; you delete them by removing it, and riding alone it
does without this server. What of them leaves your device is
below. [If this server keeps the game log:] Of each group ride, and of a
ride alone that you keep, that is its start and end, the plan in short
(the route, the workout's name, which group your group rode along with)
and the distance, with your name, your IP address and your browser.

**The server** writes nothing to disk, but pieces of map (under The map
and The 3D world of your own route), those 3D worlds
and the game log below if it keeps one, and keeps no access log. A group lives
only in its memory: an empty group closes after 15 minutes, a place is kept
for 30 minutes. To limit abuse it counts, also only in its memory, per IP
address the connections, the groups it opened and the rides it is sending,
while they are there, wrong codes and requests to an Endurain for 10
minutes, requests to Strava and intervals.icu for 2 minutes, the rides
alone it reported or tried to for an hour, also per network (the first
three numbers of an IPv4 address, of an IPv6 address the first part, its
/48), the pieces of map it had fetched for 6 minutes, and the worlds it
had made for an hour.
[Our reverse proxy keeps IP addresses and the addresses asked for [for how
long] / keeps nothing.] Your browser sends a random number along, so that
you get your place and your role (host, coach) back when you return, and who
was put out of the group stays out; the group keeps it while it exists, the
others do not see it.

**Your group** sees your name, your FTP (and whether it is estimated), your
maximum heart rate if you gave it, your threshold heart rate, your colour
and how your rider looks and what it wears, and during the ride your power, cadence, heart
rate, speed, where you ride and in a race your times. Not your weight and
age. An estimated FTP comes from your
weight and level, an estimated maximum heart rate from your age, and the
exact number gives those back: so an estimated FTP is rounded to 25 W,
and the group does not get an estimated maximum heart rate (the coach then
sees your heart rate in beats a minute only). You ride by that rounded FTP yourself too, so your target
in a workout, your trainer's watts on ERG and your zones after the ride tell
no more. But in a workout with a ceiling for your heart rate on ERG, who
watches can see roughly your estimated maximum from the moment your watts
drop. And in a ride on real watts (a race, or not on the FTP % level) the
others can work out your weight from your power and your speed. Everyone in the group
sees the route, a GPX file of your own too; their rides keep another's GPX
without its places and without its name, so that it goes nowhere with
their ride.

**The game log** [if this server keeps one, with `-games`; else leave this
out, and say under The server that it writes nothing to disk but pieces of
map. With `-games ""` it keeps nothing]. Of each ride in a group the server
writes down who rode, when and how far: your name in the group, your IP
address (of an IPv6 address the first part, your /64), your browser (its
User-Agent), the plan in short (a ride or a workout, the route and its name,
the workout's name, which group your group rode along with) and how many
metres you rode. Of a ride alone the app sends, at its end, your name, the
plan in short, how long ago the ride started and how many metres you rode;
the server writes that down, with your IP address and your browser. A ride
alone that you delete as you stop, or that is too short to keep, does not go
there; delete it later under My rides, and it stays in the game log. Of your
own GPX route it says only that it is your own route, and of your own
workout, one from intervals.icu too, only that it is your own workout: not
their names. Your heart rate, power, speed, cadence, weight, age and FTP are
never in it; your average speed does follow from a ride's start, end and
distance. Who only watches or coaches without a bike and a second screen are
not in it. It stays twelve months and then goes. [Name] uses it for [an
overview of the rides and to see abuse]. The app's help, under What goes
where, says whether this server keeps one.

**After the ride** your phone sends the group a few numbers of your ride:
time, distance, your power as a share of your FTP, heart rate, time on
target and the time in each zone; the app shows your watts only to who
leads the workout. The server holds them in its memory until the next ride
starts. Who watches without a bike sends none, nor does who deletes the
ride when they stop.

**An open ride** is the host's or the coach's choice: then everyone on this
server sees the group, with the host's name, the route and the workout, and
can join without a code. **A club** does not close when it is empty, but
sleeps: its name, plan, route, weekly time and who its host and coach are
(that random number) stay in the server's memory, until it restarts or
nobody came for eight weeks (eight days, when nobody ever rode in it). Of
who named it in the app, it keeps for that long only the network (the first
three numbers of an IPv4 address, of an IPv6 address the first part, its
/48), not the address.

**Calls** are a choice. Sound and video go encrypted (DTLS-SRTP) straight from
device to device; the others in the call see your IP address. The STUN
server [stun.example.org] sees your IP address, to find the way. Where a
direct connection does not work, the call goes encrypted through our TURN
server [turn.example.org]: it sees your IP address and how much you send, not
what. The server passes on the call's descriptions; compare the safety code
in the group, and you know that nobody listens in, not even us.

**The sounds** of your ride are made by your browser itself. The voice, if
you turn it on, is one of your own device: what it says goes nowhere.

**The map** under your ride, with its results, under a route you look
at, and in the corner while you ride if you choose it, is [CyclOSM, OpenStreetMap's bike map]. Your browser gets it from our
server, which asks [tile-cyclosm.openstreetmap.fr] for the pieces of map of
where you rode or the route goes, without your IP address and without who you are, and keeps them on disk for
four weeks, without who asked.

**The 3D world of your own route** (a trial) [if this server offers it;
else leave this out]. When you load a GPX route of your own, or choose
one you loaded before, your browser sends the route's points and name to
our server, which bakes the 3D world round it from the map data of that
area (Overture Maps) and its heights, and sends back the heights of a route
whose file has none. It asks Amazon S3 (in the US) for them, without your IP
address and without who you are: Amazon sees which area, not whose. The
server keeps the world, which shows where the route goes, but not the
route's name, nor who asked. The world is named after a fingerprint of the
points, which cannot be guessed without the route: anyone who has the same
route, or that fingerprint, gets the same world, as your group does when
you ride it together; their browsers ask for it now and then. It goes when
nobody has fetched it for [eight weeks], or sooner when room runs out. The
server also keeps the map data it read for a while (1 GB at most) and the
pieces of heights for four weeks, without who asked.

**Street photos** are a choice (Street view, beside 2D and 3D), and never on
a GPX route of your own. Chosen, Mapillary (of Meta) and Panoramax get your
IP address and the stretches of road you ride, under their own terms. When
this server has no Mapillary token, you can fill in one of your own: it
stays on your device and goes only to Mapillary, with each question for
photos; with it Mapillary also knows it is you. With street photos off on
the server (`STREET_PHOTOS=off`), the app may not even ask those two.

**Google Street View** is a choice. Chosen, Google sees your route and your
IP address, under Google's terms.

The first time you choose Street view, the app first says who gets what;
only once you switch it on there does anything go to them.

**Strava, intervals.icu and Endurain** you link yourself, under Link
accounts: Strava with a Strava app of your own, Endurain at your own address
on the internet. A ride goes there only when you send it, or by itself after
each ride if you choose so; a ride on the demo trainer never by itself. With
its name, and to Strava and intervals.icu a few lines about it: the route or
workout, with how many others (not who), your place in a race, your power
and TSS, and whether your FTP is estimated. Your keys, the ID and secret of
your Strava app and the address of your Endurain are on your device; the
server passes them on when they are needed, to link and to send, and keeps
them nowhere. The code Strava comes back with goes straight on to your
browser too. With intervals.icu connected, the app also fetches your bike
workout of today there.

**A backup** of your rides and settings you make yourself, as a file on your
device. Your keys do not go in it, nor your Mapillary token, nor what your browser is in a group: its
random number, the key of a club you host, your place, a second screen.
Another device with a copy would be the same person there, with the same
role. Nor whether you want street photos, or each ride sent by itself: you
choose that on each device.

**No cookies, no trackers, no ads.**

**Your rights.** If this server keeps the game log, your name, IP address
and browser are in it: ask [e-mail address] what is in it about you, or to
delete it. Beyond that the server keeps nothing about you, and there is
nothing with us to see, correct or delete. What is on your device is yours
to manage. You can complain to your data protection authority.
