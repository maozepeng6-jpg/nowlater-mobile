const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { chrome, runMobileFixture } = require('./editor-browser.cjs');

async function exerciseRules() {
  const frame = document.querySelector('iframe');
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const row = n => doc.querySelector('[data-line-id="' + id(n) + '"].note-row');
  const cache = () => JSON.parse(win.localStorage.nowlater_pages_cache_v1).pages[0].lines;
  const text = n => cache().find(line => line.id === id(n))?.text;
  const editor = () => doc.querySelector('textarea.line-input');
  const markers = n => row(n).querySelectorAll('.note-rule');
  function check(ok, message) { if (!ok) throw Error(message); }
  async function edit(n) { row(n).querySelector('.line-display').click(); await tick(); }
  async function press(key, props = {}) {
    const event = new win.KeyboardEvent('keydown', {key, bubbles:true, cancelable:true, ...props});
    editor().dispatchEvent(event);
    await tick();
    return event.defaultPrevented;
  }
  async function before(type) {
    const event = new win.InputEvent('beforeinput', {inputType:type, bubbles:true, cancelable:true});
    editor().dispatchEvent(event);
    await tick();
    return event.defaultPrevented;
  }
  const repeated = '-'.repeat(140);
  check(markers(2).length === 2 && markers(3).length === 0 && markers(4).length === 0, 'detect plain paragraphs only');
  const width = row(2).querySelector('.row-body').getBoundingClientRect().width;
  for (const bar of markers(2)) {
    check(Math.abs(bar.getBoundingClientRect().width - width) < 1, 'rule across the content width');
    check(win.getComputedStyle(bar, '::after').borderTopWidth === '1px', 'visible thin line');
  }
  const bar = markers(2)[0].getBoundingClientRect();
  const tapped = doc.elementFromPoint(bar.right - 4, bar.top + bar.height / 2);
  check(tapped.closest('.note-rule') === markers(2)[0], 'right edge of the rule is tappable');
  tapped.click();
  await tick();
  check(editor().selectionStart === 7, 'tapping an interior divider targets the divider itself');
  await press('Backspace');
  check(text(2).startsWith('甲\r\n\r乙'), 'deleting a tapped interior divider does not erase later text');
  await before('historyUndo');
  await edit(2);
  const raw = text(2);
  const field = editor().value;
  check(field === '甲\n-----\n乙\n-----\n丙', 'compact textarea line even after a long paste');
  check(markers(2).length === 2, 'live rules while editing');
  editor().setSelectionRange(field.indexOf('乙'), field.indexOf('乙'));
  check(await before('deleteContentBackward'), 'virtual keyboard consumes a previous rule');
  check(text(2) === '甲\r\n乙\u2028' + repeated + '\u2029丙', 'adjacent paragraphs and original delimiters preserved');
  check(await press('z', {metaKey:true}), 'one key undoes divider deletion');
  check(text(2) === raw, 'undo restores exact unmodified source');
  await edit(2);
  const at = editor().value.lastIndexOf('-----') + 2;
  editor().setSelectionRange(at, at + 1);
  await press('Backspace');
  check(text(2) === '甲\r\n-----\r乙\u2028\u2029丙', 'partial selection removes whole line of dashes');
  await edit(5);
  editor().setSelectionRange(0, 0);
  await before('deleteContentBackward');
  check(text(4) === '-----' && text(5) === '下一块', 'a checklist is not erased as a divider');
  await edit(7);
  editor().setSelectionRange(0, 0);
  await press('Backspace');
  check(!row(6) && text(7) === '最后', 'separate divider block erased in one key');
  await before('historyUndo');
  check(text(6) === '-----', 'software keyboard undo restores separate block');

  await edit(8);
  for (let i = 1; i <= 5; i++) {
    doc.execCommand('insertText', false, '-');
    check(markers(8).length === (i === 5 ? 1 : 0), 'live completion after dash ' + i);
  }
  await press('z', {metaKey:true});
  check(text(8) === '----', 'undo formation restores four literal dashes');
  await edit(8);
  doc.execCommand('insertText', false, '-');
  doc.execCommand('insertText', false, '\n继续');
  check(text(8) === '-----\n继续' && markers(8).length === 1, 'typing continues below separator');
  editor().setSelectionRange(5, 5);
  doc.execCommand('insertText', false, 'X');
  check(markers(8).length === 0 && text(8) === '-----X\n继续', 'adding inline text restores literal dashes');
  doc.querySelector('#btn-new-daily').click();
  await tick();
  doc.querySelector('.daily-notes .line-display').click();
  await tick();
  doc.execCommand('insertText', false, '早上\n-----\n下午');
  let journal = () => doc.querySelector('.daily-notes textarea');
  check(doc.querySelector('.daily-notes .note-rule'), 'daily notes display divider while editing');
  journal().setSelectionRange(9, 9);
  const back = new win.InputEvent('beforeinput', {inputType:'deleteContentBackward', bubbles:true,cancelable:true});
  journal().dispatchEvent(back);
  await tick();
  check(back.defaultPrevented && journal().value === '早上\n下午', 'daily note divider deletes in one keystroke');
  journal().dispatchEvent(new win.KeyboardEvent('keydown', {key:'z',metaKey:true,bubbles:true,cancelable:true}));
  await tick();
  check(doc.querySelector('.daily-notes .note-rule'), 'undo restores divider in the daily notes');

}

test('plain note dividers render at five hyphens, delete atomically and survive undo and editing', {
  skip: !existsSync(chrome)
}, async () => {
  const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const line = (n, text, style = 'plain') => ({id:id(n), style, checked:false, text});
  const page = {id:id(1), title:'Rule fixture', lines:[
    line(2, '甲\r\n-----\r乙\u2028' + '-'.repeat(140) + '\u2029丙'),
    line(3, '----\n09:00-----10:00\n -----\n—–———\n/////'), line(4, '-----', 'checklist'),
    line(5, '下一块'), line(6, '-----'), line(7, '最后'), line(8, '')
  ]};
  await runMobileFixture(page, exerciseRules);
});
