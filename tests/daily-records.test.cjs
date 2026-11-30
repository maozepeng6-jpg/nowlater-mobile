const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const source = readFileSync(path.join(__dirname, '..', 'daily-planner.js'), 'utf8');
const { dayFor, mergeRecords } = vm.runInNewContext(source + '\nDailyPlanner');
const plain = value => JSON.parse(JSON.stringify(value));
const prior = '2026-11-28', broken = '2026-11-29', today = '2026-11-30';
const taskID = '11111111-1111-4111-8111-111111111111';
const record = (dateID, text) => ({
  day: { dateID, tasks: [{ id: taskID, text, done: false }], planned: [], actual: [], notes: '' },
  updatedAt: 15
});

test('a damaged latest day cannot hide the previous usable tasks or prevent today from opening', () => {
  const latest = record(broken, 'broken');
  delete latest.day.tasks;
  const short = record(today, 'bad time');
  short.day.actual = [{ id: taskID, text: 'time', startMinute: 1500 }];
  const page = { dailyRecords: { [prior]: record(prior, 'carry'), [broken]: latest, [today]: short } };
  assert.equal(dayFor(page, today).tasks[0].text, 'carry');
  assert.equal(dayFor(page, today).actual.length, 0);
  assert.deepEqual(plain(dayFor(page, prior)), page.dailyRecords[prior].day);
  assert.equal(page.dailyRecords[today].day.actual[0].startMinute, 1500);
});

test('an invalid copy never replaces a valid day, regardless of timestamp or sync direction', () => {
  const original = record(today, 'local');
  const tooNew = record(today, 'no duplicate identifiers');
  tooNew.updatedAt = 999;
  tooNew.day.tasks.push({ ...tooNew.day.tasks[0] });
  for (const merged of [mergeRecords({ [today]: original }, { [today]: tooNew }),
                        mergeRecords({ [today]: tooNew }, { [today]: original })]) {
    assert.deepEqual(plain(merged[today]), original);
  }
});

test('unreadable raw entries remain intact alongside the union of valid records', () => {
  const damaged = { updatedAt: 90, unknown: 'preserve' };
  const local = { [prior]: record(prior, 'older'), [broken]: null };
  const remote = { [today]: record(today, 'new'), [broken]: damaged, 'not-a-date': false };
  const merged = plain(mergeRecords(local, remote));
  assert.deepEqual(merged, { ...local, ...remote });
  assert.equal(dayFor({ dailyRecords: merged }, today).tasks[0].text, 'new');
  assert.deepEqual(plain(mergeRecords(null, local)), local);
});

test('civil date, row identifiers, notes and types are validated one record at a time', () => {
  const old = record(prior, 'intact');
  const impossible = record('2026-11-31', 'impossible');
  for (const change of [
    row => { row.day.dateID = prior; }, row => { row.day.tasks[0].id = 'wrong'; },
    row => { row.day.notes = {}; }, row => { row.day.tasks[0].done = 1; },
    row => { row.day.planned = {}; }, row => { row.updatedAt = '25'; }
  ]) {
    const damaged = record(today, 'drop from view');
    change(damaged);
    assert.equal(dayFor({dailyRecords: { [prior]: old, [today]: damaged }}, today).tasks[0].text, 'intact');
  }
  assert.equal(dayFor({dailyRecords: { [prior]: old, '2026-11-31': impossible }}, '2026-12-01').tasks[0].text, 'intact');
});

test('a timestamp tie between valid records still resolves to the remote copy', () => {
  const remote = record(today, 'cloud');
  const local = record(today, 'device');
  assert.deepEqual(plain(mergeRecords({ [today]: local }, { [today]: remote }))[today], remote);
});
