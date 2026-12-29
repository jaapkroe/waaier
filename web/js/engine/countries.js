// What looks.js has to know of each country (ISO 3166-1) besides the rules of its
// own roads: whose rules those are like, what one speaks and on which side one keeps.
// As we know them, not looked up one by one. No DOM.

// { b: 'a c' } → { a: b, c: b }.
export const of = groups => Object.fromEntries(Object.entries(groups).flatMap(([to, list]) => list.split(' ').map(land => [land, to])));

// The country of LANDS that marks its roads as one without an entry there does: a neighbour, or who built them.
export const LIKE = of({
  FR: 'MC BF BI BJ CD CF CG CI CM DJ GA GF GN GP KM MG ML MQ MR NE PM RE SN TD TG YT BL MF', ES: 'AD GI GQ', IT: 'SM VA MT', PT: 'AO CV GW MZ ST', CH: 'LI',
  GB: 'GG IM JE FK SC SH', DK: 'FO GL', NO: 'SJ', SE: 'AX', LT: 'LV', FI: 'EE', RU: 'BY KZ KG TJ TM UZ MN AM AZ', RO: 'MD', GR: 'CY AL', HR: 'BA RS MK XK', TR: 'GE',
  MA: 'DZ TN EH', EG: 'LY SD', SA: 'BH IQ KW QA SY YE LB', AE: 'OM JO', KE: 'UG SS SO', ER: 'ET', IL: 'PS', ZA: 'BW LS NA SZ ZM ZW', GH: 'GM LR NG SL TZ MW',
  IN: 'BD BT NP PK LK', TH: 'KH LA MM', MY: 'BN', CN: 'KP', HK: 'MO', ID: 'TL MV', IR: 'AF',
  CO: 'EC PA VE', GT: 'BZ CR HN NI SV', BR: 'GY PY SR UY', PE: 'BO', CW: 'AW BQ SX', US: 'PR VI', JM: 'AG AI BB BM BS CU DM DO GD HT KN KY LC MS TC TT VC VG',
  AU: 'NF PG NR', NZ: 'CK NU PN TK', MP: 'AS FM GU MH PW UM', PF: 'WF', FJ: 'KI SB TO TV VU WS',
});

// What is spoken on its shops (looks.js's WORDS), where not English.
export const SPOKEN = of({
  nl: 'NL BE SR', fr: 'FR CH CA MU MC LU BF BI BJ CD CF CG CI CM DJ DZ GA GF GN GP HT KM MA MG ML MQ NC NE PF PM RE SN TD TG TN WF YT BL MF', de: 'DE AT LI', it: 'IT SM VA',
  sl: 'SI', es: 'ES AD AR BO CL CO CR CU DO EC GQ GT HN MX NI PA PE PR PY SV UY VE', pt: 'BR', lu: 'PT AO CV GW MZ ST', rw: 'RW',
});

// Where one keeps left: a law, which no neighbour lends.
export const LEFT = new Set(('CY GB GG IE IM JE MT BW KE LS MU MW MZ NA SC SH SZ TZ UG ZA ZM ZW BD BN BT HK ID IN JP LK MO MV MY NP PK SG TH TL '
  + 'AG AI BB BM BS DM FK GD GY JM KN KY LC MS SR TC TT VC VG VI AU CK FJ KI NF NR NU NZ PG PN SB TK TO TV WS').split(' '));
