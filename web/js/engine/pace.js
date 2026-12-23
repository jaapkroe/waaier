// How often to draw, and how much, so that a phone keeps up for an hour and
// stays cool: for the 3D world, the drawn road and the home page.
export const FPS = 30;

// Which refreshes of the screen to draw at: every second at 60 Hz and at 75,
// every third at 90, every fourth at 120: near FPS pictures a second on any
// screen, never under 28, and as long after each other.
const LOOK = 21; // refreshes, of which the middle one is as long as they are: a browser's clock shakes a little
export class Beat {
  constructor() {
    this.one = 1000 / 60; // ms from one refresh to the next
    this.gaps = [];
    this.was = this.last = -Infinity; // the refresh before, and the one drawn last
  }

  // t: a refresh's time, ms (requestAnimationFrame's). Whether to draw at it.
  due(t) {
    const gap = t - this.was;
    this.was = t;
    if (gap > 2 && gap < 100) this.gaps.push(gap);
    if (this.gaps.length === LOOK) { this.one = this.gaps.sort((a, b) => a - b)[LOOK >> 1]; this.gaps = []; }
    const each = Math.max(1, Math.floor(1000 / FPS / this.one + 0.3));
    if (t - this.last < (each - 0.5) * this.one) return false;
    this.last = t;
    return true;
  }
}

// How much to draw: one of `steps`, from little to all that is chosen (the
// last), so that a weak GPU keeps up. Over each two seconds of pictures, more
// than SLOW ms from one to the next is a step less; less than FAST ms a step
// more again, but not within `wait` of going down, which doubles each time
// (to 2 minutes), so it does not swing to and fro.
export const SLOW = 42, FAST = 37;
export class Pace {
  constructor(steps) {
    this.steps = steps;
    this.i = steps.length - 1;
    this.ms = 0;
    this.n = 0;
    this.wait = 20000;
    this.until = 0;
  }

  get step() { return this.steps[this.i]; }

  // gap: ms since the picture drawn before this one; now: ms.
  frame(gap, now) {
    if (!(gap > 0 && gap < 1000)) return; // a pause, a hidden page: not a frame's time
    this.ms += gap;
    this.n++;
    if (this.ms < 2000) return;
    const per = this.ms / this.n;
    this.ms = this.n = 0;
    if (per > SLOW && this.i > 0) {
      this.i--;
      this.until = now + this.wait;
      this.wait = Math.min(120000, this.wait * 2);
    } else if (per < FAST && this.i < this.steps.length - 1 && now >= this.until) this.i++;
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
