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

  function attachTaskDrag(taskList, planColumn, day, moveTask, scheduleTask) {
    const surface = taskList.closest('.note-surface');
    let pointer = null, source, task, capture, delay, ghost, gap, destination;
    let x, y, startX, startY, gripX, gripY, editing, scrollFrame, suppressClickUntil = 0;
    const contains = (rect, x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    const taskRows = () => [...taskList.querySelectorAll('.daily-task')].filter(node => node !== source);
    const planRows = () => [...planColumn.querySelectorAll('.daily-interval')];

    function destinationAt() {
      if (!contains(surface.getBoundingClientRect(), x, y)) return null;
      const tasks = contains(taskList.getBoundingClientRect(), x, y);
      const column = tasks ? taskList : planColumn;
      if (!tasks && (!task.text.trim() || !contains(column.getBoundingClientRect(), x, y))) return null;
      if (gap.parentNode === column && contains(gap.getBoundingClientRect(), x, y)) return destination;
      const rows = tasks ? taskRows() : planRows();
      const top = column.getBoundingClientRect().top;
      for (const [index, node] of rows.entries()) {
        // offsetTop reports the final slot even while its neighbour animates into it.
        const rowTop = top + node.offsetTop;
        const slot = !tasks && day.planned[index];
        if (slot && !slot.taskID && !slot.text && y >= rowTop && y < rowTop + node.offsetHeight) {
          return { tasks, index, fill: true };
        }
        if (y < rowTop + node.offsetHeight / 2) return { tasks, index };
      }
      return { tasks, index: rows.length };
    }

    function cancelMovement(node) {
      for (const animation of node.getAnimations()) {
        if (animation.id === 'daily-move') animation.cancel();
      }
    }
    function clearSlot() {
      const slot = planColumn.querySelector('.is-drop-slot');
      if (slot) {
        slot.classList.remove('is-drop-slot');
        slot.style.removeProperty('--daily-lift-height');
      }
    }
    function plannedHeight(slot) {
      // Measure inside the narrower destination, including its clock controls and optional checkbox.
      const probe = (slot || planRows()[0]).cloneNode(true);
      probe.className = 'daily-interval daily-drop-measure';
      probe.inert = true;
      probe.setAttribute('aria-hidden', 'true');
      probe.removeAttribute('data-interval');
      probe.querySelector('.daily-plan-delete').hidden = true;
      if (!slot) probe.querySelectorAll('.daily-time').forEach(endpoint => {
        endpoint.dataset.hasValue = 'false';
        endpoint.querySelector('input').hidden = true;
      });
      probe.querySelector('.daily-linked-mark')?.remove();
      const text = probe.querySelector('.daily-plan-text');
      if (task.isChecklist !== false) {
        const mark = document.createElement('button');
        mark.className = 'daily-linked-mark';
        mark.textContent = task.done ? '✓' : '';
        text.before(mark);
      }
      text.textContent = task.text;
      planColumn.append(probe);
      const height = probe.offsetHeight;
      probe.remove();
      return height;
    }
    function show(next) {
      if (destination?.tasks === next?.tasks && destination?.index === next?.index &&
          destination?.fill === next?.fill) return;
      const neighbours = [...taskRows(), ...planRows()];
      const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const positions = animate ? neighbours.map(node => node.getBoundingClientRect().top) : [];
      for (const node of neighbours) cancelMovement(node);
      gap.remove();
      clearSlot();
      source.classList.toggle('daily-lift-source', Boolean(next?.tasks));
      destination = next;
      if (next) {
        const column = next.tasks ? taskList : planColumn;
        const target = (next.tasks ? taskRows() : planRows())[next.index];
        const height = next.tasks ? ghost.style.height : plannedHeight(next.fill && target) + 'px';
        if (next.fill) {
          target.style.setProperty('--daily-lift-height', height);
          target.classList.add('is-drop-slot');
        } else {
          gap.style.height = height;
          column.insertBefore(gap, target || null);
        }
      }
      if (animate) {
        neighbours.forEach((node, index) => {
          const offset = positions[index] - node.getBoundingClientRect().top;
          if (Math.abs(offset) > 0.5) node.animate(
            [{ transform: 'translateY(' + offset + 'px)' }, { transform: 'none' }],
            { id: 'daily-move', duration: 150, easing: 'ease-out' });
        });
      }
    }

    function update() {
      if (!ghost) return;
      ghost.style.transform = 'translate3d(' + (x - startX) + 'px,' + (y - startY) + 'px,0)';
      show(destinationAt());
    }
    function scrollAtEdge() {
      scrollFrame = 0;
      if (!ghost) return;
      const rect = surface.getBoundingClientRect();
      const delta = y < rect.top + 32 ? -9 : y > rect.bottom - 32 ? 9 : 0;
      const previous = surface.scrollTop;
      surface.scrollTop += delta;
      if (previous !== surface.scrollTop) {
        update();
        scrollFrame = requestAnimationFrame(scrollAtEdge);
      }
    }
    function lift() {
      if (pointer === null || !source.isConnected) return;
      if (!capture.hasPointerCapture(pointer)) capture.setPointerCapture(pointer);
      const origin = source.getBoundingClientRect();
      ghost = source.cloneNode(true);
      ghost.removeAttribute('data-task');
      ghost.classList.add('drag-ghost', 'daily-lift');
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, { top: (startY - gripY) + 'px', left: (startX - gripX) + 'px',
        width: origin.width + 'px', height: origin.height + 'px' });
      document.body.append(ghost);
      gap = document.createElement('div');
      gap.className = 'daily-drag-gap';
      gap.setAttribute('aria-hidden', 'true');
      surface.classList.add('is-dragging');
      // Seed the original slot before measuring where the pointer has travelled.
      show({ tasks: true, index: day.tasks.indexOf(task) });
      update();
      if (!scrollFrame) scrollFrame = requestAnimationFrame(scrollAtEdge);
    }

    function cancel() {
      if (pointer === null) return;
      const id = pointer;
      pointer = null;
      clearTimeout(delay);
      cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
      if (ghost) {
        suppressClickUntil = performance.now() + 350;
        ghost.remove();
        gap.remove();
        source.classList.remove('daily-lift-source');
        clearSlot();
        for (const node of [...taskRows(), ...planRows()]) cancelMovement(node);
        surface.classList.remove('is-dragging');
      }
      ghost = gap = destination = null;
      if (capture.hasPointerCapture(id)) capture.releasePointerCapture(id);
      window.removeEventListener('pointermove', movePointer);
      window.removeEventListener('pointerup', finishPointer);
      window.removeEventListener('pointercancel', cancelPointer);
      surface.removeEventListener('scroll', update);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', escape, true);
    }
    function escape(event) {
      if (event.key === 'Escape') { event.preventDefault(); cancel(); }
    }
    taskList.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0 || pointer !== null) return;
      source = event.target.closest('[data-task]');
      if (!source) return;
      task = day.tasks.find(item => item.id === source.dataset.task);
      capture = event.target;
      editing = capture.tagName === 'TEXTAREA' && capture === document.activeElement;
      pointer = event.pointerId;
      x = startX = event.clientX;
      y = startY = event.clientY;
      const bounds = source.getBoundingClientRect();
      gripX = x - bounds.left;
      gripY = y - bounds.top;
      suppressClickUntil = 0;
      window.addEventListener('pointermove', movePointer);
      window.addEventListener('pointerup', finishPointer);
      window.addEventListener('pointercancel', cancelPointer);
      if (event.pointerType === 'touch') delay = setTimeout(lift, 320);
      surface.addEventListener('scroll', update);
      window.addEventListener('blur', cancel);
      window.addEventListener('keydown', escape, true);
    };
    function movePointer(event) {
      if (event.pointerId !== pointer) return;
      x = event.clientX;
      y = event.clientY;
      if (!ghost) {
        const distance = Math.hypot(x - startX, y - startY);
        if (event.pointerType === 'touch') {
          if (distance > 7) clearTimeout(delay);
          return;
        }
        if (distance < 6 || (editing && contains(source.getBoundingClientRect(), x, y))) return;
        lift();
      }
      update();
      if (!scrollFrame) scrollFrame = requestAnimationFrame(scrollAtEdge);
    }
    function finishPointer(event) {
      if (event.pointerId !== pointer) return;
      x = event.clientX;
      y = event.clientY;
      const next = ghost && destinationAt();
      cancel();
      if (next?.tasks) moveTask(task, next.index);
      else if (next) scheduleTask(task, next.index, next.fill);
    }
    function cancelPointer(event) {
      if (event.pointerId === pointer) cancel();
    }
    taskList.onlostpointercapture = cancelPointer;
    taskList.addEventListener('touchmove', event => { if (ghost) event.preventDefault(); }, { passive: false });
    taskList.oncontextmenu = event => { if (ghost) event.preventDefault(); };
    taskList.addEventListener('click', event => {
      if (performance.now() < suppressClickUntil) { event.preventDefault(); event.stopPropagation(); }
    }, true);
    return cancel;
  }

  function editor({ page, lang, uuid, stamp, save, serialize, mountNotes, historyChanged }) {
    let selected = null;
    let snapshot = null;
    let lastToday = dateKey();
    let updateDates = null;
    const drafts = new Map();
    const histories = new Map();
    let activeHistory = null;
    let restore = null, toggleTaskStyle = null, cancelTaskDrag = null, clearPlanSelection = null;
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
      cancelTaskDrag?.();
      clearPlanSelection?.();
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
      function moveTask(item, index) {
        commit(day => {
          const from = day.tasks.indexOf(item);
          if (from >= 0 && from !== index) day.tasks.splice(index, 0, day.tasks.splice(from, 1)[0]);
        });
        render(true);
      }
      function taskRow(item, index) {
        const row = element('div', 'daily-task' + (item.done ? ' finished' : ''));
        row.dataset.task = item.id;
        const mark = button('daily-mark', item.done ? '✓' : '', label('切换完成', 'Toggle completion'), () => {
          commit(() => { item.done = !item.done; });
          render(true);
        });
        mark.setAttribute('aria-pressed', String(item.done));
        row.onkeydown = event => {
          if (event.target !== mark && !event.altKey) return;
          if (event.key === 'ArrowRight' && item.text.trim()) {
            event.preventDefault();
            const last = day.planned.at(-1);
            const blank = !last?.taskID && !last?.text;
            scheduleTask(item, blank ? day.planned.length - 1 : day.planned.length, blank);
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            moveTask(item, Math.max(0, Math.min(day.tasks.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1))));
            if (item.isChecklist === false) focusField(item.id);
            else host.querySelector('[data-task="' + item.id + '"] .daily-mark')?.focus();
          }
        };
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
      function focusPlanColumn() {
        host.querySelector('[data-group="planned"]')?.focus({ preventScroll: true });
      }
      function wirePlanSelection(row, item, header) {
        row.tabIndex = 0;
        row.setAttribute('role', 'group');
        row.setAttribute('aria-keyshortcuts', 'Backspace Delete');
        row.setAttribute('aria-label', label('计划条目', 'Planned item') + (item.text ? ' · ' + item.text : ''));
        const remove = button('daily-plan-delete', label('删除', 'Delete'), label('删除这条计划', 'Delete this planned item'), () => {
          if (!row.classList.contains('is-selected')) return;
          const index = day.planned.indexOf(item);
          if (index < 0 || !commit(() => { day.planned.splice(index, 1); })) return;
          render(true);
          focusPlanColumn();
        });
        remove.hidden = true;
        header.append(remove);

        function outside(event) {
          if (!row.contains(event.target) || event.target.closest('.daily-times, .daily-linked-mark')) clear();
        }
        function clear() {
          row.classList.remove('is-selected');
          remove.hidden = true;
          document.removeEventListener('pointerdown', outside, true);
          document.removeEventListener('focusin', outside, true);
          document.removeEventListener('click', outside, true);
          clearPlanSelection = null;
        }
        function select() {
          if (row.classList.contains('is-selected') ||
              (!item.text && !item.taskID && item.startMinute == null && item.endMinute == null)) return;
          clearPlanSelection?.();
          clearPlanSelection = clear;
          row.classList.add('is-selected');
          remove.hidden = false;
          document.addEventListener('pointerdown', outside, true);
          document.addEventListener('focusin', outside, true);
          document.addEventListener('click', outside, true);
        }
        row.onfocus = select;
        row.onbeforeinput = event => {
          if (event.target !== row) return;
          // IME insertion can otherwise reactivate the last textarea and edit its selection.
          event.preventDefault();
          if (event.inputType === 'deleteContentBackward' || event.inputType === 'deleteContentForward') remove.click();
        };
        row.onclick = event => {
          if (event.target.closest('button, input, .daily-times')) return;
          select();
          row.focus({ preventScroll: true });
        };
        row.onkeydown = event => {
          if (event.target !== row) return;
          if ((event.key === 'Backspace' || event.key === 'Delete') && row.classList.contains('is-selected')) {
            event.preventDefault();
            if (!event.repeat) remove.click();
          } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            select();
          } else if (event.key === 'Escape') {
            clearPlanSelection?.();
            focusPlanColumn();
          }
        };
      }
      for (const group of ['planned', 'actual']) {
        const block = section(group === 'planned' ? label('计划', 'Planned') : label('实际', 'Actual'));
        block.dataset.group = group;
        if (group === 'planned') {
          planColumn = block;
          block.tabIndex = -1;
          block.onkeydown = event => {
            if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.altKey ||
                event.target.closest('input, textarea')) return;
            event.preventDefault();
            restore(event.shiftKey ? 'redo' : 'undo');
            focusPlanColumn();
          };
        }
        for (const item of day[group]) {
          const row = element('div', 'daily-interval');
          row.dataset.interval = item.id;
          const header = element('div', 'daily-interval-header');
          const times = element('div', 'daily-times');
          header.append(times);
          for (const prop of ['startMinute', 'endMinute']) {
            if (prop === 'endMinute') {
              const dash = element('span', 'daily-time-dash', '–');
              dash.setAttribute('aria-hidden', 'true');
              times.append(dash);
            }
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
              endpoint.dataset.hasValue = String(!field.hidden);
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
                arrow.focus({ preventScroll: true });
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
          if (group === 'planned') {
            content.append(element('div', 'daily-plan-text', item.text));
            wirePlanSelection(row, item, header);
          } else content.append(rowInput(group, item, row, label('实际内容', 'Actual activity')));
          row.append(header, content);
          block.append(row);
        }
        columns.append(block);
      }
      host.append(columns);
      cancelTaskDrag = attachTaskDrag(taskList, planColumn, day, moveTask, scheduleTask);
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
      reset() { cancelTaskDrag?.(); clearPlanSelection?.(); selected = null; snapshot = null; activeHistory = null; restore = null; } };
  }

  return { editor, dateKey, formatDate, mergeRecords, dayFor, meaningful, plainText, usableNoteLines, notesText };
})();
