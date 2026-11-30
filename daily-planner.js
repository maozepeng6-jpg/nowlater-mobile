'use strict';

const DailyPlanner = (() => {
  const copy = value => JSON.parse(JSON.stringify(value));
  const pad = value => String(value).padStart(2, '0');
  const dateKey = (date = new Date()) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const clock = value => value == null ? '—' : `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
  function formatDate(key, lang, short = false) {
    return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
      ...(short ? {} : { year: 'numeric' }), month: short ? 'numeric' : 'long',
      day: 'numeric', weekday: short ? 'short' : 'long'
    }).format(new Date(key + 'T12:00:00'));
  }

  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function validRecord(key, record) {
    const day = record?.day;
    if (!day || !Number.isFinite(record.updatedAt) || day.dateID !== key ||
        typeof day.notes !== 'string' || (day.pageTitle != null && typeof day.pageTitle !== 'string') ||
        !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    const noon = new Date(key + 'T12:00:00Z');
    if (!Number.isFinite(noon.getTime()) || noon.toISOString().slice(0, 10) !== key) return false;
    const minute = value => value == null || (Number.isInteger(value) && value >= 0 && value < 1440);
    function entries(items, valid) {
      if (!Array.isArray(items)) return false;
      const ids = new Set();
      return items.every(item => {
        if (!item || typeof item.id !== 'string' || !uuidPattern.test(item.id) ||
            typeof item.text !== 'string' || !valid(item)) return false;
        const id = item.id.toUpperCase();
        if (ids.has(id)) return false;
        ids.add(id);
        return true;
      });
    }
    const interval = item => minute(item.startMinute) && minute(item.endMinute);
    return entries(day.tasks, item => typeof item.done === 'boolean') &&
      entries(day.planned, interval) && entries(day.actual, interval);
  }

  function recordMap(records) {
    return records && typeof records === 'object' && !Array.isArray(records) ? records : {};
  }

  function savedDates(records) {
    return Object.entries(recordMap(records)).filter(([key, value]) => validRecord(key, value)).map(([key]) => key);
  }

  function mergeRecords(local, remote) {
    const records = Object.assign(Object.create(null), recordMap(local));
    for (const [key, value] of Object.entries(recordMap(remote))) {
      const previous = records[key];
      // Preserve unreadable entries verbatim until either device supplies a valid copy.
      if (!validRecord(key, previous) || (validRecord(key, value) && value.updatedAt >= previous.updatedAt)) {
        records[key] = value;
      }
    }
    return records;
  }

  function dayFor(page, key) {
    const records = recordMap(page.dailyRecords);
    if (validRecord(key, records[key])) return copy(records[key].day);
    const previous = savedDates(records).filter(date => date < key).sort().pop();
    const tasks = previous ? records[previous].day.tasks.filter(task => !task.done && task.text.trim()) : [];
    return { dateID: key, ...(page.title ? { pageTitle: page.title } : {}),
      tasks: copy(tasks), planned: [], actual: [], notes: '' };
  }

  function meaningful(day) {
    const interval = item => item.startMinute != null || item.endMinute != null || item.text.trim();
    return { ...day, tasks: day.tasks.filter(item => item.done || item.text.trim()),
      planned: day.planned.filter(interval), actual: day.actual.filter(interval),
      notes: day.notes.trim() ? day.notes : '' };
  }

  function plainText(day, lang) {
    const zh = lang === 'zh';
    const timing = item => {
      if (item.startMinute == null && item.endMinute == null) return item.text;
      const next = item.startMinute != null && item.endMinute != null && item.endMinute < item.startMinute;
      return (clock(item.startMinute) + '–' + clock(item.endMinute)
        + (next ? (zh ? '（次日）' : ' (+1 day)') : '') + ' ' + item.text).trimEnd();
    };
    const section = (name, lines) => [name, ...lines].join('\n');
    const clean = meaningful(day);
    return [formatDate(day.dateID, lang),
      section(zh ? '待办' : 'Tasks', clean.tasks.map((task, i) => `${i + 1}. ${task.done ? '☑' : '☐'} ${task.text}`)),
      section(zh ? '计划' : 'Planned', clean.planned.map(timing)),
      section(zh ? '实际' : 'Actual', clean.actual.map(timing)),
      section(zh ? '随写' : 'Notes', clean.notes ? [clean.notes] : [])].join('\n\n') + '\n';
  }

  function editor({ page, lang, uuid, stamp, save, modal, close, serialize }) {
    let selected = null;
    let snapshot = null;
    let lastToday = dateKey();
    let updateDates = null;
    const drafts = new Map();
    const label = (zh, en) => lang() === 'zh' ? zh : en;
    function element(tag, classes, text) {
      const node = document.createElement(tag);
      if (classes) node.className = classes;
      if (text != null) node.textContent = text;
      return node;
    }
    function button(classes, text, title, click) {
      const node = element('button', classes, text);
      node.type = 'button';
      node.title = title;
      node.setAttribute('aria-label', title);
      node.onclick = click;
      return node;
    }
    function session(owner, key) {
      const id = owner.id + '/' + key;
      const base = dayFor(owner, key);
      delete base.pageTitle;
      const signature = serialize(base);
      let draft = drafts.get(id);
      if (!draft || draft.signature !== signature) {
        draft = { day: { ...base }, signature };
        drafts.set(id, draft);
      }
      return draft;
    }
    function makeItem(group) {
      return group === 'tasks' ? { id: uuid(), text: '', done: false } : { id: uuid(), text: '' };
    }

    function render(force = false) {
      const owner = page();
      const host = document.getElementById('daily-editor');
      const today = dateKey();
      const key = selected?.pageID === owner.id && validRecord(selected.key, owner.dailyRecords?.[selected.key]) ? selected.key : today;
      const draft = session(owner, key);
      const signature = serialize([owner.id, key, today, draft.day, lang()]);
      if (!force && snapshot === signature && host.childElementCount) { updateDates?.(); return; }
      const before = document.activeElement;
      const focus = host.contains(before) ? before.dataset.focus : null;
      const selection = focus && typeof before.selectionStart === 'number' ? [before.selectionStart, before.selectionEnd] : null;
      if (focus) before.blur();
      host.replaceChildren();
      const day = draft.day;
      for (const group of ['tasks', 'planned', 'actual']) {
        if (!day[group].length) day[group].push(makeItem(group));
      }
      function commit(change) {
        const current = page();
        if (current.id !== owner.id || current.pageKind !== 'dailyPlanner' || !host.isConnected ||
            session(current, key) !== draft) return false;
        const original = serialize(meaningful(day));
        change(day);
        const clean = meaningful(day);
        if (serialize(clean) !== original) {
          if (current.title) clean.pageTitle = current.title;
          const old = current.dailyRecords?.[key];
          current.dailyRecords = recordMap(current.dailyRecords);
          current.dailyRecords[key] = { day: copy(clean), updatedAt: stamp(Number.isFinite(old?.updatedAt) ? old.updatedAt : null) };
          const persisted = { ...clean };
          delete persisted.pageTitle;
          draft.signature = serialize(persisted);
          save();
          if (!validRecord(key, old)) updateArchive();
        }
        snapshot = serialize([owner.id, key, today, day, lang()]);
        return true;
      }
      function textArea(value, hint, focusKey, changed, multiline = false) {
        const input = element('textarea', 'daily-input' + (multiline ? ' daily-notes' : ''));
        input.rows = multiline ? 4 : 1;
        input.value = value;
        input.placeholder = hint;
        input.setAttribute('aria-label', hint);
        input.dataset.focus = focusKey;
        function fit() { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; }
        input.oninput = () => { changed(input.value); fit(); };
        requestAnimationFrame(fit);
        return input;
      }
      function focusField(id) {
        const input = [...host.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === id);
        if (input) input.focus({ preventScroll: true });
        return input;
      }
      function add(group) {
        const empty = day[group].find(item => !item.text.trim() && !item.done && item.startMinute == null && item.endMinute == null);
        const item = empty || makeItem(group);
        if (!empty) commit(day => day[group].push(item));
        render(true);
        const input = focusField(item.id);
        input?.scrollIntoView({ block: 'nearest' });
      }
      function section(group, name) {
        const block = element('section', 'daily-section');
        const header = element('div', 'daily-section-heading');
        header.append(element('h2', '', name));
        if (group !== 'notes') header.append(button('daily-action', '+', label('添加', 'Add ') + name, () => add(group)));
        block.append(header);
        return block;
      }
      function remove(group, item) {
        return button('daily-action daily-remove', '×', label('删除', 'Delete'), () => {
          commit(day => { day[group] = day[group].filter(row => row.id !== item.id); });
          render(true);
        });
      }
      const taskList = section('tasks', label('待办', 'Tasks'));
      function taskRow(item, index) {
        const row = element('div', 'daily-task' + (item.done ? ' finished' : ''));
        row.dataset.task = item.id;
        const mark = button('daily-mark', item.done ? '✓' : String(index + 1),
          label('切换完成，拖动调整顺序', 'Toggle completion, drag to reorder'), () => {
            if (suppressClick) return;
            commit(() => { item.done = !item.done; });
            render(true);
          });
        mark.setAttribute('aria-pressed', String(item.done));
        let pointer = null, start = 0, dragging = false, suppressClick = false;
        mark.onpointerdown = event => {
          if (!event.isPrimary || event.button !== 0) return;
          pointer = event.pointerId; start = event.clientY; dragging = false; suppressClick = false;
          mark.setPointerCapture(pointer);
        };
        function moveTo(index) {
          commit(day => {
            const rows = day.tasks;
            const from = rows.findIndex(task => task.id === item.id);
            if (from >= 0 && from !== index) rows.splice(index, 0, rows.splice(from, 1)[0]);
          });
          render(true);
        }
        mark.onkeydown = event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          moveTo(Math.max(0, Math.min(day.tasks.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1))));
          host.querySelector('[data-task="' + item.id + '"] .daily-mark')?.focus();
        };
        mark.onpointermove = event => {
          if (event.pointerId !== pointer || (!dragging && Math.abs(event.clientY - start) < 5)) return;
          dragging = true; row.classList.add('moving');
          const surface = document.getElementById('note-surface');
          const rect = surface.getBoundingClientRect();
          if (event.clientY < rect.top + 32) surface.scrollTop -= 12;
          if (event.clientY > rect.bottom - 32) surface.scrollTop += 12;
          const target = [...taskList.querySelectorAll('[data-task]')].find(node => {
            const box = node.getBoundingClientRect();
            return event.clientY >= box.top && event.clientY <= box.bottom;
          });
          if (target && target !== row) {
            const after = !!(row.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING);
            if (after) target.after(row); else target.before(row);
            if (!mark.hasPointerCapture(pointer)) mark.setPointerCapture(pointer);
          }
        };
        const end = (event, cancel) => {
          if (pointer == null || event.pointerId !== pointer) return;
          pointer = null;
          if (!dragging) return;
          suppressClick = true;
          row.classList.remove('moving');
          if (cancel) render(true);
          else moveTo([...taskList.querySelectorAll('[data-task]')].indexOf(row));
        };
        mark.onpointerup = event => end(event, false);
        mark.onpointercancel = event => end(event, true);
        const input = textArea(item.text, label('待办事项', 'Task'), item.id, text => commit(() => { item.text = text; }));
        row.append(mark, input, remove('tasks', item));
        return row;
      }
      day.tasks.forEach((item, index) => taskList.append(taskRow(item, index)));
      host.append(taskList);
      const columns = element('div', 'daily-columns');
      for (const group of ['planned', 'actual']) {
        const block = section(group, group === 'planned' ? label('计划', 'Planned') : label('实际', 'Actual'));
        for (const item of day[group]) {
          const row = element('div', 'daily-interval');
          const times = element('div', 'daily-times');
          for (const prop of ['startMinute', 'endMinute']) {
            if (prop === 'endMinute') times.append(element('span', '', '–'));
            const name = prop === 'startMinute' ? label('开始时间', 'Start time') : label('结束时间', 'End time');
            const time = button('daily-time', item[prop] == null ? '--:--' : clock(item[prop]), name, () => {
              const matches = () => page().id === owner.id && (selected?.key === key || dateKey() === key);
              pickTime(name, item[prop], value => {
                if (!matches()) return;
                commit(() => { if (value == null) delete item[prop]; else item[prop] = value; });
                render(true);
              }, modal, close, label);
            });
            time.dataset.endpoint = prop;
            times.append(time);
          }
          times.append(remove(group, item));
          row.append(times, textArea(item.text, group === 'planned' ? label('计划内容', 'Plan') : label('实际内容', 'Actual activity'),
            item.id, text => commit(() => { item.text = text; })));
          block.append(row);
        }
        columns.append(block);
      }
      host.append(columns);
      const notes = section('notes', label('随写', 'Notes'));
      notes.append(textArea(day.notes, label('随写备注', 'Write a note'), 'notes', text => commit(day => { day.notes = text; }), true));
      host.append(notes);
      const history = element('label', 'daily-history');
      history.append(element('span', '', label('每日文档', 'Daily archive')));
      const dates = element('select');
      history.append(dates);
      host.append(history);
      function updateArchive() {
        const keys = [today, ...savedDates(page().dailyRecords).filter(id => id !== today).sort().reverse()];
        dates.replaceChildren(...keys.map(date => new Option((date === today ? label('今天 · ', 'Today · ') : '') + date, date)));
        dates.value = key;
      }
      updateDates = updateArchive;
      updateArchive();
      dates.onchange = () => {
        selected = dates.value === dateKey() ? null : { pageID: owner.id, key: dates.value };
        render(true);
        document.getElementById('note-surface').scrollTop = 0;
      };
      snapshot = serialize([owner.id, key, today, day, lang()]);
      if (focus) {
        const input = focusField(focus);
        if (input && selection) input.setSelectionRange(...selection);
      }
    }
    return { render, editingChanged(next) {
      const owner = page();
      if (!document.activeElement?.closest('#daily-editor textarea')) return false;
      if (!next || owner.id !== next.id || next.pageKind !== 'dailyPlanner') return true;
      const key = selected?.pageID === owner.id ? selected.key : dateKey();
      return serialize(dayFor(owner, key)) !== serialize(dayFor(next, key));
    }, tick() { const now = dateKey(); if (now === lastToday) return false; lastToday = now; return true; },
      reset() { selected = null; snapshot = null; } };
  }

  function pickTime(title, minute, change, modal, close, label) {
    modal('<h3 class="modal-title" id="daily-time-title"></h3><div class="daily-clock-picker"></div><div class="btn-row" id="daily-clock-actions"></div>');
    document.getElementById('daily-time-title').textContent = title;
    const container = document.querySelector('.daily-clock-picker');
    const now = new Date();
    const selects = [24, 60].map((length, index) => {
      const select = document.createElement('select');
      select.setAttribute('aria-label', index ? label('分钟', 'Minute') : label('小时', 'Hour'));
      for (let n = 0; n < length; n++) select.add(new Option(pad(n), String(n)));
      select.value = String(minute == null ? (index ? now.getMinutes() : now.getHours()) : (index ? minute % 60 : Math.floor(minute / 60)));
      if (index) container.append(':');
      container.append(select);
      return select;
    });
    const actions = document.getElementById('daily-clock-actions');
    for (const [action, text] of [['clear', label('清除', 'Clear')], ['cancel', label('取消', 'Cancel')], ['save', label('确定', 'Set')]]) {
      const button = document.createElement('button');
      button.className = 'btn' + (action === 'save' ? ' primary' : '');
      button.textContent = text;
      button.dataset.clock = action;
      button.onclick = () => {
        close();
        if (action !== 'cancel') change(action === 'clear' ? null : Number(selects[0].value) * 60 + Number(selects[1].value));
      };
      actions.append(button);
    }
  }
  return { editor, dateKey, formatDate, mergeRecords, dayFor, meaningful, plainText };
})();
