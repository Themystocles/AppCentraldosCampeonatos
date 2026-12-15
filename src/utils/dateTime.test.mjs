import assert from 'node:assert/strict';
import {
  formatDateFieldValue,
  parseDateFieldValue,
  serializeDateFieldValue,
} from './dateTime.ts';

const leapDay = parseDateFieldValue('2024-02-29', 'date');
assert.ok(leapDay);
assert.equal(serializeDateFieldValue(leapDay, 'date'), '2024-02-29');
assert.equal(formatDateFieldValue('2024-02-29', 'date'), '29/02/2024');
assert.equal(parseDateFieldValue('2023-02-29', 'date'), null);
assert.equal(parseDateFieldValue('29/02/2024', 'date'), null);

const localMatchTime = new Date(2025, 6, 8, 19, 35);
const storedMatchTime = serializeDateFieldValue(localMatchTime, 'datetime');
const restoredMatchTime = parseDateFieldValue(storedMatchTime, 'datetime');
assert.equal(restoredMatchTime?.getTime(), localMatchTime.getTime());
assert.match(formatDateFieldValue(storedMatchTime, 'datetime'), /^08\/07\/2025 · 19:35$/);
