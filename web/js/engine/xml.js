// What the app reads of an XML file (a .zwo workout, a GPX route), found
// in one pass. A lazy [\s\S]*? from each opening tag to its end ran on to
// the end of the file for each one that was not closed: a crafted file of a
// few hundred kB held the page for seconds, more for minutes.

// The opening tags of these names (an alternation, as 'trkpt|rtept'):
// [name, attributes, at, end], end just past its '>'. A regex finds each
// '<name' and stops there; its '>' is the next one after it, remembered:
// [^>]* to the '>' in the regex itself ran on to the end of the file for
// each tag that never reached one, quadratic again. Past the last '>' no
// tag ends, and none is looked for. prefix: a namespace before the name.
export function* tags(xml, names, { flags = 'i', prefix = '' } = {}) {
  const open = new RegExp(`<${prefix}(${names})\\b`, 'g' + flags);
  let gt = -1; // the first '>' at or after where the last tag was looked for
  for (let m; (m = open.exec(xml));) {
    if (gt < open.lastIndex) gt = xml.indexOf('>', open.lastIndex);
    if (gt < 0) return;
    const at = open.lastIndex;
    open.lastIndex = gt + 1;
    const skip = yield [m[1], xml.slice(at, gt), m.index, gt + 1];
    if (skip > open.lastIndex) open.lastIndex = skip; // the caller read on to there
  }
}

// The elements of these names: [name, attributes, inner], inner '' when it
// closes itself. One that is not closed is left out; past the last close
// of a name, that name is not looked for again.
export function* elements(xml, names, { flags = 'i', prefix = '' } = {}) {
  const ends = new Map(); // name → where its next close is, as last looked for
  const it = tags(xml, names, { flags, prefix });
  for (let t = it.next(); !t.done;) {
    const [name, rest, , after] = t.value;
    if (rest.endsWith('/')) {
      yield [name, rest.slice(0, -1), ''];
      t = it.next();
      continue;
    }
    const k = flags.includes('i') ? name.toLowerCase() : name;
    let e = ends.get(k);
    if (!e || (e.at >= 0 && e.at < after)) {
      const close = new RegExp(`</${prefix}${name}\\s*>`, 'g' + flags);
      close.lastIndex = after;
      const c = close.exec(xml);
      e = c ? { at: c.index, end: close.lastIndex } : { at: -1 };
      ends.set(k, e);
    }
    if (e.at < 0) {
      t = it.next();
      continue;
    }
    yield [name, rest, xml.slice(after, e.at)];
    t = it.next(e.end);
  }
}

// The text between the first match of open (a regex source) at or after
// from and the first match of close after it; undefined without either.
export function between(text, open, close, { from = 0, flags = 'i' } = {}) {
  const a = new RegExp(open, 'g' + flags);
  a.lastIndex = from;
  const m = a.exec(text);
  if (!m) return undefined;
  const b = new RegExp(close, 'g' + flags);
  b.lastIndex = a.lastIndex;
  const n = b.exec(text);
  return n ? text.slice(a.lastIndex, n.index) : undefined;
}
