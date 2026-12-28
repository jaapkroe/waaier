// Which country lends its looks to one we have none of (looks.js's LANDS
// and STYLES): the closest with a climate like it. No DOM.

// Of each country (ISO 3166-1): a place in it, whole degrees north and east,
// and its climate, one or two of: O mild and wet all year, C cold winters,
// N the far north, M dry summers, D desert, S hot with a dry season, H green
// highlands in the tropics, R hot and wet. As we know them, not measured; of
// one that lends, of where the photos of its looks are from.
const COUNTRIES = `
AD 43 2 C, AL 41 20 M, AT 47 13 C, AX 60 20 N, BA 44 18 C, BE 51 5 O, BG 43 25 C, BY 54 28 C, CH 47 7 C, CY 35 33 M, CZ 50 16 C, DE 48 8 CO, DK 56 12 O,
EE 59 26 C, ES 40 -4 M, FI 62 26 N, FO 62 -7 NO, FR 46 4 O, GB 54 -2 O, GG 49 -3 O, GI 36 -5 M, GR 39 22 M, HR 45 16 M, HU 47 19 C, IE 53 -8 O, IM 54 -5 O,
IS 65 -19 N, IT 43 12 M, JE 49 -2 O, LI 47 10 C, LT 55 21 C, LU 50 6 O, LV 57 25 C, MC 44 7 M, MD 47 29 C, ME 42 19 M, MK 42 22 CM, MT 36 14 M, NL 52 6 O,
NO 63 8 N, PL 49 20 C, PT 39 -9 M, RO 46 25 C, RS 44 21 C, RU 56 38 C, SE 60 15 N, SI 46 14 C, SJ 78 16 N, SK 49 20 C, SM 44 12 M, UA 49 31 C, VA 42 12 M,
XK 43 21 CM,
AO -12 18 S, BF 12 -2 S, BI -3 30 H, BJ 9 2 HR, BW -22 24 S, CD -3 24 HR, CF 7 21 S, CG -1 15 HR, CI 8 -5 HR, CM 6 12 HR, CV 16 -24 R, DJ 12 43 DS, DZ 36 3 M,
EG 27 31 D, EH 24 -13 D, ER 15 39 S, ET 9 39 HS, GA -1 12 HR, GH 8 -1 HR, GM 13 -15 S, GN 10 -11 HR, GQ 2 10 HR, GW 12 -15 S, KE -1 36 S, KM -12 44 R,
LR 6 -9 HR, LS -30 28 O, LY 27 17 D, MA 32 -6 M, MG -19 47 R, ML 17 -4 DS, MR 20 -10 DS, MU -20 57 R, MW -13 34 S, MZ -18 35 S, NA -22 17 DS, NE 17 8 DS,
NG 9 8 HR, RE -21 55 R, RW -2 30 H, SC -5 55 R, SD 15 30 DS, SH -16 -6 O, SL 8 -12 HR, SN 14 -15 S, SO 5 46 S, SS 7 30 S, ST 0 7 HR, SZ -27 31 OS, TD 15 19 DS,
TG 8 1 HR, TN 35 10 M, TZ -6 35 S, UG 1 32 H, YT -13 45 R, ZA -34 18 MO, ZM -14 28 S, ZW -19 30 S,
AE 24 56 D, AF 34 66 D, AM 40 45 CM, AZ 40 48 CM, BD 24 90 R, BH 26 51 D, BN 5 115 R, BT 27 90 R, CN 25 110 R, GE 42 43 CM, HK 22 114 R, ID -2 118 R, IL 32 35 M,
IN 22 79 R, IQ 33 44 D, IR 32 53 D, JO 31 36 D, JP 35 139 O, KG 41 75 C, KH 13 105 R, KP 40 127 CO, KR 36 128 CO, KW 29 48 D, KZ 48 68 C, LA 18 104 R, LB 34 36 M,
LK 7 81 R, MM 21 96 R, MN 47 104 C, MO 22 114 R, MV 3 73 R, MY 4 102 R, NP 28 84 R, OM 21 57 D, PH 12 122 R, PK 30 70 D, PS 32 35 M, QA 25 51 D, SA 24 45 D,
SG 1 104 R, SY 35 38 M, TH 15 101 R, TJ 39 71 C, TL -9 126 R, TM 39 59 D, TR 39 35 M, TW 24 121 R, UZ 41 64 D, VN 16 108 R, YE 15 48 D,
AG 17 -62 R, AI 18 -63 R, AR -41 -71 C, AW 13 -70 R, BB 13 -60 R, BL 18 -63 R, BM 32 -65 R, BO -17 -65 H, BQ 12 -68 R, BR -23 -43 R, BS 24 -76 R, BZ 17 -89 HR,
CA 46 -74 C, CL -33 -70 M, CO 5 -74 H, CR 10 -84 HR, CU 22 -79 R, CW 12 -69 R, DM 15 -61 R, DO 19 -70 R, EC -1 -78 H, FK -52 -59 CO, GD 12 -62 R, GF 4 -53 R,
GL 64 -51 N, GP 16 -62 R, GT 15 -91 H, GY 5 -59 R, HN 15 -87 HR, HT 19 -72 R, JM 18 -77 R, KN 17 -63 R, KY 19 -81 R, LC 14 -61 R, MF 18 -63 R, MQ 15 -61 R,
MS 17 -62 R, MX 19 -99 H, NI 13 -85 HR, PA 9 -80 HR, PE -13 -72 H, PM 47 -56 C, PR 18 -66 R, PY -23 -58 R, SR 4 -56 R, SV 14 -89 H, SX 18 -63 R, TC 22 -72 R,
TT 10 -61 R, US 38 -122 M, UY -33 -56 R, VC 13 -61 R, VE 8 -66 R, VG 18 -65 R, VI 18 -65 R,
AS -14 -171 R, AU -35 139 M, CK -21 -160 R, FJ -18 178 R, FM 7 158 R, GU 13 145 R, KI 1 173 R, MH 7 171 R, MP 15 146 R, NC -22 166 R, NF -29 168 R, NR -1 167 R,
NU -19 -170 R, NZ -38 176 O, PF -17 -152 R, PG -6 145 R, PN -25 -130 R, PW 7 134 R, SB -9 160 R, TK -9 -172 R, TO -21 -175 R, TV -8 179 R, UM 19 167 R,
VU -16 167 R, WF -13 -176 R, WS -14 -172 R`;
const RAD = Math.PI / 180;
export const PLACES = new Map(COUNTRIES.trim().split(/,\s*/).map(c => { const [code, lat, lon, of] = c.split(' '); return [code, { lat: +lat, lon: +lon, of }]; }));

// Of these countries the closest to `land` that has a climate of its own, as the crow flies; '' for a country not known.
export function closest(land, among) {
  const a = PLACES.get(land);
  let best = '', most = -Infinity;
  for (const code of a ? among : []) {
    const b = PLACES.get(code);
    if (!b || ![...a.of].some(c => b.of.includes(c))) continue;
    // The cosine of the angle between them: the larger, the closer.
    const near = Math.sin(a.lat * RAD) * Math.sin(b.lat * RAD) + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((a.lon - b.lon) * RAD);
    if (near > most) { most = near; best = code; }
  }
  return best;
}

// Where one keeps left: a law, which no neighbour lends.
export const LEFT = new Set(('CY GB GG IE IM JE MT BW KE LS MU MW MZ NA SC SH SZ TZ UG ZA ZM ZW BD BN BT HK ID IN JP LK MO MV MY NP PK SG TH TL '
  + 'AG AI BB BM BS DM FK GD GY JM KN KY LC MS SR TC TT VC VG VI AU CK FJ KI NF NR NU NZ PG PN SB TK TO TV WS').split(' '));
