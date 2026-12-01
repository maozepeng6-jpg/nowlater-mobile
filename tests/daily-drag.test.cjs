const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { chrome, runMobileFixture } = require('./editor-browser.cjs');

test('Daily lifts the full row at the grip and opens a live, matching slot for reorder and planning', {
  skip: !existsSync(chrome)
}, async () => {
  const dateID = new Date().toLocaleDateString('en-CA');
  const tasks = ['First', 'Second\nMultiple 为了保证多行中文拖到窄列后能够正确换行并为下一行计划留出足够高度。\nLines', 'Last'].map((text, i) =>
    ({ id: randomUUID(), text, done: false, isChecklist: i === 1 }));
  const planned = [{ id: randomUUID(), text: 'Existing' }, { id: randomUUID(), text: '', startMinute: 570 }];
  const day = { dateID, tasks, planned, actual: [], notes: '' };
  const page = { id: randomUUID(), pageKind: 'dailyPlanner', title: 'Daily', lines: [],
    dailyRecords: { [dateID]: { day, updatedAt: 1 } } };
  await runMobileFixture(page, async () => {
    const frame = document.querySelector('iframe'), win = frame.contentWindow, doc = win.document;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const layout = () => new Promise(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
    const check = (ok, description) => { if (!ok) throw Error(description); };
    const close = (a,b) => Math.abs(a - b) < 1.5;
    const rows = () => [...doc.querySelectorAll('[data-task]')];
    const order = () => rows().map(node => node.querySelector('textarea').value).join('|');
    const plan = () => doc.querySelector('.daily-columns section');
    const slots = () => [...plan().querySelectorAll('.daily-interval')];
    const ghost = () => doc.querySelector('.daily-lift');
    const gap = () => doc.querySelector('.daily-drag-gap');
    const rect = node => node.getBoundingClientRect();
    async function send(method, params) {
      const res = await fetch('/pointer', { method: 'POST', body: JSON.stringify({ method, params }) });
      if (!res.ok) throw Error(await res.text());
    }
    function screen(x, y) {
      return { x: rect(frame).left + frame.clientLeft + x, y: rect(frame).top + frame.clientTop + y };
    }
    const mouse = (type,x,y) => send('Input.dispatchMouseEvent', { type, ...screen(x,y),
      button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    const touch = (type,x,y) => send('Input.dispatchTouchEvent', { type,
      touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [screen(x,y)] });
    await wait(100);
    const original = order(), saved = win.localStorage.nowlater_pages_cache_v1;
    const source = rect(rows()[1]), first = rect(rows()[0]);
    const gripX = 85, gripY = 17;
    const targetX = first.left + 67, targetY = first.top + 8;
    await mouse('mousePressed', source.left + gripX, source.top + gripY);
    await mouse('mouseMoved', targetX, targetY);
    const lift = rect(ghost());
    check(win.getComputedStyle(ghost()).backgroundColor === 'rgb(64, 64, 64)', 'The floating card should match the Mac neutral grey');
    check(close(targetX - lift.left, gripX) && close(targetY - lift.top, gripY), 'Row jumped away from the grab point');
    check(close(lift.height, source.height) && close(lift.width, source.width), 'Lift clipped the multiline row');
    check(ghost().querySelector('.daily-mark') && ghost().querySelector('textarea').value.includes('Multiple'), 'Lost row content');
    check(close(rect(gap()).height, source.height) && !doc.querySelector('.drop-indicator'), 'Expected a row-sized slot');
    await wait(180);
    check(close(rect(rows()[0]).top, first.top + source.height), 'First row did not yield before pointer release');
    check(order() === original && win.localStorage.nowlater_pages_cache_v1 === saved, 'Preview committed task data early');
    await mouse('mouseReleased', targetX, targetY);
    check(!ghost() && !gap() && order().startsWith('Second\nMultiple 为了保证多行中文拖到窄列后能够正确换行并为下一行计划留出足够高度。\nLines|First'), 'Drop did not reorder correctly');

    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await layout();
    const moved = rect(rows()[0]);
    const begin = async () => {
      await touch('touchStart', moved.left + gripX, moved.top + gripY);
      await wait(370);
      check(Boolean(ghost()), 'Touch hold did not lift the row');
    };
    const p = rect(slots()[0]), px = p.left + 16, py = p.top + 6;
    await begin();
    await touch('touchMove', px, py);
    await layout();
    check(plan().contains(gap()) && rect(gap()).height > moved.height, 'Plan ignored narrow-column wrapping or time controls');
    const reserved = rect(gap()).height;
    await wait(175);
    check(close(rect(slots()[0]).top, p.top + reserved), 'Existing plan did not yield');
    check(win.getComputedStyle(rows()[0]).opacity === '1', 'Original task disappeared while copying to plan');
    await touch('touchCancel');
    await layout();
    check(!ghost() && !gap() && slots().length === 2 && close(rect(slots()[0]).top,p.top), 'Cancel left a preview or saved a task');
    await begin();
    const empty = rect(slots()[1]);
    await touch('touchMove', empty.left + 25, empty.top + 10);
    await layout();
    check(slots()[1].classList.contains('is-drop-slot') && !gap(), 'Timed empty slot should accept a copy in place');
    const reservedSlot = rect(slots()[1]).height;
    await touch('touchEnd');
    await layout();
    check(close(rect(slots()[1]).height, reservedSlot), 'Filling a timed slot caused a second layout jump');
    check(slots().length === 2 && slots()[1].querySelector('.daily-plan-text').textContent.includes('Multiple') &&
      slots()[1].querySelector('input').value === '09:30', 'Filling the slot lost task text or time');

    await begin();
    const beforePlan = rect(slots()[0]);
    await touch('touchMove', beforePlan.left + 16, beforePlan.top + 6);
    await wait(180);
    const yielded = rect(slots()[0]).top;
    await touch('touchEnd');
    await layout();
    check(slots().length === 3 && close(rect(slots()[0]).height, reserved) && close(rect(slots()[1]).top, yielded),
      'Inserted plan settled at a different height or position than its preview');

    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    frame.height = 400;
    await layout();
    const surface = doc.querySelector('#note-surface');
    surface.scrollTop = 0;
    const field = rows()[0].querySelector('textarea');
    field.focus();
    const bounds = rect(field);
    await mouse('mousePressed', bounds.left + 10, bounds.top + 12);
    await mouse('mouseMoved', bounds.left + 65, bounds.top + 12);
    await layout();
    check(!ghost() && field.selectionEnd > field.selectionStart, 'Editing text no longer supports range selection');
    await mouse('mouseReleased', bounds.left + 65, bounds.top + 12);
    const last = rect(rows()[1]);
    const edge = rect(surface).bottom - 4;
    await mouse('mousePressed', last.left + 18, last.top + 15);
    await mouse('mouseMoved', last.left + 18, edge);
    await wait(150);
    check(ghost() && surface.scrollTop > 0, 'An edge drag failed to continue scrolling');
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    await mouse('mouseReleased', last.left + 18, edge);
    check(!ghost() && !gap() && order().startsWith('Second'), 'Escape changed order or left a floating row');
  }, { pointerInput: true });
});
