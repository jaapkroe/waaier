// What the app reads of an XML file (a .zwo workout, a GPX route), found
// in one pass. A lazy [\s\S]*? from each opening tag to its end ran on to
// the end of the file for each one that was not closed: a crafted file of a
// few hundred kB held the page for seconds, more for minutes.

// The elements of these names (an alternation, as 'trkpt|rtept'):
// [name, attributes, inner], inner '' when it closes itself. One that is not
// closed is left out; past the last close of a name, that name is not
// looked for again. prefix: a namespace before the name, as GPX may have.
export function* elements(xml, names, { flags = 'i', prefix = '' } = {}) {
  const open = new RegExp(`<${prefix}(${names})\\b([^>]*)>`, 'g' + flags);
  const ends = new Map(); // name → where its next close is, as last looked for
  for (let m; (m = open.exec(xml));) {
    const [, name, rest] = m;
    if (rest.endsWith('/')) {
      yield [name, rest.slice(0, -1), ''];
      continue;
    }
    const k = flags.includes('i') ? name.toLowerCase() : name;
    let e = ends.get(k);
    if (!e || (e.at >= 0 && e.at < open.lastIndex)) {
      const close = new RegExp(`</${prefix}${name}\\s*>`, 'g' + flags);
      close.lastIndex = open.lastIndex;
      const c = close.exec(xml);
      e = c ? { at: c.index, end: close.lastIndex } : { at: -1 };
      ends.set(k, e);
    }
    if (e.at < 0) continue;
    yield [name, rest, xml.slice(open.lastIndex, e.at)];
    open.lastIndex = e.end;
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
