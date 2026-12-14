import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../web/js/engine/workout.js';
import * as F from '../web/js/engine/workfile.js';

const ZWO = `<workout_file>
  <author>Joris</author>
  <name>Joris VO2 &amp; Sweetspot Mix</name>
  <description>Test: warmup, ramp, intervals with cadence, free ride, max effort, cooldown.</description>
  <sportType>bike</sportType>
  <workout>
    <Warmup Duration="600" PowerLow="0.40" PowerHigh="0.75" pace="0"/>
    <SteadyState Duration="300" Power="0.88" Cadence="90">
      <textevent timeoffset="10" message="Sweetspot, rustig ademen"/>
    </SteadyState>
    <IntervalsT Repeat="5" OnDuration="120" OffDuration="120" OnPower="1.18" OffPower="0.50" Cadence="100" CadenceResting="85">
      <textevent timeoffset="250" message="Nummer twee"/>
    </IntervalsT>
    <Ramp Duration="300" PowerLow="0.60" PowerHigh="0.95"/>
    <FreeRide Duration="300" FlatRoad="1"/>
    <MaxEffort Duration="20"/>
    <IntervalsT Repeat="3" OnDuration="60" OffDuration="60" PowerOnLow="1.0" PowerOnHigh="1.3" PowerOffLow="0.5" PowerOffHigh="0.5"/>
    <Cooldown Duration="480" PowerLow="0.35" PowerHigh="0.70"/>
  </workout>
</workout_file>`;

test('a Zwift workout file, all of it', () => {
  const w = F.fromZwo(ZWO);
  assert.equal(w.name, 'Joris VO2 & Sweetspot Mix');
  assert.match(w.about, /^Test: warmup/, 'the description is kept');
  assert.deepEqual(w.steps[0], { s: 600, p: [0.4, 0.75] }, 'a warm-up goes up');
  assert.deepEqual(w.steps[1], { s: 300, p: 0.88, rpm: 90, say: [[10, 'Sweetspot, rustig ademen']] });
  assert.deepEqual(w.steps.slice(2, 4), [{ s: 120, p: 1.18, rpm: 100 }, { s: 120, p: 0.5, rpm: 85 }]);
  assert.deepEqual(w.steps[4].say, [[10, 'Nummer twee']], 'words in a block of intervals go to the repeat they fall in');
  assert.deepEqual(w.steps[12], { s: 300, p: [0.6, 0.95] }, 'a ramp');
  assert.deepEqual(w.steps[13], { s: 300, p: 0.6, free: true }, 'free: no target');
  assert.deepEqual(w.steps[14], { s: 20, p: 1.5, max: true }, 'all you have');
  assert.deepEqual(w.steps[15], { s: 60, p: [1, 1.3] }, 'intervals that go up stay ramps');
  assert.deepEqual(w.steps.at(-1), { s: 480, p: [0.7, 0.35] }, 'a cool-down goes down, however the file has it');
  assert.equal(W.length(w), 600 + 300 + 1200 + 300 + 300 + 20 + 360 + 480);
  assert.ok(W.valid(w));
  assert.ok(W.loose(w.steps[13]) && W.loose(w.steps[14]) && !W.loose(w.steps[1]));
  assert.equal(W.intervals(w).length, 8, 'five, all you have straight into three; free riding is none');
  assert.deepEqual(W.words(w, 600, 615), ['Sweetspot, rustig ademen']);
  assert.deepEqual(W.words(w, 610, 615), [], 'said once');
  assert.equal(F.fromZwo('<html>'), null);
  assert.equal(F.fromZwo('<workout_file><workout></workout></workout_file>'), null, 'no steps, no workout');
  assert.equal(F.fromZwo('<workout_file><workout><SteadyState Duration="60" Power="0.5"/></workout></workout_file>', { name: 'dinsdag.zwo' }).name, 'dinsdag');
});

test('a workout file stays a workout file: words short, no markup', () => {
  const long = 'x'.repeat(500);
  const w = F.fromZwo(`<workout_file><name><![CDATA[<b>Vet</b> &#233;]]></name><description>${long}</description><workout>
    <SteadyState Duration="60" Power="0.5">${Array.from({ length: 14 }, (_, i) => `<textevent timeoffset="${i}" message="${long}"/>`).join('')}</SteadyState>
    </workout></workout_file>`);
  assert.equal(w.name, '<b>Vet</b> é', 'shown as text, never as markup');
  assert.equal(w.about.length, W.ABOUT);
  assert.equal(w.steps[0].say.length, W.SAYS);
  assert.equal(w.steps[0].say[0][1].length, W.WORDS);
  assert.ok(!W.valid({ steps: [{ s: 60, p: 0.5, say: [[70, 'na het eind']] }] }));
  assert.ok(!W.valid({ steps: [{ s: 60, p: 0.5, free: 'ja' }] }));
  assert.ok(!W.valid({ steps: [{ s: 60, p: 0.5 }], about: { nl: 'x' } }));
});

test('.erg in watts of the file’s FTP, .mrc in percent', () => {
  const erg = `[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = Kort en fel
FILE NAME = kort.erg
FTP = 250
MINUTES WATTS
[END COURSE HEADER]
[COURSE DATA]
0.00 125
5.00 125
5.00 250
8.00 250
8.00 100
10.00 200
[END COURSE DATA]
[COURSE TEXT]
330\tVolhouden!\t10
[END COURSE TEXT]`;
  const w = F.fromFile(erg, { name: 'kort.erg', ftp: 200 });
  assert.equal(w.name, 'kort');
  assert.equal(w.about, 'Kort en fel');
  assert.deepEqual(w.steps, [{ s: 300, p: 0.5 }, { s: 180, p: 1, say: [[30, 'Volhouden!']] }, { s: 120, p: [0.4, 0.8] }]);
  // Without an FTP in the file: the rider's.
  assert.equal(F.ergFtp(erg), 250);
  const bare = erg.replace('FTP = 250\n', '').replace(/\[COURSE TEXT\][\s\S]*/, '').replace('8.00 100\n10.00 200\n', '');
  assert.equal(F.ergFtp(bare), 0);
  assert.deepEqual(F.fromFile(bare, { name: 'kort.erg', ftp: 250 }).steps, [{ s: 300, p: 0.5 }, { s: 180, p: 1 }]);
  assert.equal(F.fromErg(bare, { name: 'kort.erg' }), null, 'watts, but of no FTP at all');
  const mrc = `[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0\t50\n10\t75\n10\t100\n13.5\t100\n[END COURSE DATA]`;
  assert.deepEqual(F.fromFile(mrc, { name: 'opbouw.mrc' }), { name: 'opbouw', steps: [{ s: 600, p: [0.5, 0.75] }, { s: 210, p: 1 }] });
  assert.equal(F.fromFile('just text'), null);
  assert.ok(F.needsFtp('[COURSE HEADER]\nMINUTES WATTS\n[END COURSE HEADER]\n[COURSE DATA]\n0 100\n1 100\n[END COURSE DATA]'));
  assert.ok(!F.needsFtp('[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 50\n1 50\n[END COURSE DATA]'));
});
