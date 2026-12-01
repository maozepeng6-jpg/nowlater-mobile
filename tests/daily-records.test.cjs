const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const source = readFileSync(path.join(__dirname, '..', 'daily-planner.js'), 'utf8');
const { dayFor, mergeRecords, usableNoteLines, notesText, meaningful, plainText } = vm.runInNewContext(source + '\nDailyPlanner');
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

test('formatted note rows round-trip with a plain-text projection, including empty and merged table cells', () => {
  const noteLines = [
    { id: taskID, text: 'daily', style: 'plain', headingStarts: [0], boldRanges: [[0, 2]] },
    { id: '22222222-2222-4222-8222-222222222222', text: '', style: 'plain',
      table: { rowHeights: [30, 30], columnWidths: [88, 88], cells: [
        { row: 0, column: 0, rowSpan: 1, columnSpan: 2, text: 'merged' },
        { row: 1, column: 0, rowSpan: 1, columnSpan: 1, text: 'left' },
        { row: 1, column: 1, rowSpan: 1, columnSpan: 1, text: '' }
      ] } }
  ];
  const day = { ...record(today, 'task').day, notes: 'daily\nmerged\t\nleft\t', noteLines };
  assert.equal(notesText(noteLines), day.notes);
  assert.equal(usableNoteLines(day), true);
  assert.deepEqual(plain(meaningful(day)).noteLines, noteLines);
  const legacy = { ...day, notes: 'new text from an older phone' };
  assert.equal(usableNoteLines(legacy), false);
  assert.equal(meaningful(legacy).noteLines, undefined);
  assert.equal(meaningful(legacy).notes, legacy.notes);
  assert.equal(dayFor({dailyRecords: {[today]: {day, updatedAt: 5}}}, '2026-12-01').noteLines, undefined);
});

test('only open checklist tasks carry over and planned copies follow their source checkbox without numbering', () => {
  const source = {id:taskID, text:'Legacy', done:false};
  const plainTask = {id:'22222222-2222-4222-8222-222222222222', text:'Ordinary', done:false, isChecklist:false};
  const completed = {id:'33333333-3333-4333-8333-333333333333', text:'Complete', done:true, isChecklist:true};
  const slot = {id:'44444444-4444-4444-8444-444444444444', taskID:taskID, text:'My copy', startMinute:540};
  const day = {...record(prior, 'Legacy').day, tasks:[plainTask,completed,source], planned:[slot]};
  const page = {dailyRecords:{[prior]:{day,updatedAt:20}}};
  assert.deepEqual(plain(dayFor(page, today).tasks), [source]);
  const rendered = plainText(day, 'en');
  assert.ok(rendered.includes('\nOrdinary\n☑ Complete\n☐ Legacy') && rendered.includes('☐ My copy'));
  const reordered = {...day,tasks:[source,plainTask,completed]};
  assert.deepEqual(plain(meaningful(reordered).planned), [slot]);
  const deleted = meaningful({...day,tasks:[plainTask]});
  assert.deepEqual(plain(deleted.planned), [{id:slot.id,text:'My copy',startMinute:540}]);
});
