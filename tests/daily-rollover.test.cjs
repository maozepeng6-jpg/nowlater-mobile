const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { chrome, runMobileFixture } = require('./editor-browser.cjs');

async function exerciseRollover() {
  const win = document.querySelector('iframe').contentWindow;
  const doc = win.document;
  const NativeDate = win.Date;
  let virtualTime = 0, realTime = 0;
  const travelTo = value => { virtualTime = new NativeDate(value).getTime(); realTime = NativeDate.now(); };
  win.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [virtualTime + NativeDate.now() - realTime])); }
    static now() { return new win.Date().valueOf(); }
  };
  function check(value, label) { if (!value) throw Error(label); }
  const records = () => JSON.parse(win.localStorage.nowlater_pages_cache_v1).pages[0].dailyRecords;
  const date = () => doc.querySelector('#today-date').dateTime;
  const edit = (field, value) => {
    field.value = value;
    field.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  const plan = () => doc.querySelector('.daily-columns section textarea');

  travelTo('2026-12-04T23:59:59.600');
  win.dispatchEvent(new win.Event('pageshow'));
  check(date() === '2026-12-04', 'returning from sleep refreshes to Friday');
  edit(plan(), 'Friday 23:59');
  for (let i = 0; date() === '2026-12-04' && i < 40; i++) await new Promise(resolve => setTimeout(resolve, 30));
  check(date() === '2026-12-05' && !plan().value, 'foreground timer refreshes at local midnight');
  check(Object.keys(records()).join() === '2026-12-04', 'crossing midnight creates no weekend entry');

  const suspendedField = plan();
  travelTo('2026-12-07T09:15:00');
  doc.dispatchEvent(new win.Event('visibilitychange'));
  check(date() === '2026-12-07' && plan().value === '', 'Monday opens without Friday plan');
  check(Object.keys(records()).join() === '2026-12-04', 'returning on Monday only carries an in-memory draft');
  edit(suspendedField, 'queued stale Saturday update');
  check(!records()['2026-12-05'], 'a queued event from a stale editor cannot create a weekend entry');
  edit(plan(), 'Monday plan');
  check(records()['2026-12-07'].day.planned[0].text === 'Monday plan', 'first actual Monday input saves on Monday');
  const picker = doc.querySelector('.daily-history select');
  picker.value = '2026-12-04';
  picker.dispatchEvent(new win.Event('change'));
  edit(plan(), 'Friday correction');
  check(records()['2026-12-04'].day.planned[0].text === 'Friday correction', 'intentionally selected history stays editable');
  check(Object.keys(records()).sort().join() === '2026-12-04,2026-12-07', 'idle days remain absent');
}

test('local midnight and foreground catch-up preserve only edited dates over a weekend', {
  skip: !existsSync(chrome)
}, async () => {
  await runMobileFixture({ id:'00000000-0000-4000-8000-000000000002', pageKind:'dailyPlanner', title:'Daily',
    lines:[{ id:'10000000-0000-4000-8000-000000000001', text:'', style:'plain' }] }, exerciseRollover);
});
