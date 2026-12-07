import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACIFIC, IST, pacificDay, istDay, dayIn, hourIn, offsetMinutes, addDays, startOfDayUtc, dayRangeUtc, daysBetween } from '../src/core/lib/time.ts';

test('Pacific day: winter (PST, UTC−8) changes at 08:00 UTC', () => {
  assert.equal(pacificDay(new Date('2026-12-04T07:59:59Z')), '2026-12-03');
  assert.equal(pacificDay(new Date('2026-12-04T08:00:00Z')), '2026-12-04');
  assert.equal(offsetMinutes(PACIFIC, new Date('2026-12-04T12:00:00Z')), -480);
});

test('Pacific day: summer (PDT, UTC−7) changes at 07:00 UTC', () => {
  assert.equal(pacificDay(new Date('2026-07-01T06:59:59Z')), '2026-06-30');
  assert.equal(pacificDay(new Date('2026-07-01T07:00:00Z')), '2026-07-01');
  assert.equal(offsetMinutes(PACIFIC, new Date('2026-07-01T12:00:00Z')), -420);
});

test('IST day: +05:30 all year, changes at 18:30 UTC', () => {
  assert.equal(istDay(new Date('2026-12-03T18:29:59Z')), '2026-12-03');
  assert.equal(istDay(new Date('2026-12-03T18:30:00Z')), '2026-12-04');
  assert.equal(offsetMinutes(IST, new Date('2026-01-15T00:00:00Z')), 330);
  assert.equal(offsetMinutes(IST, new Date('2026-07-15T00:00:00Z')), 330);
});

test('the same instant can be two different days', () => {
  const at = new Date('2026-12-04T03:00:00Z');   // 8:30 IST on the 4th, 19:00 Pacific on the 3rd
  assert.equal(istDay(at), '2026-12-04');
  assert.equal(pacificDay(at), '2026-12-03');
  assert.equal(hourIn(PACIFIC, at), 19);
  assert.equal(hourIn(IST, at), 8);
});

test('Pacific summer-time change days are 23 and 25 hours long', () => {
  assert.equal(dayRangeUtc(PACIFIC, '2026-03-08').hours, 23);   // clocks forward
  assert.equal(dayRangeUtc(PACIFIC, '2026-11-01').hours, 25);   // clocks back
  assert.equal(dayRangeUtc(PACIFIC, '2026-12-04').hours, 24);
  assert.equal(dayRangeUtc(IST, '2026-03-08').hours, 24);
});

test('start of a day, as an instant', () => {
  assert.equal(startOfDayUtc(PACIFIC, '2026-12-04').toISOString(), '2026-12-04T08:00:00.000Z');
  assert.equal(startOfDayUtc(PACIFIC, '2026-07-01').toISOString(), '2026-07-01T07:00:00.000Z');
  assert.equal(startOfDayUtc(PACIFIC, '2026-03-08').toISOString(), '2026-03-08T08:00:00.000Z');
  assert.equal(startOfDayUtc(PACIFIC, '2026-03-09').toISOString(), '2026-03-09T07:00:00.000Z');
  assert.equal(startOfDayUtc(PACIFIC, '2026-11-01').toISOString(), '2026-11-01T07:00:00.000Z');
  assert.equal(startOfDayUtc(IST, '2026-12-04').toISOString(), '2026-12-03T18:30:00.000Z');
  for (const day of ['2026-03-08', '2026-03-09', '2026-11-01', '2026-11-02', '2026-02-28']) {
    assert.equal(dayIn(PACIFIC, startOfDayUtc(PACIFIC, day)), day, day + ' starts on itself');
    assert.equal(dayIn(PACIFIC, new Date(startOfDayUtc(PACIFIC, day).getTime() - 1)), addDays(day, -1), day + ' − 1 ms is the day before');
  }
});

test('days are moved on the calendar, not by 24 hours', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(addDays('2026-11-01', 1), '2026-11-02');
  assert.deepEqual(daysBetween('2026-10-30', '2026-11-02'), ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
  assert.throws(() => addDays('2026-02-30', 1), /no such day/);
  assert.throws(() => addDays('4 Dec', 1), /not a day/);
});
