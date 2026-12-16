// Where a route lies, for the route choice: its country (routes.json's
// "land", ISO 3166-1 alpha-2) and the part of the world that is in; and
// which side of the road one keeps there. No DOM.

// The parts of the world, in the order shown; the two Americas are one.
export const PARTS = ['europe', 'africa', 'asia', 'america', 'oceania'];
const IN = {
  europe: 'AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK',
  africa: 'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG '
    + 'TN TZ UG YT ZA ZM ZW',
  asia: 'AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE',
  america: 'AG AI AR AW BB BL BM BO BQ BR BS BZ CA CL CO CR CU CW DM DO EC FK GD GF GL GP GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PM PR PY SR SV SX TC TT US UY '
    + 'VC VE VG VI',
  oceania: 'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS',
};
const PART = new Map(Object.entries(IN).flatMap(([p, list]) => list.split(' ').map(c => [c, p])));
// The part of the world of a country; one not known counts as Europe's.
export const partOf = land => PART.get(land) || 'europe';

// The countries of our routes that drive on the left; a new route in
// another such country adds it here. There the riders keep left, and the
// posts and signs for them stand there (docs/world3d.md, "Drawing it").
const LEFT = new Set(['AU', 'JP', 'NZ', 'ZA']);
export const keepsLeft = land => LEFT.has(land);

// The country of a route (routes.json has one for each), else the Netherlands.
export const landOf = r => (typeof r?.land === 'string' && /^[A-Z]{2}$/.test(r.land) ? r.land : 'NL');

// The routes by part of the world and country: [{part, lands: [{land,
// routes}]}], the parts in their order and only those with routes; in a part
// the countries with the most routes first, then by name (name(land)); the
// routes in a country as they came.
export function grouped(routes, name = x => x) {
  const parts = new Map();
  for (const r of routes) {
    const land = landOf(r), part = partOf(land);
    if (!parts.has(part)) parts.set(part, new Map());
    const lands = parts.get(part);
    if (!lands.has(land)) lands.set(land, []);
    lands.get(land).push(r);
  }
  return PARTS.filter(p => parts.has(p)).map(part => ({
    part,
    lands: [...parts.get(part)].map(([land, list]) => ({ land, routes: list }))
      .sort((a, b) => b.routes.length - a.routes.length || name(a.land).localeCompare(name(b.land))),
  }));
}
