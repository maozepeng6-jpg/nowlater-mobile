const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { chrome, runMobileFixture } = require('./editor-browser.cjs');

test('Daily toolbar actions follow the last editor through pointer and keyboard focus changes', {
  skip: !existsSync(chrome)
}, async () => {
  await runMobileFixture({
    id: '00000000-0000-4000-8000-000000000002', pageKind: 'dailyPlanner', title: 'Daily',
    lines: [{ id: '10000000-0000-4000-8000-000000000001', text: '', style: 'plain' }]
  }, async () => {
    const win = document.querySelector('iframe').contentWindow;
    const doc = win.document;
    const task = () => doc.querySelector('.daily-task textarea');
    const notes = () => doc.querySelector('.daily-notes textarea.line-input');
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const day = () => JSON.parse(win.localStorage.nowlater_pages_cache_v1).pages[0]
      .dailyRecords[doc.querySelector('#today-date').dateTime].day;
    const edit = (field, value) => {
      field.focus();
      field.value = value;
      field.dispatchEvent(new win.Event('input', { bubbles: true }));
    };
    function press(control, takesFocus) {
      control.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
      if (takesFocus) control.focus();
      control.dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 1 }));
    }
    const tool = action => doc.querySelector('#toolbar [data-action="' + action + '"]');
    const frame = () => new Promise(resolve => win.requestAnimationFrame(resolve));
    edit(task(), 'Task');
    doc.querySelector('.daily-notes .line-display').click();
    await frame();
    edit(notes(), 'Notes');
    // Keep an existing note editor open while moving among the rest of the planner.
    for (const column of doc.querySelectorAll('.daily-columns section')) {
      for (const previous of [task, notes]) {
        for (const takesFocus of [false, true]) {
          previous().focus();
          const time = column.querySelector('.daily-time-value');
          press(time, takesFocus);
          const before = JSON.stringify(day());
          press(tool('checklist'), !takesFocus);
          tool('bold').click();
          check(JSON.stringify(day()) === before, 'A time selection followed by formatting changed unrelated text');
        }
      }
      for (const control of [column.querySelector('textarea') || column.querySelector('.daily-interval'), column.querySelector('input.daily-time-value')]) {
        control.focus();
        const before = JSON.stringify(day());
        tool('checklist').focus();
        tool('checklist').click();
        check(JSON.stringify(day()) === before, 'Keyboard navigation from an interval formatted another editor');
      }
    }
    for (const selector of ['.daily-history select', '.daily-section-heading', '#today-date']) {
      task().focus();
      press(doc.querySelector(selector), false);
      const before = JSON.stringify(day());
      press(tool('checklist'), true);
      check(JSON.stringify(day()) === before, 'Non-editor click retained a stale task at ' + selector);
    }
    task().focus();
    tool('checklist').focus();
    tool('checklist').click();
    check(Boolean(doc.querySelector('.daily-task .daily-mark')), 'Keyboard toolbar activation lost the active task');
    const before = JSON.stringify(day());
    press(tool('table'), true);
    check(JSON.stringify(day()) === before, 'Task formatting inserted a table into Notes');
    notes().focus();
    press(tool('checklist'), true);
    check(day().noteLines[0].style === 'checklist' && day().tasks[0].isChecklist, 'The note editor lost its toolbar target');
  });
});
