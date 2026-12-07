const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { chrome, runMobileFixture } = require('./editor-browser.cjs');

async function exerciseMixedFormatStyleSplit() {
  const frame = document.querySelector('iframe');
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const cache = () => JSON.parse(win.localStorage.nowlater_pages_cache_v1).pages[0].lines;
  const editor = () => doc.querySelector('textarea.line-input');
  function check(ok, message) { if (!ok) throw Error(message); }

  doc.querySelector('.line-display').click();
  await tick();
  const ta = editor();
  const idx = ta.value.indexOf('Vibe');
  ta.setSelectionRange(idx, idx);
  ta.dispatchEvent(new win.Event('keyup'));
  await tick();

  doc.querySelector('[data-action="numbered"]').click();
  await tick();

  const lines = cache();
  const numbered = lines.filter(l => l.style === 'numbered');
  check(numbered.length === 1 && numbered[0].text === '什么是 Vibe Coding?',
    'numbered style splits away heading lines above and below: ' + JSON.stringify(lines));
  check(lines[0].style === 'plain' && lines[0].text === '序章' && Array.isArray(lines[0].headingStarts),
    'leading heading stays plain above numbered item');
  check(lines[2].style === 'plain' && lines[2].text.startsWith('第一章'),
    'trailing heading stays plain below numbered item');
}

test('numbered and checklist toolbar split across heading and bold boundaries on mobile', {
  skip: !existsSync(chrome)
}, async () => {
  const page = {
    id: '00000000-0000-4000-8000-000000000099',
    title: 'Mixed format split',
    lines: [{
      id: '00000000-0000-4000-8000-000000000100',
      style: 'plain',
      checked: false,
      bold: false,
      strike: false,
      later: false,
      text: '序章\n什么是 Vibe Coding?\n第一章：准备工具',
      headingStarts: [0, 20]
    }]
  };
  await runMobileFixture(page, exerciseMixedFormatStyleSplit);
});

async function exerciseCascadingBackspace() {
  const frame = document.querySelector('iframe');
  const doc = frame.contentDocument;
  const check = (cond, msg) => { if (!cond) throw new Error(msg); };
  const pressBackspace = (ta) => {
    const key = new frame.contentWindow.KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
    ta.dispatchEvent(key);
  };
  const payload = () => JSON.parse(doc.defaultView.localStorage.getItem('nowlater_pages_cache_v1')).pages[0].lines;

  const clickRow = (id) => doc.querySelector(`.note-row[data-line-id="${id}"] .line-display`).click();

  const ensureTa = (id) => {
    let input = doc.querySelector(`textarea.line-input[data-line-id="${id}"]`);
    if (!input) {
      clickRow(id);
      input = doc.querySelector(`textarea.line-input[data-line-id="${id}"]`);
    }
    return input;
  };

  // Start at start of item 2: first Backspace removes list number, keeps text & focus at 0.
  let lines = payload();
  let secondID = lines[2].id;
  let ta = ensureTa(secondID);
  ta.setSelectionRange(0, 0);
  pressBackspace(ta);
  lines = payload();
  check(lines.length === 3 && lines[2].style === 'plain' && lines[2].text === '乙',
    'Backspace at start of non-empty item 2 strips sequence number');
  check(doc.activeElement?.dataset?.lineId === secondID && doc.activeElement.selectionStart === 0,
    'focus stays at start of line after stripping sequence number');

  // Undo back to numbered item 2, clear its text, and cascade Backspace from empty 2. -> end of 1. -> heading.
  doc.getElementById('btn-undo').click();
  lines = payload();
  secondID = lines[2].id;
  const firstID = lines[1].id;
  const headID = lines[0].id;
  ta = ensureTa(secondID);
  ta.value = '';
  ta.setSelectionRange(0, 0);
  ta.dispatchEvent(new frame.contentWindow.Event('input', { bubbles: true }));
  pressBackspace(ta);

  lines = payload();
  check(lines.map((l) => l.id).join(',') === `${headID},${firstID}`,
    'Backspace on empty item 2 deletes item 2');
  check(doc.activeElement?.dataset?.lineId === firstID && doc.activeElement.selectionStart === 1,
    'focus moves to end of item 1 after deleting empty item 2');

  // Empty item 1 then Backspace to jump up to heading.
  ta = doc.querySelector(`textarea.line-input[data-line-id="${firstID}"]`);
  ta.value = '';
  ta.setSelectionRange(0, 0);
  ta.dispatchEvent(new frame.contentWindow.Event('input', { bubbles: true }));
  pressBackspace(ta);

  lines = payload();
  check(lines.map((l) => l.id).join(',') === `${headID}`,
    'Backspace on empty item 1 deletes item 1 and jumps to heading');
  check(doc.activeElement?.dataset?.lineId === headID && doc.activeElement.selectionStart === 2,
    'focus lands at end of heading after deleting item 1');
}

test('cascading Backspace deletes list numbers and steps upward to preceding lines on mobile', {
  skip: !existsSync(chrome)
}, async () => {
  const page = {
    id: '00000000-0000-4000-8000-000000000201',
    title: 'Cascading backspace',
    lines: [
      { id: '00000000-0000-4000-8000-000000000202', style: 'plain', checked: false, bold: false, strike: false, later: false, text: '序章', headingStarts: [0] },
      { id: '00000000-0000-4000-8000-000000000203', style: 'numbered', checked: false, bold: false, strike: false, later: false, text: '甲' },
      { id: '00000000-0000-4000-8000-000000000204', style: 'numbered', checked: false, bold: false, strike: false, later: false, text: '乙' }
    ]
  };
  await runMobileFixture(page, exerciseCascadingBackspace);
});
