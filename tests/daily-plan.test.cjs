const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { chrome, runMobileFixture } = require('./editor-browser.cjs');

test('planned entries are read-only, delete as a whole, and share a compact editable time range with actual entries', {
  skip: !existsSync(chrome)
}, async () => {
  const dateID = new Date().toLocaleDateString('en-CA');
  const task = { id: randomUUID(), text: 'Source', isChecklist: true, done: false };
  const planned = [{ id: randomUUID(), text: 'Copied plan\nSecond line', taskID: task.id, startMinute: 540, endMinute: 630 },
    { id: randomUUID(), text: 'Independent plan' }];
  const actual = [{ id: randomUUID(), text: 'Actual work' }];
  const day = { dateID, tasks: [task], planned, actual, notes: '' };
  await runMobileFixture({ id: randomUUID(), pageKind: 'dailyPlanner', title: 'Daily', lines: [],
    dailyRecords: { [dateID]: { day, updatedAt: 1 } } }, async () => {
    const frame = document.querySelector('iframe'), doc = frame.contentDocument, win = frame.contentWindow;
    const layout = () => new Promise(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const column = () => doc.querySelector('[data-group="planned"]');
    const rows = () => [...column().querySelectorAll('.daily-interval')];
    const actual = () => doc.querySelector('[data-group="actual"] textarea');
    const saved = () => JSON.parse(win.localStorage.nowlater_pages_cache_v1).pages[0].dailyRecords[doc.querySelector('#today-date').dateTime].day;
    const endpoint = (row, prop) => row.querySelector('[data-endpoint="' + prop + '"]');
    const field = (row, prop) => endpoint(row,prop).querySelector('input');
    const key = (node, value, flags = {}) => node.dispatchEvent(new win.KeyboardEvent('keydown',
      { key: value, bubbles: true, cancelable: true, ...flags }));
    async function send(method, params) {
      const response = await fetch('/pointer', { method:'POST', body: JSON.stringify({method,params}) });
      if (!response.ok) throw Error(await response.text());
    }
    function point(node) {
      const r = node.getBoundingClientRect(), origin = frame.getBoundingClientRect();
      return { x: origin.left + frame.clientLeft + r.left + r.width/2,
        y: origin.top + frame.clientTop + r.top + r.height/2 };
    }
    frame.width = 320;
    await layout();
    let row = rows()[0];
    const baseline = saved();
    check(!column().querySelector('textarea,[contenteditable=true]') &&
      row.querySelector('.daily-plan-text').textContent === baseline.planned[0].text, 'Legacy plan content is not read-only');
    const time = row.querySelector('.daily-times');
    check(field(row,'startMinute').value + time.querySelector('.daily-time-dash').textContent + field(row,'endMinute').value === '09:00–10:30',
      'The range must include both 24-hour times with a single dash');
    check(!doc.querySelector('.daily-times button') &&
      field(row,'endMinute').getBoundingClientRect().right - field(row,'startMinute').getBoundingClientRect().left < 100,
      'Time range should be compact and contain no buttons');
    const emptyFields = [...rows()[1].querySelectorAll('.daily-time-value')];
    check(emptyFields.length === 2 && emptyFields.every(f => f.offsetWidth && f.placeholder === '—' && !f.value) &&
      win.getComputedStyle(rows()[1].querySelector('.daily-time-dash')).visibility === 'hidden', 'Empty range should show just its two tappable dashes');
    check(win.getComputedStyle(time.querySelector('.daily-time-dash')).visibility === 'visible', 'The separator should appear for a full range');
    row.querySelector('.daily-plan-text').click();
    check(row.classList.contains('is-selected') && !row.querySelector('.daily-plan-delete').hidden &&
      rows()[1].querySelector('.daily-plan-delete').hidden, 'Select exactly one full planned item');
    doc.querySelector('#today-date').click();
    check(row.querySelector('.daily-plan-delete').hidden && !row.classList.contains('is-selected'), 'Outside tap should clear selection');
    row.click();
    const start = field(row,'startMinute');
    start.focus();
    key(start, 'Backspace');
    check(!row.classList.contains('is-selected') && saved().planned.length === 2,
      'Typing in a focused time must not delete the plan');
    start.blur();
    const previousEditor = doc.querySelector('.daily-task textarea');
    previousEditor.focus();
    previousEditor.setSelectionRange(0, previousEditor.value.length);
    const target = point(row.querySelector('.daily-plan-text'));
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button:'left', clickCount:1, ...target });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button:'left', clickCount:1, ...target });
    await send('Input.insertText', { text:'ignored' });
    check(doc.activeElement === row && previousEditor.value === 'Source', 'Typing in a read-only plan reactivated the previous editor');
    for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent', {
      type, key:'Delete', code:'Delete', windowsVirtualKeyCode:46, nativeVirtualKeyCode:46 });
    const after = saved();
    check(after.planned.length === 1 && after.planned[0].id === baseline.planned[1].id &&
      after.tasks[0].id === baseline.tasks[0].id && after.actual[0].text === baseline.actual[0].text, 'Whole-item delete modified the wrong data');
    key(doc.activeElement, 'z', { metaKey:true });
    const restored = saved().planned;
    check(restored.length === baseline.planned.length && baseline.planned.every((entry,i) =>
      Object.keys(entry).every(k => restored[i][k] === entry[k])), 'Undo must restore ID, task link, both endpoints and text');
    key(doc.activeElement, 'z', { ctrlKey:true, shiftKey:true });
    check(saved().planned.length === 1, 'Redo should remove only that plan');
    doc.querySelector('[data-action=undo]').click();
    row = rows()[0];
    // The existing value remains directly editable on a touch screen.
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point(field(row,'endMinute'))]});
    await send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    await layout();
    const end = field(row,'endMinute');
    check(doc.activeElement === end, 'Tapping a time must activate its input');
    end.value = '2345'; end.dispatchEvent(new win.Event('input', {bubbles:true})); end.blur();
    check(end.value === '23:45' && saved().planned[0].endMinute === 1425, 'Direct time editing did not save');
    end.focus(); end.value = ''; end.dispatchEvent(new win.Event('input', {bubbles:true})); end.blur();
    check(end.offsetWidth && end.value === '' && end.placeholder === '—' && saved().planned[0].endMinute == null, 'Clearing a time should restore its dash');
    check(win.getComputedStyle(row.querySelector('.daily-time-dash')).visibility === 'hidden', 'A one-sided range should contain only its value and empty endpoint');
    row.click();
    row.querySelector('.daily-plan-delete').click();
    check(saved().planned.length === 1 && saved().tasks[0].text === 'Source', 'Touch delete should keep the originating task');
    const text = actual(); text.focus(); text.value = 'Updated actual'; text.dispatchEvent(new win.Event('input', { bubbles: true }));
    check(saved().actual[0].text === 'Updated actual', 'Actual activity must remain editable');
    rows()[0].click(); key(rows()[0], 'Backspace');
    check(saved().planned.length === 0 && rows().length === 1 && rows()[0].querySelector('.daily-plan-delete').hidden,
      'Backspace on the final plan should leave only the blank drop slot');
  }, {pointerInput:true});
});

