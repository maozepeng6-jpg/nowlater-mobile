const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { chrome, runMobileFixture } = require('./editor-browser.cjs');

async function exerciseTagFolders() {
  const frame = document.querySelector('iframe');
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  const check = (cond, msg) => { if (!cond) throw new Error(msg); };
  const payload = () => JSON.parse(win.localStorage.getItem('nowlater_pages_cache_v1'));

  const parentID = '00000000-0000-4000-8000-000000000301';
  doc.getElementById('btn-add-page').click();
  let childID = payload().currentPageID;
  check(childID && childID !== parentID, 'adding page switches to new tab');
  doc.querySelector(`#tabs-scroll .page-tab[data-page-id="${childID}"]`).click();
  doc.getElementById('page-title-input').value = 'vibecoding一年级';
  doc.getElementById('p-save').click();

  const parentTab = doc.querySelector(`#tabs-scroll .page-tab[data-page-id="${parentID}"]`);
  const childTab = doc.querySelector(`#tabs-scroll .page-tab[data-page-id="${childID}"]`);
  check(parentTab && childTab, 'both root tabs render initially');
  check(!doc.querySelector('.folder-arrow'), 'non-folder tabs do not show trailing arrow');
  check(doc.getElementById('sub-tabs-bar').classList.contains('hidden'), 'sub-tab bar hidden before folder exists');

  const pRect = parentTab.getBoundingClientRect();
  const cRect = childTab.getBoundingClientRect();
  const startX = cRect.left + cRect.width / 2;
  const startY = cRect.top + cRect.height / 2;
  const targetX = pRect.left + pRect.width / 2;
  const targetY = pRect.top + pRect.height / 2;

  childTab.dispatchEvent(new win.PointerEvent('pointerdown', {
    pointerType: 'mouse', button: 0, clientX: startX, clientY: startY, bubbles: true
  }));
  win.dispatchEvent(new win.PointerEvent('pointermove', {
    pointerType: 'mouse', clientX: startX - 10, clientY: startY, bubbles: true
  }));
  // Edge of parent tab shows vertical insertion line without shifting targets.
  const leftEdgeX = pRect.left + 2;
  win.dispatchEvent(new win.PointerEvent('pointermove', {
    pointerType: 'mouse', clientX: leftEdgeX, clientY: targetY, bubbles: true
  }));
  check(Boolean(doc.querySelector('#tabs-scroll .tab-insert-line')) && !parentTab.classList.contains('drop-target'),
    'hovering tab edge previews vertical insertion line instead of folder highlight');

  win.dispatchEvent(new win.PointerEvent('pointermove', {
    pointerType: 'mouse', clientX: targetX, clientY: targetY, bubbles: true
  }));
  check(parentTab.classList.contains('drop-target') && !doc.querySelector('#tabs-scroll .tab-insert-line'),
    'hovering tab center highlights target folder and hides insertion line');

  win.dispatchEvent(new win.PointerEvent('pointerup', {
    pointerType: 'mouse', clientX: targetX, clientY: targetY, bubbles: true
  }));

  const data = payload();
  const child = data.pages.find((p) => p.id === childID);
  check(child.parentID === parentID,
    'dropping tab onto center absorbs it as child of target folder');

  const rootFolderBtn = doc.querySelector(`#tabs-scroll .page-tab[data-page-id="${parentID}"]`);
  check(Boolean(rootFolderBtn.querySelector('.folder-arrow')),
    'folder tab shows trailing chevron arrow at right edge');
  check(!doc.getElementById('sub-tabs-bar').classList.contains('hidden'),
    'sub-tab strip opens cleanly under folder');
  const subBtns = [...doc.querySelectorAll('#sub-tabs-scroll .page-tab')];
  check(subBtns.length === 2 && subBtns[1].dataset.pageId === childID,
    'sub-tab strip shows parent and absorbed child tab');

  // Add a sub-tab with the + button inside folder strip.
  doc.getElementById('btn-add-subpage').click();
  check(payload().pages.filter((p) => p.parentID === parentID).length === 2,
    '+ button creates a new child sub-tab inside the active folder');

  // Drag child upward out of sub-tab bar to unnest it back to top-level.
  const subChild = doc.querySelector(`#sub-tabs-scroll .page-tab[data-page-id="${childID}"]`);
  const sRect = subChild.getBoundingClientRect();
  const sx = sRect.left + sRect.width / 2;
  const sy = sRect.top + sRect.height / 2;
  const upY = doc.getElementById('sub-tabs-scroll').getBoundingClientRect().top - 24;
  subChild.dispatchEvent(new win.PointerEvent('pointerdown', {
    pointerType: 'mouse', button: 0, clientX: sx, clientY: sy, bubbles: true
  }));
  win.dispatchEvent(new win.PointerEvent('pointermove', {
    pointerType: 'mouse', clientX: sx, clientY: upY, bubbles: true
  }));
  win.dispatchEvent(new win.PointerEvent('pointerup', {
    pointerType: 'mouse', clientX: sx, clientY: upY, bubbles: true
  }));
  const afterUnnest = payload().pages.find((p) => p.id === childID);
  check(!afterUnnest.parentID, 'dragging sub-tab upward restores it as a top-level tab');
}

test('tag tabs absorb into folders with trailing arrow and unnest cleanly on mobile', {
  skip: !existsSync(chrome)
}, async () => {
  const page = {
    id: '00000000-0000-4000-8000-000000000301',
    title: '产品库',
    lines: [{ id: '00000000-0000-4000-8000-000000000311', style: 'plain', checked: false, bold: false, strike: false, later: false, text: '产品内容' }]
  };
  await runMobileFixture(page, exerciseTagFolders);
});
