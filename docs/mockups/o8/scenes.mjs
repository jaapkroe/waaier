// The scenes shoot.mjs takes: name → query for index.html.
const cap = s => 'caption=' + encodeURIComponent(s);
export const SCENES = {
  'alpe-bocht': `route=alpe&d=2270&speed=4&${cap('Mockup O8 · Alpe d’Huez, de bocht in')}`,
  'alpe-bocht-2': `route=alpe&d=2296&speed=4&${cap('Mockup O8 · Alpe d’Huez, 26 m verder: door de bocht')}`,
  'alpe-bocht-nu': `route=alpe&d=2270&now=1&${cap('Nu · Alpe d’Huez, dezelfde plek')}`,
  'alpe-klim': `route=alpe&d=3200&speed=4&${cap('Mockup O8 · Alpe d’Huez, {grade}: de camera kijkt {pitch} omhoog')}`,
  'alpe-klim-vlak': `route=alpe&d=3200&speed=4&pitch=flat&${cap('Ter vergelijking · dezelfde plek, de camera kijkt niet mee omhoog')}`,
  'cauberg-steil': `route=cauberg&d=560&speed=4&${cap('Mockup O8 · Cauberg, {grade}: de camera kijkt {pitch} omhoog')}`,
  'cauberg-steil-vlak': `route=cauberg&d=560&speed=4&pitch=flat&${cap('Ter vergelijking · dezelfde plek, de camera kijkt niet mee omhoog')}`,
  'alpe-hoog': `route=alpe&d=9012&speed=4&${cap('Mockup O8 · Alpe d’Huez op 1.490 m, uitzicht over het dal')}`,
  'alpe-avond': `route=alpe&d=6150&speed=4&light=evening&${cap('Mockup O8 · Alpe d’Huez, avondlicht')}`,
  'posbank-heide': `route=posbank&d=2560&${cap('Mockup O8 · Posbank, over de heide ({grade})')}`,
  'cauberg': `route=cauberg&d=380&speed=5&${cap('Mockup O8 · Cauberg, Valkenburg uit ({grade})')}`,
  'cauberg-nu': `route=cauberg&d=380&now=1&${cap('Nu · Cauberg, dezelfde plek')}`,
  'zeeland-kering': `route=zeeland&d=2990&speed=9&${cap('Mockup O8 · Oosterscheldekering, zee aan twee kanten')}`,
  'zeeland-mist': `route=zeeland&d=2990&speed=9&light=fog&${cap('Mockup O8 · Oosterscheldekering, mist')}`,
  'zevenheuvelen-bos': `route=zevenheuvelen&d=2250&season=autumn&${cap('Mockup O8 · Zevenheuvelen in de herfst ({grade})')}`,
};
