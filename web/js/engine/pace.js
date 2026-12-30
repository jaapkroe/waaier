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

// How much to draw: one of `steps`, from little to all that is chosen (the
// last), so that a weak GPU keeps up. A picture more than LATE ms after the one
// before missed its refresh. Of each LOOK pictures, some two seconds, more than MANY late
// is a step less, at once; none but one a step more again, but not within `wait` of going down, which
// doubles each time (to 2 minutes), so it does not swing to and fro.
export const LATE = 37, LOOK = 60, MANY = 6;
export class Pace {
  constructor(steps) {
    this.steps = steps;
    this.i = steps.length - 1;
    this.n = 0;
    this.late = 0;
    this.wait = 20000;
    this.until = 0;
  }

  get step() { return this.steps[this.i]; }

  // gap: ms from the refresh of the picture before to this one's; now: ms.
  frame(gap, now) {
    if (!(gap > 0 && gap < 1000)) return; // a pause, a hidden page: not a frame's time
    this.n++;
    if (gap > LATE) this.late++;
    const { late } = this;
    if (late <= MANY && this.n < LOOK) return;
    this.n = this.late = 0;
    if (late > MANY && this.i > 0) {
      this.i--;
      this.until = now + this.wait;
      this.wait = Math.min(120000, this.wait * 2);
    } else if (late < 2 && this.i < this.steps.length - 1 && now >= this.until) this.i++;
  }
}

// What the 3D world leaves out step by step, as [pixels to a CSS pixel, less]:
// less 0: nothing; 1: the grass, and some of the people and the animals; 2: the shadows, the
// leaves near by, and the pictures of the ground and the houses too. First
// fewer pixels, down to one, then those, and then fewer than one. scales:
// the sharpnesses there are; chosen: the most; heat: how hot the phone is
// (where.js): from 2 it is less 1 or more, and at 3 less 2.
export function ladder(scales, chosen, heat = 0) {
  const low = Math.min(1, chosen), some = scales.filter(s => s > low && s < chosen);
  const all = [...scales.filter(s => s < low).map(s => [s, 2]), [low, 2], [low, 1], ...[...new Set([low, ...some, chosen])].map(s => [s, 0])];
  return all.filter(([, less]) => less > Math.min(3, heat) - 2);
}
