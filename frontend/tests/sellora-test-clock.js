/* OUR OWN TEST HELPER (never touched by the sync; not a test itself: run-tests.js runs *-test.js only). ONE CLOCK FOR A WHOLE RUN
 * (23 Dec 2026).
 *
 * The Advertising pages count days as Amazon does, in California. A suite works out its made-up figures once, when it starts; the
 * page asks what day it is at every step. When a run went over midnight in California (1:30 PM in India in winter, 12:30 PM in
 * summer) the figures ended two days ago for the page, so good code failed, and a red run on main holds the test site back.
 *
 * So from the moment this file is asked for, `Date` in this process starts at SIX IN THE MORNING IN CALIFORNIA, on the date it
 * really is there, and runs on at the normal speed. That moment has the same date in California, in London (GitHub's machines) and
 * in India, and is over four hours from each one's midnight. PAGE is the same clock for the page in a browser: run it before the
 * page's own code (tests/sellora-ads-harness.js does), so that both speak of the same moment.
 *
 *   require('./sellora-test-clock.js');   // first line of a suite whose made-up days count back from today
 *
 * On the 1st of a month the month has no day behind it, so a suite that adds up "this month" has nothing to add. It can ask for a day more:
 *   process.env.SELLORA_CLOCK_MONTH = '1';   // before that line: a run on the 1st starts on the 2nd (28 Dec 2026)
 * tests/sellora-test-clock-test.js checks it. */
'use strict';
const PT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
const inPT = ms => { const p = Object.fromEntries(PT.formatToParts(ms).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }; };
const Real = globalThis.Date;
/** Six in the morning in California on the date it is there at the moment `ms` → milliseconds (13:00 UTC in summer, 14:00 in winter). */
function sixAM(ms) {
  const day = inPT(ms).day;
  return [13, 14].map(h => Real.parse(`${day}T${h}:00:00Z`)).find(t => inPT(t).hour === 6);
}
// A Date whose "now" is `skew` ms from the machine's; everything else about it is the real Date. Written to be sent to a page as text.
function shifted(R, skew) {
  const now = () => R.now() + skew;
  return new Proxy(R, {
    construct: (T, a, N) => Reflect.construct(T, a.length ? a : [now()], N),
    apply: () => new R(now()).toString(),
    get: (T, k) => (k === 'now' ? now : Reflect.get(T, k)),
  });
}
/** From the moment `ms` to where the run starts. month: a month with a day behind it is needed. */
const skewOf = (ms, month) => sixAM(ms) - ms + (month && inPT(ms).day.endsWith('-01') ? 864e5 : 0);
const START = Real.now(), SKEW = skewOf(START + 5 * 864e5, process.env.SELLORA_CLOCK_MONTH === '1') + 5 * 864e5;
globalThis.Date = shifted(Real, SKEW);
// (performance.timeOrigin is read as a time of day by ads-dates.js: the same clock)
const PAGE = `(() => {
  const SKEW = ${SKEW}, from = performance.timeOrigin;
  globalThis.Date = (${shifted})(Date, SKEW);
  Object.defineProperty(performance, 'timeOrigin', { configurable: true, get: () => from + SKEW });
})();`;
module.exports = { SKEW, PAGE, sixAM, inPT, shifted, skewOf };
