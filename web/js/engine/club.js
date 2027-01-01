// A club's room: a name that stays, a link that always works, and a ride
// each week: a weekday (0 is Sunday) and a time, in minutes after midnight,
// in each rider's own time.

// 6 to 24 small letters, digits and dashes; a code has 4 letters.
export const validClub = s => /^[a-z0-9-]{6,24}$/.test(s);

// The address of a room: /ABCD, or a club's /c/<name>.
export const linkOf = code => (!code ? '/' : validClub(code) ? '/c/' + code : '/' + code);

// The next ride: today's until an hour after it began, else next week's.
export function nextRide({ day, min }, now = new Date()) {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((day - now.getDay() + 7) % 7), 0, min);
  if (t.getTime() + 3600e3 < now.getTime()) t.setDate(t.getDate() + 7);
  return t;
}

// A calendar entry, each week, in "floating" time: a calendar anywhere puts
// it at that hour of its own day. title, text: in the rider's language.
export function ics({ name, url, when, title, text, now = new Date() }) {
  const p = n => String(n).padStart(2, '0');
  const t = nextRide(when, now);
  const local = `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}T${p(t.getHours())}${p(t.getMinutes())}00`;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const esc = s => s.replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  // Lines of at most 75 bytes (a letter may take two): the rest goes on
  // on the next, after a space.
  const fold = line => {
    const parts = [line.slice(0, 60)];
    for (let i = 60; i < line.length; i += 60) parts.push(' ' + line.slice(i, i + 60));
    return parts.join('\r\n');
  };
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Indoor Tourist//Indoor Tourist//NL', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${name}@${new URL(url).host}`, `DTSTAMP:${stamp}`, `DTSTART:${local}`, 'DURATION:PT1H', 'RRULE:FREQ=WEEKLY',
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(text + '\n' + url)}`, `URL:${url}`, 'END:VEVENT', 'END:VCALENDAR', '']
    .map(fold).join('\r\n');
}
