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
    const arrows = (row, prop) => endpoint(row,prop).querySelector('.daily-time-arrows');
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
    const mouse = node => send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point(node) });
    frame.width = 320;
    await layout();
    let row = rows()[0];
    const baseline = saved();
    check(!column().querySelector('textarea,[contenteditable=true]') &&
      row.querySelector('.daily-plan-text').textContent === baseline.planned[0].text, 'Legacy plan content is not read-only');
    const time = row.querySelector('.daily-times');
    check(field(row,'startMinute').value + time.querySelector('.daily-time-dash').textContent + field(row,'endMinute').value === '09:00–10:30',
      'The range must include both 24-hour times with a single dash');
    check(!arrows(row,'startMinute').offsetWidth && !arrows(row,'endMinute').offsetWidth &&
      field(row,'endMinute').getBoundingClientRect().right - field(row,'startMinute').getBoundingClientRect().left < 100,
      'Idle range exposes arrows or leaves excess spacing');
    check(arrows(rows()[1],'startMinute').offsetWidth && arrows(rows()[1],'endMinute').offsetWidth &&
      win.getComputedStyle(rows()[1].querySelector('.daily-time-dash')).visibility === 'hidden', 'Empty endpoints should show only steppers');
    check(win.getComputedStyle(time.querySelector('.daily-time-dash')).visibility === 'visible', 'The separator should appear for a set range');
    await mouse(field(row,'startMinute'));
    check(arrows(row,'startMinute').offsetWidth && !arrows(row,'endMinute').offsetWidth, 'Hover should reveal only its endpoint');
    await mouse(doc.querySelector('#today-date'));
    row.querySelector('.daily-plan-text').click();
    check(row.classList.contains('is-selected') && !row.querySelector('.daily-plan-delete').hidden &&
      rows()[1].querySelector('.daily-plan-delete').hidden, 'Select exactly one full planned item');
    doc.querySelector('#today-date').click();
    check(row.querySelector('.daily-plan-delete').hidden && !row.classList.contains('is-selected'), 'Outside tap should clear selection');
    row.click();
    const start = field(row,'startMinute');
    start.focus();
    key(start, 'Backspace');
    check(!row.classList.contains('is-selected') && saved().planned.length === 2 && arrows(row,'startMinute').offsetWidth,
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
    // Touching the digits opens precision editing; both clear and step remain possible.
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[point(field(row,'endMinute'))]});
    await send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    await layout();
    const end = field(row,'endMinute');
    check(doc.activeElement === end && arrows(row,'endMinute').offsetWidth, 'Tapping a time must activate the number and its arrows');
    end.value = '2345'; end.dispatchEvent(new win.Event('input', {bubbles:true})); end.blur();
    check(end.value === '23:45' && saved().planned[0].endMinute === 1425, 'Direct time editing did not save');
    end.focus(); end.value = ''; end.dispatchEvent(new win.Event('input', {bubbles:true})); end.blur();
    check(end.hidden && arrows(row,'endMinute').offsetWidth && saved().planned[0].endMinute == null, 'Clearing a time should restore empty steppers');
    check(win.getComputedStyle(row.querySelector('.daily-time-dash')).visibility === 'visible', 'A one-sided range still needs its separator');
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
