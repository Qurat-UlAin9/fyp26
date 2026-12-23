const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../../src/utils/calendar.js');

test('adding days rolls over the year', async () => {
  const { addDays } = await load();
  assert.equal(addDays('2026-12-30', 7), '2027-01-06');
});

test('local date is not shifted to the UTC day just after midnight', async () => {
  const { toLocalISODate } = await load();
  assert.equal(toLocalISODate(new Date(2026, 11, 24, 1, 0)), '2026-12-24');
});