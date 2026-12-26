// A name of the map in letters we read (docs/world3d.md, "Signs"): one in
// Latin letters as the map has it, as the sign there says it; of one in two
// scripts the Latin part; else the Dutch or the English name, else what
// the map writes in Latin letters, else Cyrillic and Greek letter by
// letter; '' where nobody can say. names: the map's names by language,
// [[language, name], ...] (Overture's names.common).
const OTHER = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;
const LATIN = /\p{Script=Latin}/u;
const letters = (from, to) => { const by = to.split(' '); return [...from].map((c, i) => [c, by[i] ?? '']); };
const LETTERS = new Map([
  ...letters('абвгґдеёєжзиіїйјклљмнњопрстћуўфхцчџшщыэюяђъь', 'a b v g g d e yo ye zh z i i yi y j k l lj m n nj o p r s t ć u u f kh ts ch dž sh shch y e yu ya đ'),
  ...letters('αβγδεζηθιϊκλμνξοπρσςτυϋφχψω', 'a v g d e z i th i i k l m n x o p r s s t y y f ch ps o')]);

export function readable(name, names) {
  if (!OTHER.test(name)) return name;
  // Its Latin part, the longest of them: two letters or figures at least, so not the A of a block.
  const part = name.split(new RegExp(`(?:${OTHER.source}\\p{M}*)+`, 'u')).map(tidy).filter(p => LATIN.test(p) && p.length > 1).sort((a, b) => b.length - a.length)[0];
  const read = (names || []).filter(([, n]) => n && !OTHER.test(n)), of = k => read.find(([l]) => l === k)?.[1];
  return part || of('nl') || of('en') || KNOWN.get(name.normalize('NFC')) || (read.find(([l]) => /-Latn\b/.test(l)) || read[0])?.[1] || spelt(name);
}

const tidy = p => {
  const s = p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '');
  return s.includes('(') ? s : s.replace(/\)+$/, '');
};

function spelt(name) {
  const out = [...name.normalize('NFD').replace(/[\u0300\u0301\u0342]/g, '').normalize('NFC')].map(c => {
    const to = LETTERS.get(c.toLowerCase());
    return to === undefined ? c : c === c.toLowerCase() ? to : to.charAt(0).toUpperCase() + to.slice(1);
  }).join('');
  return OTHER.test(out) ? '' : out;
}

// What the towns are called in the worlds made before the bake asked for it: the map's English names (Overture,
// OpenStreetMap). Of the last line it has none, towns and roads: as they are said.
const KNOWN = new Map(`五城口 Wuchengkou|中明村 Zhongming Village|山仔脚 Shanzijiao|司馬按 Sima'an|大竹湖 Dazhuhu|土亭仔 Tutingzi|青龍山 Qinglongshan|日月村 Riyue Village
石印 Shiyin|向山 Xiangshan|阿里眉 Alimei|水社村 Shuishe Village|水社 Shuishe|草凹仔 Caowazi|二壩欄 Erbalan|水尾 Shuiwei|北旦 Beidan|松柏崙 Songbailun|大林村 Dalin Village
番子田 Fanzitian|公林 Gonglin|有水巷 Youshuixiang|名勝巷 Mingshengxiang|放閣 Fangge|潭南村 Tannan Village|益則坑 Yizekeng|内凹仔 Neiwazi|武登村 Wudeng Village|内灣 Neiwan
頭社村 Toushe Village|潭頭 Tantou|頭社 Toushe|龜子坑 Guizikeng|頂社 Dingshe|大舌滿 Dasheman|崙龍 Lunlong|葫蘆崙 Hululun|南邊湖 Nanbianhu|開法 Kaifa
矮山村 Aishan|灯笼山 Denglongshan|燕村 Yan Village|鸡窝渡 Jiwodu|穿岩村 Chuanyan|竹兜寨 Zhudou Village|龙岩门村 Longyanmen|尖山根 Jianshan|凤楼村 Fenglou|鹤岭 Heling
思和村 Sihe|岩寺村 Yansi Village|高田镇 Gaotian|黄泥嵅村 Huangnihan|小珠头山 Xiaozhutoushan|登子岩新村 Dengziyan|冀马村 Jima|矮山门 Aishanmen|阳朔镇 Yangshuo
下莫 Xiamo|木山村 Mushan Village|管家 Guanjia|木山榨村 Mushanzha Village|阳朔县 Yangshuo|山中湖村 Yamanakako|ለዓይተን لائتن Laeten|هينزي Hinzi
شعبة الوُطَاه Shi'bat Al Wutah|شعبة الوطاه Shi'bat Al Wutah|شعاب الأشخر Shiab Al Ashkhar|المنطقة الصناعية Industrial Area
الرُّويضات Al Ruwaydat
مْبَزَّرَة الخَضْراء Mbazzarah Al Khadra
مبزرة الخضراء Mbazzarah Al Khadra
جبل حَفيت Jabal Hafeet|جبل حفيت Jabal Hafeet
卜吉 Buji|东岭 Dongling|鳌头榨村 Aotouzha|環湖公路 Huanhu Road|山中湖小山線 Yamanakako-Oyama Road|須走小山線 Subashiri-Oyama Road`
  .split(/[|\n]/).map(s => { const at = s.search(LATIN); return [s.slice(0, at).trim().normalize('NFC'), s.slice(at)]; }));
