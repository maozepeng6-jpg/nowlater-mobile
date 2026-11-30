const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { chrome, runMobileFixture } = require('./editor-browser.cjs');

async function exerciseHeadings() {
  const frame = document.querySelector('iframe');
  const pause = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const doc = () => frame.contentDocument;
  const row = () => doc().querySelector('.note-row');
  function check(ok, message) { if (!ok) throw Error(message); }
  async function resize(width) { frame.width = String(width); await pause(); }

  for (const editing of [false, true]) {
    if (editing) { row().querySelector('.line-display').click(); await pause(); }
    for (const width of [550, 320, 390]) {
      await resize(width);
      const button = row().querySelector('.heading-fold');
      const target = button.getBoundingClientRect();
      const centerY = target.top + target.height / 2;
      let heading;
      if (!editing) heading = row().querySelectorAll('.seg-heading')[1].getClientRects()[0];
      else {
        const editor = row().querySelector('textarea');
        const probe = doc().createElement('div');
        probe.className = editor.className + ' heading-mirror';
        probe.style.visibility = 'hidden';
        probe.append(editor.value.slice(0, editor.value.indexOf('实际标题')));
        const first = doc().createElement('span');
        first.textContent = '实';
        probe.append(first);
        editor.parentElement.append(probe);
        heading = first.getBoundingClientRect();
        probe.remove();
      }
      const mode = editing ? 'editing' : 'reading';
      check(Math.abs(centerY - (heading.top + heading.height / 2)) < 4, mode + ' heading height at ' + width);
      check(target.right <= heading.left + 2, mode + ' arrow must sit to the left at ' + width);
      const receiver = doc().elementFromPoint(target.left + target.width / 2, centerY);
      check(receiver?.closest('button') === button, mode + ' arrow hit target at ' + width);
      check(centerY > row().getBoundingClientRect().top + 50, 'arrow must clear introductory paragraphs');
    }
  }
  row().querySelector('.heading-fold').click();
  check(doc().querySelectorAll('.note-row').length === 3, 'collapse must stop at the next heading');
  check(row().querySelector('.heading-fold').getAttribute('aria-expanded') === 'false', 'collapsed accessibility state');
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
  frame.contentWindow.location.reload();
  await loaded;
  doc().querySelector('#m-close')?.click();
  check(doc().querySelectorAll('.note-row').length === 3, 'reloading must retain the fold');
  row().querySelector('.heading-fold').click();
  check(doc().querySelectorAll('.note-row').length === 5, 'expansion must return both hidden rows');
}

test('fold control follows the last actual heading as introductory text wraps, including during editing', {
  skip: !existsSync(chrome)
}, async () => {
  const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const line = (n, text, extra) => ({id: id(n), style:'plain', checked:false, text, ...extra});
  const lead = '上一个段落标题\n' + '这是很长的说明性普通正文，窄屏上会自动折行。'.repeat(3) + '\n';
  const page = {id:id(1), title:'Test', lines:[
    line(2, lead + '实际标题'.repeat(15), {headingStarts:[0, lead.length]}), line(3, 'child 1'),
    line(4, 'child 2'), line(5, 'next', {headingStarts:[0]}), line(6, 'next child')
  ]};
  await runMobileFixture(page, exerciseHeadings);
});