test('blank time fields accept digits directly and commit, cancel or reject a complete entry atomically', {
  skip: !existsSync(chrome)
}, async () => {
  await runMobileFixture({ id:randomUUID(), pageKind:'dailyPlanner', title:'Daily', lines:[] }, async () => {
    const frame = document.querySelector('iframe'), win = frame.contentWindow, doc = win.document;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const record = () => JSON.parse(win.localStorage.nowlater_pages_cache_v1).pages[0].dailyRecords?.[doc.querySelector('#today-date').dateTime];
    const fields = doc.querySelectorAll('[data-group="actual"] .daily-time-value');
    const [start, end] = fields;
    const type = (field, input) => {
      field.focus(); field.value = input;
      field.dispatchEvent(new win.Event('input', {bubbles:true}));
    };
    async function cdp(method, params) {
      const res = await fetch('/pointer', { method:'POST', body:JSON.stringify({method,params}) });
      if (!res.ok) throw Error(await res.text());
    }
    async function key(name, code) {
      for (const type of ['keyDown','keyUp']) await cdp('Input.dispatchKeyEvent',
        { type, key:name, code:name, windowsVirtualKeyCode:code, nativeVirtualKeyCode:code });
    }
    // No mutations are allowed just for visiting or dismissing either endpoint.
    for (const field of fields) { field.focus(); field.blur(); }
    check(!record() && [...fields].every(field => field.inputMode === 'numeric' && field.placeholder === '—'),
      'Focusing an empty numeric time field created a Daily record');
    await cdp('Emulation.setTouchEmulationEnabled', { enabled:true, maxTouchPoints:1 });
    const box = start.getBoundingClientRect(), outer = frame.getBoundingClientRect();
    const point = {x:outer.left + frame.clientLeft + box.left + box.width/2, y:outer.top + frame.clientTop + box.top + box.height/2};
    await cdp('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point]});
    await cdp('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    check(doc.activeElement === start && !record(), 'Tapping the empty dash must focus it immediately');
    for (const ch of '174') await cdp('Input.insertText', { text:ch });
    check(start.value === '174' && !record(), 'Partial draft was normalized or saved before the fourth digit');
    await cdp('Input.insertText', { text:'5' });
    check(start.value === '1745' && !record(), 'Four digits cannot be entered naturally');
    await key('Tab', 9);
    check(doc.activeElement === end && start.value === '17:45' && record().day.actual[0].startMinute === 1065, 'Tab did not commit and advance');
    await cdp('Input.insertText', {text:'９：０５'});
    await key('Enter', 13);
    check(end.value === '09:05' && record().day.actual[0].endMinute === 545, 'Full-width pasted text was not normalized on Enter');
    for (const [raw, result] of [['9','09:00'], ['23','23:00'], ['930','09:30'], ['0930','09:30'], ['0','00:00'],
      ['0000','00:00'], ['2359','23:59'], ['9:05','09:05'], ['09:05','09:05'], [' ０９３０ ','09:30']]) {
      type(start, raw); start.blur();
      const [h,m] = result.split(':').map(Number);
      check(start.value === result && record().day.actual[0].startMinute === h*60+m, 'Invalid conversion: ' + raw);
    }
    const prior = JSON.stringify(record());
    for (const raw of ['24','2400','9:5','23:60','12345','12:341','invalid','-930']) {
      type(start, raw); start.blur();
      check(start.value === '09:30' && JSON.stringify(record()) === prior, 'Invalid input was saved or truncated: ' + raw);
    }
    type(start, '1000');
    await key('Escape', 27);
    check(start.value === '09:30' && JSON.stringify(record()) === prior, 'Escape must discard the draft');
    type(start, ''); await key('Enter', 13);
    check(!('startMinute' in record().day.actual[0]) && record().day.actual[0].endMinute === 545 &&
      start.value === '' && start.placeholder === '—', 'Clearing one endpoint must preserve its neighbour');
  }, {pointerInput:true});
});
