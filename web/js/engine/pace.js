// How often to draw, and how much, so that a phone keeps up for an hour and
// stays cool: for the 3D world, the drawn road and the home page.
//
// Which refreshes of the screen to draw at: the first that comes this long (ms) after
// the one drawn last. So every second at 60 Hz and at 75, every third at 90 and at 100,
// every fourth at 120 and at 144: 30 pictures a second, or a few more, each as long
// after the one before. It does not ask how often the screen refreshes: that changes
// on a phone as it likes, and while a page is busy it does not hear of every refresh.
const NEXT = 25.8; // between three refreshes at 120 Hz and two at 75, as a browser's clock shakes a little
export class Beat {
  constructor() { this.last = -Infinity; }

  // t: a refresh's time, ms (requestAnimationFrame's). Whether to draw at it.
  due(t) {
    if (t - this.last < NEXT) return false;
    this.last = t;
    return true;
  }
}

// Calls draw(t) at each of those refreshes, until the function it returns is called. ask, drop: the browser's requestAnimationFrame and
// cancelAnimationFrame; now: its clock. Until REST ms after a picture's own time it sleeps before it asks for a refresh again: for each one asked for, the browser goes
// through the whole page, drawn or not, which on a phone's screen of 120 Hz was three times for nothing. A browser that is asked between
// two refreshes may answer at once with the time of the one before; so it is once for nothing now, at 60 Hz as well, as it was.
export const REST = NEXT;
export function pictures(draw, ask = requestAnimationFrame, drop = cancelAnimationFrame, now = () => performance.now()) {
  const beat = new Beat(), next = () => { asked = ask(frame); };
  let asked = 0, rest = 0;
  const frame = t => {
    if (!beat.due(t)) { next(); return; }
    rest = setTimeout(next, t + REST - now());
    draw(t);
  };
  next();
  return () => { drop(asked); clearTimeout(rest); };
}

// How long after the ride was last worked out (`last`, by performance.now) a picture of t is, s: what moves is carried on, or back, that
// long at its speed. By the picture's own time, not by the clock as it is drawn: the page comes to that some ms sooner or later
// each time, and then the road goes on by jerks while the pictures come evenly.
export const since = (t, last) => Math.max(-0.12, Math.min(0.12, (t - last) / 1000));

// How much to draw: one of `steps`, from little to all that is chosen (the
// last), so that a weak GPU keeps up. A picture more than LATE ms after the one
// before missed its refresh. It looks at the pictures of LOOK ms at a time. More than MANY of them
// late, and of those before too, is a step less: one hitch, as something is built, takes a step at most.
// None but one late is a step more again, but not within `wait` of going down, which
// doubles each time (to 2 minutes), so it does not swing to and fro.
export const LATE = 37, LOOK = 2000, MANY = 0.1;
export class Pace {
  constructor(steps) {
    this.steps = steps;
    this.i = steps.length - 1;
    this.n = this.late = this.ms = 0;
    this.slow = false; // whether it was in the look before
    this.wait = 20000;
    this.until = 0;
  }

  get step() { return this.steps[this.i]; }

  // gap: ms from the refresh of the picture before to this one's; now: ms.
  frame(gap, now) {
    if (!(gap > 0 && gap < 1000)) return; // a pause, a hidden page: not a frame's time
    this.n++;
    this.ms += gap;
    if (gap > LATE) this.late++;
    if (this.ms < LOOK) return;
    const { late, slow: before } = this, slow = (this.slow = late > MANY * this.n);
    this.n = this.late = this.ms = 0;
    if (slow && before && this.i > 0) {
      this.i--;
      this.until = now + this.wait;
      this.wait = Math.min(120000, this.wait * 2);
    } else if (late < 2 && this.i < this.steps.length - 1 && now >= this.until) this.i++;
  }
}

// What the 3D world leaves out step by step, as [pixels to a CSS pixel, less]:
// less 0: nothing; 1: the grass, the shade where things meet, and some of the people and the animals; 2: the shadows, the
// leaves near by and the water's mirror too. The pictures of the ground, the roads and the houses
// always stay: without them it looks broken. First
// fewer pixels, down to one, then those, and then fewer than one. scales:
// the sharpnesses there are; chosen: the most; heat: how hot the phone is
// (where.js): from 2 it is less 1 or more, and at 3 less 2.
export function ladder(scales, chosen, heat = 0) {
  const low = Math.min(1, chosen), some = scales.filter(s => s > low && s < chosen);
  const all = [...scales.filter(s => s < low).map(s => [s, 2]), [low, 2], [low, 1], ...[...new Set([low, ...some, chosen])].map(s => [s, 0])];
  return all.filter(([, less]) => less > Math.min(3, heat) - 2);
}
