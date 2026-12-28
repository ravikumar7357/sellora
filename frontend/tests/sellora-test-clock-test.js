/* OUR OWN TEST (never touched by the sync): THE CLOCK OF THE ADVERTISING SUITES (tests/sellora-test-clock.js, 23 Dec 2026). Whatever
 * the time is, a run starts at six in the morning in California on that day's own date, so no midnight comes while it runs: not
 * California's (Amazon's day), not London's (GitHub's machines), not India's.
 *   node tests/sellora-test-clock-test.js */
'use strict';
const vm = require('vm');
const Real = Date;
const { SKEW, PAGE, sixAM, inPT, shifted, skewOf } = require('./sellora-test-clock.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 400) : '')); } };
const H = 3600e3, ZONES = ['America/Los_Angeles', 'UTC', 'Asia/Kolkata'].map(timeZone => new Intl.DateTimeFormat('en-CA', { timeZone }));

console.log('== where a run starts ==');
{
  const at = s => new Real(sixAM(Real.parse(s))).toISOString();
  ok('one second before midnight in California: that day, not the next', at('2026-12-23T07:59:59Z') === '2026-12-22T14:00:00.000Z', at('2026-12-23T07:59:59Z'));
  ok('at midnight: the new day', at('2026-12-23T08:00:00Z') === '2026-12-23T14:00:00.000Z', at('2026-12-23T08:00:00Z'));
  ok('one second after: the same', at('2026-12-23T08:00:01Z') === '2026-12-23T14:00:00.000Z');
  ok('in summer midnight is an hour earlier', at('2026-07-10T06:59:59Z') === '2026-07-09T13:00:00.000Z' && at('2026-07-10T07:00:00Z') === '2026-07-10T13:00:00.000Z');
  ok('the two days the clocks change', at('2026-03-08T20:00:00Z') === '2026-03-08T13:00:00.000Z' && at('2026-11-01T20:00:00Z') === '2026-11-01T14:00:00.000Z', [at('2026-03-08T20:00:00Z'), at('2026-11-01T20:00:00Z')]);
  // a suite that needs a month with a day behind it
  const on = (s, month) => new Real(Real.parse(s) + skewOf(Real.parse(s), month)).toISOString();
  ok('on the 1st of a month: six in the morning of the 2nd for a suite that asks for it, of the 1st for the others', on('2027-01-01T18:00:00Z', true) === '2027-01-02T14:00:00.000Z' && on('2027-01-01T18:00:00Z', false) === '2027-01-01T14:00:00.000Z' && on('2026-11-01T20:00:00Z', true) === '2026-11-02T14:00:00.000Z',
    [on('2027-01-01T18:00:00Z', true), on('2027-01-01T18:00:00Z', false), on('2026-11-01T20:00:00Z', true)]);
  ok('…any other day: the same for both', on('2027-01-02T18:00:00Z', true) === '2027-01-02T14:00:00.000Z' && on('2026-12-31T20:00:00Z', true) === '2026-12-31T14:00:00.000Z');
  // every hour of two years, and the seconds just before and after it (so every midnight there)
  const bad = [];
  for (let t = Real.parse('2026-01-01T00:00:00Z'); t < Real.parse('2028-01-01T00:00:00Z'); t += H) {
    for (const ms of [t - 1000, t, t + 1000]) {
      const s = sixAM(ms), day = inPT(ms).day;
      if (!s || inPT(s).hour !== 6 || !ZONES.every(z => z.format(s - 4 * H) === day && z.format(s + 4 * H) === day)) bad.push(new Real(ms).toISOString());
    }
  }
  ok('any moment of 2026 and 2027: that day in California, London and India alike, four hours or more from every midnight', !bad.length, bad.slice(0, 5));
}

console.log('\n== the clock itself ==');
{
  const near = (a, b) => Math.abs(a - b) < 2000;
  ok('this process: Date runs on from there', Date !== Real && near(Date.now(), Real.now() + SKEW) && near(new Date().getTime(), Date.now()) && near(Date.parse(Date()), Date.now()));
  ok('…six in the morning in California', inPT(Date.now()).hour === 6 && inPT(Date.now()).day === inPT(Real.now()).day, inPT(Date.now()));
  ok('a date given is left alone', new Date('2026-12-23T00:00:00Z').getTime() === Real.UTC(2026, 11, 23) && new Date(5).getTime() === 5 && Date.UTC(2026, 0, 1) === Real.UTC(2026, 0, 1) && Date.parse('2026-01-01') === Real.parse('2026-01-01') && new Date(2026, 0, 2).getDate() === 2);
  ok('its dates are real dates', new Date() instanceof Date && new Date() instanceof Real && new Real() instanceof Date && JSON.stringify({ d: new Date(0) }) === '{"d":"1970-01-01T00:00:00.000Z"}' && isNaN(new Date('x')));
  class Later extends Date { hi() { return 'hi'; } }
  ok('…also for code that extends Date', new Later().hi() === 'hi' && near(new Later().getTime(), Date.now()));
  const fixed = shifted(Object.assign(function () {}, { now: () => 1000 }), 500);
  ok('it follows the machine\'s clock, only moved', fixed.now() === 1500);
  // the text a browser is given, in a world of its own
  const origin = Real.now() - 5000, C = vm.createContext({ performance: { timeOrigin: origin } });
  vm.runInContext(PAGE, C);
  ok('the page is given the same clock', near(vm.runInContext('Date.now()', C), Date.now()) && near(vm.runInContext('new Date().getTime()', C), Date.now()), vm.runInContext('Date.now()', C) - Date.now());
  ok('…and the time it was opened moves with it', vm.runInContext('performance.timeOrigin', C) === origin + SKEW);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
