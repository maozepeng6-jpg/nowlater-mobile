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
    const interval = item => minute(item.startMinute) && minute(item.endMinute) &&
      (item.taskID == null || typeof item.taskID === 'string' && uuidPattern.test(item.taskID));
    return entries(day.tasks, item => typeof item.done === 'boolean' && (item.isChecklist == null || typeof item.isChecklist === 'boolean')) &&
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
    const tasks = previous ? records[previous].day.tasks.filter(task => task.isChecklist !== false && !task.done && task.text.trim()) : [];
    return { dateID: key, ...(page.title ? { pageTitle: page.title } : {}),
      tasks: copy(tasks), planned: [], actual: [], notes: '' };
  }

  function meaningful(day) {
    const interval = item => item.startMinute != null || item.endMinute != null || item.text.trim();
    const tasks = day.tasks.filter(item => item.done || item.text.trim());
    const planned = day.planned.map(item => {
      if (!item.taskID || linkedTask(tasks, item)) return item;
      const detached = { ...item };
      delete detached.taskID;
      return detached;
    });
    const clean = { ...day, tasks, planned: planned.filter(item => item.taskID || interval(item)),
      actual: day.actual.filter(interval) };
    if (!usableNoteLines(day)) {
      delete clean.noteLines;
      if (!day.notes.trim()) clean.notes = '';
    }
    return clean;
  }

  function linkedTask(tasks, interval) {
    return interval.taskID && tasks.find(task => task.id.toLowerCase() === interval.taskID.toLowerCase());
  }

  function markText(task) {
    return task && task.isChecklist !== false ? (task.done ? '☑ ' : '☐ ') : '';
  }

  function plainText(day, lang) {
    const zh = lang === 'zh';
    const timing = (item, task) => {
      const text = markText(task) + item.text;
      if (item.startMinute == null && item.endMinute == null) return text;
      const next = item.startMinute != null && item.endMinute != null && item.endMinute < item.startMinute;
      return (clock(item.startMinute) + '–' + clock(item.endMinute)
        + (next ? (zh ? '（次日）' : ' (+1 day)') : '') + ' ' + text).trimEnd();
    };
    const section = (name, lines) => [name, ...lines].join('\n');
    const clean = meaningful(day);
    return [formatDate(day.dateID, lang),
      section(zh ? '待办' : 'Tasks', clean.tasks.map(task => markText(task) + task.text)),
      section(zh ? '计划' : 'Planned', clean.planned.map(item => timing(item, linkedTask(clean.tasks, item)))),
      section(zh ? '实际' : 'Actual', clean.actual.map(item => timing(item))),
      section(zh ? '随写' : 'Notes', clean.notes ? [clean.notes] : [])].join('\n\n') + '\n';
  }

  function notesText(lines) {
    return lines.map(line => {
      if (!line.table) return line.text;
      const table = line.table;
      const cells = new Map(table.cells.map(cell => [cell.row + '/' + cell.column, cell.text]));
      return table.rowHeights.map((_, r) => table.columnWidths.map((_, c) => cells.get(r + '/' + c) || '').join('\t')).join('\n');
    }).join('\n');
  }

  function usableNoteLines(day) {
    const lines = day.noteLines;
    if (!Array.isArray(lines) || !lines.length) return false;
    const ids = new Set();
    for (const line of lines) {
      if (!line || !uuidPattern.test(line.id) || ids.has(line.id.toUpperCase()) || typeof line.text !== 'string') return false;
      ids.add(line.id.toUpperCase());
      if (line.table && (!Array.isArray(line.table.rowHeights) || !Array.isArray(line.table.columnWidths) ||
          !Array.isArray(line.table.cells) || !line.table.cells.every(cell => cell && typeof cell.text === 'string'))) return false;
    }
    return notesText(lines) === day.notes;
  }

  function editor({ page, lang, uuid, stamp, save, serialize, mountNotes, historyChanged }) {
    let selected = null;
    let snapshot = null;
    let lastToday = dateKey();
    let updateDates = null;
    const drafts = new Map();
    const histories = new Map();
    let activeHistory = null;
    let restore = null, toggleTaskStyle = null;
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
        if (draft) histories.delete(id);
        draft = { day: { ...base }, signature, unmarked: new Set() };
        drafts.set(id, draft);
      }
      return draft;
    }
    function makeItem(group) {
      return group === 'tasks' ? { id: uuid(), text: '', done: false, isChecklist: false } : { id: uuid(), text: '' };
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
      const historyKey = owner.id + '/' + key;
      if (!histories.has(historyKey)) histories.set(historyKey, { undo: [], redo: [] });
      activeHistory = histories.get(historyKey);
      function commit(change, restoring = false) {
        const current = page();
        if (current.id !== owner.id || current.pageKind !== 'dailyPlanner' || !host.isConnected ||
            session(current, key) !== draft) return false;
        if (key !== dateKey() && !(selected?.pageID === owner.id && selected.key === key)) return false;
        const previous = meaningful(day);
        const original = serialize(previous);
        const taskCount = day.tasks.length;
        change(day);
        if (day.tasks.length < taskCount) {
          for (const slot of day.planned) {
            if (slot.taskID && !linkedTask(day.tasks, slot)) delete slot.taskID;
          }
        }
        const clean = meaningful(day);
        if (serialize(clean) !== original) {
          if (!restoring) {
            activeHistory.undo.push(JSON.parse(original));
            if (activeHistory.undo.length > 60) activeHistory.undo.shift();
            activeHistory.redo = [];
            historyChanged();
          }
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
      restore = action => {
        const from = activeHistory[action];
        if (!from.length) return;
        const before = from.pop();
        const opposite = action === 'undo' ? 'redo' : 'undo';
        activeHistory[opposite].push(copy(meaningful(day)));
        commit(day => {
          delete day.noteLines;
          Object.assign(day, copy(before));
        }, true);
        render(true);
        historyChanged();
      };
      function textArea(value, accessibleName, focusKey, changed, multiline = false) {
        const input = element('textarea', 'daily-input' + (multiline ? ' daily-notes' : ''));
        input.rows = multiline ? 4 : 1;
        input.value = value;
        input.setAttribute('aria-label', accessibleName);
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
      function section(name) {
        const block = element('section', 'daily-section');
        const header = element('div', 'daily-section-heading');
        header.append(element('h2', '', name));
        block.append(header);
        return block;
      }
      function rowInput(group, item, row, accessibleName) {
        if (item.text) draft.unmarked.delete(item.id);
        row.classList.toggle('is-unmarked', draft.unmarked.has(item.id));
        const input = textArea(item.text, accessibleName, item.id, text => {
          if (!commit(() => { item.text = text; })) return;
          if (text && draft.unmarked.delete(item.id)) row.classList.remove('is-unmarked');
        });
        function placeCaret(target, atEnd) {
          const field = focusField(target.id);
          if (!field) return;
          const offset = atEnd ? field.value.length : 0;
          field.setSelectionRange(offset, offset);
          field.scrollIntoView({ block: 'nearest' });
        }
        function split(event) {
          event.preventDefault();
          const next = makeItem(group);
          if (group === 'tasks') next.isChecklist = item.isChecklist !== false;
          const before = input.value.slice(0, input.selectionStart);
          next.text = input.value.slice(input.selectionEnd);
          if (!commit(day => {
            const index = day[group].indexOf(item);
            if (index < 0) return;
            item.text = before;
            day[group].splice(index + 1, 0, next);
          })) return;
          render(true);
          placeCaret(next, false);
        }
        function backspace(event) {
          // Let the native text system delete selections and whole Unicode graphemes.
          if (input.selectionStart !== 0 || input.selectionEnd !== 0) return;
          const rows = day[group];
          const index = rows.indexOf(item);
          if (index < 0) return;
          event.preventDefault();
          if (input.value) {
            if (index > 0) placeCaret(rows[index - 1], true);
            return;
          }
          if ((group !== 'tasks' || item.isChecklist !== false) && !draft.unmarked.has(item.id)) {
            draft.unmarked.add(item.id);
            row.classList.add('is-unmarked');
            return;
          }
          if (rows.length === 1) {
            // Keep the last field available while removing its saved completion or time range.
            if (item.done || item.taskID || item.startMinute != null || item.endMinute != null) {
              commit(() => {
                if (group === 'tasks') item.done = false;
                else { delete item.taskID; delete item.startMinute; delete item.endMinute; }
              });
              render(true);
              placeCaret(item, false);
            }
            return;
          }
          const target = rows[index - 1] || rows[index + 1];
          if (!commit(day => { day[group].splice(index, 1); })) return;
          draft.unmarked.delete(item.id);
          render(true);
          placeCaret(target, index > 0);
        }
        let composing = false, softReturn = false;
        input.oncompositionstart = () => { composing = true; };
        input.oncompositionend = () => { composing = false; };
        input.onkeydown = event => {
          if (composing || event.isComposing || event.keyCode === 229) return;
          softReturn = event.key === 'Enter' && event.shiftKey;
          if (event.key === 'Enter' && !softReturn) split(event);
          if (event.key === 'Backspace' && !event.altKey && !event.metaKey && !event.ctrlKey) backspace(event);
        };
        input.onbeforeinput = event => {
          if (composing || event.isComposing || !event.cancelable) return;
          if (event.inputType === 'deleteContentBackward') backspace(event);
          else if (!softReturn && (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak')) split(event);
          softReturn = false;
        };
        return input;
      }
      const taskList = section(label('待办', 'Tasks'));
      let planColumn;
      function scheduleTask(task, index, openSlot = false) {
        if (!task.text.trim()) return;
        const scheduled = commit(draftDay => {
          const rows = draftDay.planned;
          const slot = rows[index];
          if (openSlot && slot && !slot.taskID && !slot.text) {
            slot.taskID = task.id;
            slot.text = task.text;
          } else {
            rows.splice(index, 0, { id: uuid(), taskID: task.id, text: task.text });
          }
        });
        if (scheduled) render(true);
      }
      function taskRow(item, index) {
        const row = element('div', 'daily-task' + (item.done ? ' finished' : ''));
        row.dataset.task = item.id;
        const mark = button('daily-mark', item.done ? '✓' : '', label('切换完成', 'Toggle completion'), () => {
          if (suppressClick) return;
          commit(() => { item.done = !item.done; });
          render(true);
        });
        mark.setAttribute('aria-pressed', String(item.done));
        let pointer = null, startX = 0, startY = 0, dragging = false, suppressClick = false;
        let touchHold, capture, preview, drop, scrollFrame = 0, pointerX, pointerY;
        const startDrag = () => { dragging = true; row.classList.add('moving'); };
        row.onpointerdown = event => {
          if (!event.isPrimary || event.button !== 0) return;
          pointer = event.pointerId;
          startX = event.clientX;
          startY = event.clientY;
          suppressClick = false;
          capture = event.target;
          capture.setPointerCapture(pointer);
          if (event.pointerType === 'touch') touchHold = setTimeout(startDrag, 320);
        };
        row.addEventListener('touchmove', event => { if (dragging) event.preventDefault(); }, {passive: false});
        row.oncontextmenu = event => { if (dragging) event.preventDefault(); };
        function moveTo(index) {
          commit(day => {
            const rows = day.tasks;
            const from = rows.findIndex(task => task.id === item.id);
            if (from >= 0 && from !== index) rows.splice(index, 0, rows.splice(from, 1)[0]);
          });
          render(true);
        }
        row.onkeydown = event => {
          if (event.target !== mark && !event.altKey) return;
          if (event.key === 'ArrowRight' && item.text.trim()) {
            event.preventDefault();
            const last = day.planned.at(-1);
            const blank = !last?.taskID && !last?.text;
            scheduleTask(item, blank ? day.planned.length - 1 : day.planned.length, blank);
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            moveTo(Math.max(0, Math.min(day.tasks.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1))));
            if (item.isChecklist === false) focusField(item.id);
            else host.querySelector('[data-task="' + item.id + '"] .daily-mark')?.focus();
          }
        };
        function clearPlanPreview() {
          preview?.remove();
          preview = null;
          planColumn.querySelector('.is-drop-slot')?.classList.remove('is-drop-slot');
          drop = null;
        }
        const contains = (rect, x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
        function planTarget(x, y) {
          if (!item.text.trim() || !contains(planColumn.getBoundingClientRect(), x, y)) return null;
          if (preview && contains(preview.getBoundingClientRect(), x, y)) return drop;
          const rows = [...planColumn.querySelectorAll('.daily-interval')];
          for (const [index, node] of rows.entries()) {
            const rect = node.getBoundingClientRect();
            const slot = day.planned[index];
            if (y >= rect.top && y < rect.bottom && !slot.taskID && !slot.text) return { index, open: true };
            if (y < rect.top + rect.height / 2) return { index, open: false };
          }
          return { index: rows.length, open: false };
        }
        function showPlanPreview(next) {
          if (next?.index === drop?.index && next?.open === drop?.open) return;
          clearPlanPreview();
          if (!next) return;
          drop = next;
          const target = planColumn.querySelectorAll('.daily-interval')[drop.index];
          if (drop.open) target.classList.add('is-drop-slot');
          else {
            preview = element('div', 'daily-plan-gap');
            preview.setAttribute('aria-hidden', 'true');
            planColumn.insertBefore(preview, target || null);
          }
        }
        function scrollAtEdge() {
          scrollFrame = 0;
          if (!dragging || !row.isConnected) return;
          const surface = document.getElementById('note-surface');
          const rect = surface.getBoundingClientRect();
          const delta = pointerY < rect.top + 32 ? -9 : pointerY > rect.bottom - 32 ? 9 : 0;
          const previous = surface.scrollTop;
          surface.scrollTop += delta;
          if (previous !== surface.scrollTop) {
            showPlanPreview(planTarget(pointerX, pointerY));
            scrollFrame = requestAnimationFrame(scrollAtEdge);
          }
        }
        row.onpointermove = event => {
          if (event.pointerId !== pointer) return;
          const travelled = Math.hypot(event.clientX - startX, event.clientY - startY);
          if (!dragging && event.pointerType === 'touch') {
            if (travelled > 7) clearTimeout(touchHold);
            return;
          }
          if (!dragging && travelled < 6) return;
          if (!dragging && capture.tagName === 'TEXTAREA' && contains(row.getBoundingClientRect(), event.clientX, event.clientY)) return;
          if (!dragging) startDrag();
          pointerX = event.clientX;
          pointerY = event.clientY;
          if (!scrollFrame) scrollFrame = requestAnimationFrame(scrollAtEdge);
          showPlanPreview(planTarget(event.clientX, event.clientY));
          if (drop) return;
          const target = [...taskList.querySelectorAll('[data-task]')].find(node =>
            contains(node.getBoundingClientRect(), event.clientX, event.clientY));
          if (target && target !== row) {
            const after = !!(row.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING);
            if (after) target.after(row); else target.before(row);
            capture.setPointerCapture(pointer);
          }
        };
        const end = (event, cancel) => {
          if (event.pointerId !== pointer) return;
          clearTimeout(touchHold);
          cancelAnimationFrame(scrollFrame);
          pointer = null;
          if (!dragging) return;
          dragging = false;
          suppressClick = true;
          row.classList.remove('moving');
          const destination = cancel ? null : planTarget(event.clientX, event.clientY);
          clearPlanPreview();
          if (destination) scheduleTask(item, destination.index, destination.open);
          else if (!cancel && contains(taskList.getBoundingClientRect(), event.clientX, event.clientY)) {
            moveTo([...taskList.querySelectorAll('[data-task]')].indexOf(row));
          } else render(true);
        };
        row.onpointerup = event => end(event, false);
        row.onpointercancel = event => end(event, true);
        if (item.isChecklist !== false) row.append(mark);
        row.append(rowInput('tasks', item, row, label('待办事项', 'Task')));
        return row;
      }
      toggleTaskStyle = id => {
        const item = day.tasks.find(task => task.id === id);
        if (!item || !commit(() => { item.isChecklist = item.isChecklist === false; item.done = false; })) return false;
        draft.unmarked.delete(id);
        render(true);
        focusField(id);
        return true;
      };
      day.tasks.forEach((item, index) => taskList.append(taskRow(item, index)));
      host.append(taskList);
      const columns = element('div', 'daily-columns');
      for (const group of ['planned', 'actual']) {
        const block = section(group === 'planned' ? label('计划', 'Planned') : label('实际', 'Actual'));
        if (group === 'planned') planColumn = block;
        for (const item of day[group]) {
          const row = element('div', 'daily-interval');
          row.dataset.interval = item.id;
          const times = element('div', 'daily-times');
          for (const prop of ['startMinute', 'endMinute']) {
            const title = prop === 'startMinute' ? label('开始时间', 'Start time') : label('结束时间', 'End time');
            const endpoint = element('div', 'daily-time');
            endpoint.dataset.endpoint = prop;
            endpoint.setAttribute('role', 'group');
            endpoint.setAttribute('aria-label', title);
            const field = element('input', 'daily-time-value');
            field.type = 'text';
            field.inputMode = 'numeric';
            field.autocomplete = 'off';
            field.maxLength = 5;
            field.dataset.focus = item.id + '-' + prop;
            field.setAttribute('aria-label', title);
            function display() {
              field.hidden = item[prop] == null;
              field.value = field.hidden ? '' : clock(item[prop]);
            }
            function setMinute(value) {
              if (value === item[prop] || (value == null && item[prop] == null)) return;
              commit(() => {
                if (value == null) delete item[prop];
                else item[prop] = value;
              });
            }
            function readField() {
              const raw = field.value.trim();
              const parts = /^(\d{1,2}):?(\d{2})$/.exec(raw);
              if (!raw) setMinute(null);
              else if (parts && +parts[1] < 24 && +parts[2] < 60) setMinute(+parts[1] * 60 + +parts[2]);
            }
            field.onfocus = () => field.select();
            field.oninput = readField;
            field.onblur = field.onchange = () => { readField(); display(); };
            field.onkeydown = event => {
              if (event.key === 'Escape') { display(); field.blur(); }
              else if (event.key === 'Enter') { event.preventDefault(); field.blur(); }
            };
            const arrows = element('span', 'daily-time-arrows');
            for (const step of [1, -1]) {
              const action = step === 1 ? label('增加一分钟', 'Increase one minute') : label('减少一分钟', 'Decrease one minute');
              const arrow = button('daily-time-step', '', title + ' · ' + action, () => {
                const now = new Date();
                const start = item[prop] ?? (prop === 'endMinute' ? item.startMinute : null) ?? now.getHours() * 60 + now.getMinutes();
                setMinute((start + step + 1440) % 1440);
                display();
              });
              arrow.dataset.step = String(step);
              arrows.append(arrow);
            }
            display();
            endpoint.append(field, arrows);
            times.append(endpoint);
          }
          const content = element('div', 'daily-interval-body');
          const source = group === 'planned' ? linkedTask(day.tasks, item) : null;
          if (source && source.isChecklist !== false) {
            const check = button('daily-linked-mark', source.done ? '✓' : '', label('切换关联待办完成状态', 'Toggle linked task completion'), () => {
              commit(() => { source.done = !source.done; });
              render(true);
            });
            check.setAttribute('aria-pressed', String(source.done));
            content.append(check);
          }
          content.append(rowInput(group, item, row, group === 'planned' ? label('计划内容', 'Plan') : label('实际内容', 'Actual activity')));
          row.append(times, content);
          block.append(row);
        }
        columns.append(block);
      }
      host.append(columns);
      const notes = section(label('随写', 'Notes'));
      const noteList = element('div', 'daily-notes note-list');
      notes.append(noteList);
      mountNotes(noteList, key, day, lines => commit(day => {
        const text = notesText(lines);
        day.notes = text;
        const first = lines[0];
        if (lines.length === 1 && !text && !first.table && first.style === 'plain' && !first.bold &&
            !first.strike && !first.headingStarts?.length && !first.boldRanges?.length && !first.strikeRanges?.length) {
          delete day.noteLines;
        } else day.noteLines = copy(lines);
      }));
      host.append(notes);
      const history = element('label', 'daily-history');
      history.append(element('span', '', label('每日文档', 'Daily archive')));
      const dates = element('select');
      history.append(dates);
      host.append(history);
      function updateArchive() {
        const keys = [today, ...savedDates(page().dailyRecords).filter(id => id !== today).sort().reverse()];
        dates.replaceChildren(...keys.map(date => {
          const value = date.startsWith(today.slice(0, 4) + '-') ? date.slice(5) : date;
          return new Option((date === today ? label('今天 · ', 'Today · ') : '') + value, date);
        }));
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
    return { render, toggleTaskStyle: id => toggleTaskStyle?.(id), canUndo: () => Boolean(activeHistory?.undo.length),
      canRedo: () => Boolean(activeHistory?.redo.length), history: action => restore?.(action),
      editingChanged(next) {
      const owner = page();
      if (!document.activeElement?.closest('#daily-editor textarea, #daily-editor .daily-time-value')) return false;
      if (!next || owner.id !== next.id || next.pageKind !== 'dailyPlanner') return true;
      const key = selected?.pageID === owner.id ? selected.key : dateKey();
      return serialize(dayFor(owner, key)) !== serialize(dayFor(next, key));
    }, tick() { const now = dateKey(); if (now === lastToday) return false; lastToday = now; return true; },
      reset() { selected = null; snapshot = null; activeHistory = null; restore = null; } };
  }

  return { editor, dateKey, formatDate, mergeRecords, dayFor, meaningful, plainText, usableNoteLines, notesText };
})();
