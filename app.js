(() => {
  'use strict';

  const APPLE_EPOCH = 978307200;
  const DONE_RETENTION_SEC = 7 * 24 * 60 * 60;
  const TOMBSTONE_TTL_SEC = 30 * 24 * 60 * 60;
  const LS_CONFIG = 'nowlater_sync_config_v1';
  const LS_DATA = 'nowlater_pages_cache_v1';
  const LS_LANG = 'nowlater_lang_v1';
  const LS_HIDDEN_TABS = 'nowlater_hidden_fixed_tabs_v1';
  const LS_TIP_DISMISSED = 'nowlater_install_tip_dismissed';

  let serverClockOffsetSec = 0;
  const nowApple = () => Date.now() / 1000 + serverClockOffsetSec - APPLE_EPOCH;
  const stampAfter = (prev) => {
    const tNow = nowApple();
    return prev != null && tNow <= prev ? prev + 0.001 : tNow;
  };
  const UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;
  const uuid = () =>
    (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    })).toUpperCase();

  function updateClockOffsetFromResponse(res) {
    const hdr = res && res.headers && res.headers.get('Date');
    if (!hdr) return;
    const ms = Date.parse(hdr);
    if (!Number.isNaN(ms)) {
      serverClockOffsetSec = (ms - Date.now()) / 1000;
    }
  }

  function parseDeletedPages(raw) {
    const out = {};
    if (!raw) return out;
    if (Array.isArray(raw)) {
      for (let i = 0; i + 1 < raw.length; i += 2) {
        const k = String(raw[i] || '').toUpperCase();
        const v = Number(raw[i + 1]);
        if (UUID_RE.test(k) && Number.isFinite(v)) out[k] = v;
      }
    } else if (typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw)) {
        const uk = String(k).toUpperCase();
        const nv = Number(v);
        if (UUID_RE.test(uk) && Number.isFinite(nv)) out[uk] = nv;
      }
    }
    return out;
  }

  function canonicalValue(val) {
    if (Array.isArray(val)) return val.map(canonicalValue);
    if (val && typeof val === 'object') {
      const out = {};
      for (const k of Object.keys(val).sort()) {
        if (val[k] !== undefined) out[k] = canonicalValue(val[k]);
      }
      return out;
    }
    return val;
  }

  function canonicalStringify(val) {
    return JSON.stringify(canonicalValue(val));
  }

  const STR = {
    zh: {
      untitled: '未命名',
      startTyping: '开始输入…',
      addInNow: '点此在 Now 中输入…',
      addInLater: '点此在 Later 中输入…',
      syncing: '同步中…',
      synced: '已同步',
      offline: '离线（本地已保存）',
      syncError: '同步失败',
      unpaired: '未配对',
      pairTitle: '连接电脑端 NowLater',
      pairDesc: '在 Mac 端 NowLater 的「设置 → 手机扫码配对」用 iPhone 相机扫码，或直接粘贴配对链接。',
      pairLinkPlaceholder: '粘贴配对链接（包含 #g=...&t=...）',
      connect: '连接同步',
      settingsTitle: '设置与云同步',
      syncNow: '立即同步',
      language: '语言',
      rePair: '重新配对 / 更换凭据',
      disconnect: '断开同步',
      close: '关闭',
      pageActions: '页面操作',
      rename: '重命名页面',
      moveToFolder: '放入文件夹',
      removeFromFolder: '移出文件夹',
      newSubPage: '新建子标签',
      moveLeft: '向左移动',
      moveRight: '向右移动',
      deletePage: '删除页面',
      confirmMerge: '收起分组？三条分组线会收起，Later 和 Done 里的任务会保留在当前页。',
      merge: '合并',
      cancel: '取消',
      save: '保存',
      addRow: '+行',
      addCol: '+列',
      delRow: '-行',
      delCol: '-列',
      align: '对齐',
      delTable: '删表',
      dragToDelete: '拖到此处删除',
      releaseToDelete: '松手删除',
      pairedOK: '已连接云同步',
      pairInvalid: '链接格式无效，请重新扫码或粘贴完整配对链接'
    },
    en: {
      untitled: 'Untitled',
      startTyping: 'Start typing…',
      addInNow: 'Tap to add in Now…',
      addInLater: 'Tap to add in Later…',
      syncing: 'Syncing…',
      synced: 'Synced',
      offline: 'Offline (saved locally)',
      syncError: 'Sync failed',
      unpaired: 'Not paired',
      pairTitle: 'Connect Mac NowLater',
      pairDesc: 'On Mac NowLater, open Settings → Pair iPhone (QR) and scan with Camera, or paste the pairing link.',
      pairLinkPlaceholder: 'Paste pairing link (#g=...&t=...)',
      connect: 'Connect',
      settingsTitle: 'Settings & Cloud Sync',
      syncNow: 'Sync Now',
      language: 'Language',
      rePair: 'Re-pair / Update Credentials',
      disconnect: 'Disconnect',
      close: 'Close',
      pageActions: 'Page Options',
      rename: 'Rename Page',
      moveToFolder: 'Move to Folder',
      removeFromFolder: 'Remove from Folder',
      newSubPage: 'New Sub-tab',
      moveLeft: 'Move Left',
      moveRight: 'Move Right',
      deletePage: 'Delete Page',
      confirmMerge: 'Merge groups? All three dividers will hide while keeping items in order.',
      merge: 'Merge',
      cancel: 'Cancel',
      save: 'Save',
      addRow: '+Row',
      addCol: '+Col',
      delRow: '-Row',
      delCol: '-Col',
      align: 'Align',
      delTable: 'Del Table',
      dragToDelete: 'Drop here to delete',
      releaseToDelete: 'Release to delete',
      pairedOK: 'Cloud sync connected',
      pairInvalid: 'Invalid pairing link'
    }
  };

  let lang = localStorage.getItem(LS_LANG) || ((navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en');
  const t = (key) => (STR[lang] && STR[lang][key]) || STR.zh[key] || key;

  // --- Data model helpers (100% compatible with Swift Models.swift & NoteTable.swift) ---

  function makeLine(opts = {}) {
    const style = opts.style || 'plain';
    const checked = Boolean(opts.checked);
    const done = Boolean(opts.done);
    const line = {
      id: opts.id || uuid(),
      text: opts.text || '',
      bold: Boolean(opts.bold),
      strike: Boolean(opts.strike),
      style,
      checked,
      later: Boolean(opts.later)
    };
    if (done) line.done = true;
    if (done || (style === 'checklist' && checked)) {
      line.completedAt = opts.completedAt ?? nowApple();
    }
    if (opts.headingStarts && opts.headingStarts.length) line.headingStarts = [...opts.headingStarts];
    if (opts.boldRanges && opts.boldRanges.length) line.boldRanges = opts.boldRanges.map((r) => [...r]);
    if (opts.strikeRanges && opts.strikeRanges.length) line.strikeRanges = opts.strikeRanges.map((r) => [...r]);
    if (opts.table) line.table = opts.table;
    return line;
  }

  function makeTable(rows = 2, cols = 2) {
    const cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        cells.push({ id: uuid(), row: r, column: c, rowSpan: 1, columnSpan: 1, text: '' });
      }
    }
    return {
      rowHeights: Array(rows).fill(30),
      columnWidths: Array(cols).fill(88),
      cells
    };
  }

  function makePage(opts = {}) {
    const ts = nowApple();
    const page = {
      id: opts.id || uuid(),
      title: opts.title ?? undefined,
      untitledNumber: opts.untitledNumber ?? 1,
      lines: opts.lines && opts.lines.length ? opts.lines : [makeLine()],
      showsLaterDivider: Boolean(opts.showsLaterDivider),
      createdAt: opts.createdAt ?? ts,
      updatedAt: opts.updatedAt ?? ts
    };
    if (opts.parentID) page.parentID = opts.parentID;
    return page;
  }

  function isLineDone(line) {
    return Boolean(line.done) || (line.style === 'checklist' && Boolean(line.checked));
  }

  function orderedLines(lines) {
    return [
      ...lines.filter((l) => !isLineDone(l) && !l.later),
      ...lines.filter((l) => !isLineDone(l) && l.later),
      ...lines.filter((l) => isLineDone(l))
    ];
  }

  function normalizePage(page) {
    if (!Array.isArray(page.lines) || page.lines.length === 0) page.lines = [makeLine()];
    const hasLater = page.lines.some((l) => !isLineDone(l) && l.later);
    const hasDoneFlag = page.lines.some((l) => Boolean(l.done));
    page.showsLaterDivider = Boolean(page.showsLaterDivider) || hasLater || hasDoneFlag;
    if (page.showsLaterDivider) {
      for (const l of page.lines) {
        if (l.style === 'checklist' && l.checked) l.done = true;
      }
      page.lines = orderedLines(page.lines);
    }
    return page;
  }

  function numberPages(pages) {
    const reserved = new Set();
    const missing = [];
    pages.forEach((p, idx) => {
      if (Number.isInteger(p.untitledNumber) && p.untitledNumber > 0 && !reserved.has(p.untitledNumber)) {
        reserved.add(p.untitledNumber);
      } else {
        missing.push(idx);
      }
    });
    for (const idx of missing) {
      if (!reserved.has(idx + 1)) {
        pages[idx].untitledNumber = idx + 1;
        reserved.add(idx + 1);
      } else {
        pages[idx].untitledNumber = null;
      }
    }
    let next = 1;
    for (const idx of missing) {
      if (pages[idx].untitledNumber == null) {
        while (reserved.has(next)) next++;
        pages[idx].untitledNumber = next;
        reserved.add(next);
      }
    }
    return pages;
  }

  // Exact two-level numbering logic matching Swift NotePage.number(at:)
  function numberAt(page, index) {
    const lines = page.lines;
    const current = lines[index];
    if (!current || current.table || current.style !== 'numbered') return null;
    const currentDone = isLineDone(current);
    const currentHasHeading = Array.isArray(current.headingStarts) && current.headingStarts.length > 0;
    let n = 1;
    let i = index - 1;
    if (currentHasHeading) {
      while (i >= 0) {
        const prev = lines[i];
        const prevDone = isLineDone(prev);
        if (prevDone !== currentDone || (!currentDone && Boolean(prev.later) !== Boolean(current.later))) break;
        if (!prev.table && Array.isArray(prev.headingStarts) && prev.headingStarts.length > 0) {
          if (prev.style === 'numbered') n++;
          else break;
        }
        i--;
      }
    } else {
      while (i >= 0) {
        const prev = lines[i];
        const prevDone = isLineDone(prev);
        if (
          prev.table ||
          prev.style !== 'numbered' ||
          (Array.isArray(prev.headingStarts) && prev.headingStarts.length > 0) ||
          prevDone !== currentDone ||
          (!currentDone && Boolean(prev.later) !== Boolean(current.later))
        ) break;
        n++;
        i--;
      }
    }
    return n;
  }

  function pruneExpiredDone(pages, now = nowApple()) {
    let changed = false;
    for (const page of pages) {
      let pageChanged = false;
      for (const l of page.lines) {
        if (isLineDone(l) && l.completedAt == null) {
          l.completedAt = now;
          pageChanged = true;
        }
      }
      const before = page.lines.length;
      page.lines = page.lines.filter((l) => !(isLineDone(l) && l.completedAt != null && now - l.completedAt >= DONE_RETENTION_SEC));
      if (page.lines.length !== before) {
        if (page.lines.length === 0) page.lines = [makeLine()];
        pageChanged = true;
      }
      if (pageChanged) {
        if (page.showsLaterDivider) page.lines = orderedLines(page.lines);
        changed = true;
      }
    }
    return changed;
  }

  // --- Inline UTF-16 range & heading helpers ---

  function rangesToSet(ranges, len, wholeFlag) {
    const s = new Set();
    if (wholeFlag) {
      for (let i = 0; i < len; i++) s.add(i);
      return s;
    }
    if (Array.isArray(ranges)) {
      for (const [loc, l] of ranges) {
        for (let i = Math.max(0, loc); i < Math.min(len, loc + l); i++) s.add(i);
      }
    }
    return s;
  }

  function setToRanges(set, len) {
    if (set.size === 0) return { whole: false, ranges: undefined };
    if (len > 0 && set.size === len) return { whole: true, ranges: undefined };
    const sorted = Array.from(set).sort((a, b) => a - b);
    const out = [];
    let start = sorted[0], prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        out.push([start, prev - start + 1]);
        start = sorted[i];
        prev = sorted[i];
      }
    }
    out.push([start, prev - start + 1]);
    return { whole: false, ranges: out };
  }

  function lineStartOf(text, pos) {
    let i = Math.min(Math.max(0, pos), text.length);
    while (i > 0) {
      const ch = text.charCodeAt(i - 1);
      if (ch === 10 || ch === 13 || ch === 0x2028 || ch === 0x2029) break;
      i--;
    }
    return i;
  }

  function lineRangeOf(text, pos) {
    const start = lineStartOf(text, pos);
    let end = start;
    while (end < text.length) {
      const ch = text.charCodeAt(end);
      end++;
      if (ch === 10 || ch === 0x2028 || ch === 0x2029) break;
      if (ch === 13) {
        if (end < text.length && text.charCodeAt(end) === 10) end++;
        break;
      }
    }
    return [start, end];
  }

  // The record keeps the original UTF-16 text. The textarea uses LF and
  // a compact spelling for dividers so even a pasted long rule occupies one line.
  function noteProjection(text, plain) {
    const tokens = [];
    const rules = [];
    let delta = 0;
    const value = text.replace(/^-{5,}$|\r\n|[\r\u2028\u2029]/gm, (match, start) => {
      const rule = match[0] === '-';
      if (rule && !plain) return match;
      const shown = rule ? '-----' : '\n';
      const end = start + match.length, view = start + delta;
      if (rule) rules.push({start, end, view});
      if (shown.length !== match.length) tokens.push({start, end, view, limit: view + shown.length});
      delta += shown.length - match.length;
      return shown;
    });
    function map(offset, toSource) {
      let shift = 0;
      for (const t of tokens) {
        const a = toSource ? t.view : t.start, b = toSource ? t.limit : t.end;
        const targetA = toSource ? t.start : t.view, targetB = toSource ? t.end : t.limit;
        if (offset < a) break;
        if (offset < b) return Math.min(targetA + offset - a, targetB);
        shift = targetB - b;
      }
      return offset + shift;
    }
    return {value, rules, source: at => map(at, true), field: at => map(at, false)};
  }

  function ruleDeleteRange(text, rules, start, end, backward) {
    if (start !== end) {
      const touched = rules.filter(rule => start < rule.end && end > rule.start);
      if (touched.length) return [Math.min(start, touched[0].start), Math.max(end, touched.at(-1).end)];
      return null;
    }
    for (const rule of rules) {
      const after = rule.end + (text.startsWith('\r\n', rule.end) ? 2 : 1);
      const before = rule.start - (text.slice(0, rule.start).endsWith('\r\n') ? 2 : 1);
      if (backward && start === after) return [rule.start, after];
      if (!backward && start === before) return [before, rule.end];
    }
    const own = rules.find(rule => start >= rule.start && start <= rule.end);
    return own ? [own.start, own.end] : null;
  }

  function noteRule(end) {
    const bar = document.createElement('span');
    bar.className = 'note-rule';
    bar.setAttribute('role', 'separator');
    if (end != null) bar.dataset.end = String(end);
    return bar;
  }

  function headingLineMask(line) {
    const mask = new Set();
    const starts = Array.isArray(line.headingStarts) ? line.headingStarts : [];
    const text = line.text || '';
    for (const s of starts) {
      const [a, b] = lineRangeOf(text, s);
      for (let i = a; i < b; i++) mask.add(i);
    }
    return mask;
  }

  function lastHeadingOffset(line) {
    if (line.table || !Array.isArray(line.headingStarts)) return -1;
    const text = line.text || '';
    let offset = -1;
    for (const start of line.headingStarts) {
      if (Number.isInteger(start) && start >= 0 && start <= text.length) {
        offset = Math.max(offset, lineStartOf(text, start));
      }
    }
    return offset;
  }

  // A heading owns subsequent blocks in its section up to the next heading.
  function headingFolds(lines) {
    const controls = new Set(), hiddenBy = new Map();
    let heading;
    for (const line of lines) {
      if (lastHeadingOffset(line) >= 0) {
        heading = line;
        if (line.collapsed) controls.add(line.id);
        continue;
      }
      if (!heading || isLineDone(heading) !== isLineDone(line) || (!isLineDone(heading) && !!heading.later !== !!line.later)) {
        heading = null;
        continue;
      }
      if (line.table || line.text?.trim()) controls.add(heading.id);
      if (heading.collapsed) hiddenBy.set(line.id, heading);
    }
    return { controls, hiddenBy };
  }

  function shiftLineFormatting(line, newText) {
    const oldText = line.text || '';
    if (oldText === newText) return;
    const hasPartial = (line.boldRanges && line.boldRanges.length) || (line.strikeRanges && line.strikeRanges.length);
    const hasHeadings = line.headingStarts && line.headingStarts.length;
    if (!hasPartial && !hasHeadings) {
      line.text = newText;
      return;
    }

    let prefix = 0;
    const minLen = Math.min(oldText.length, newText.length);
    while (prefix < minLen && oldText.charCodeAt(prefix) === newText.charCodeAt(prefix)) prefix++;
    let suffix = 0;
    const maxSuffix = minLen - prefix;
    while (suffix < maxSuffix && oldText.charCodeAt(oldText.length - 1 - suffix) === newText.charCodeAt(newText.length - 1 - suffix)) suffix++;

    const oldStart = prefix;
    const oldEnd = oldText.length - suffix;
    const delta = newText.length - oldText.length;
    const insertedLen = (oldEnd - oldStart) + delta;

    function shiftSet(ranges, wholeFlag) {
      if (wholeFlag) return { whole: true, ranges: undefined };
      if (!ranges || !ranges.length) return { whole: false, ranges: undefined };
      const oldSet = rangesToSet(ranges, oldText.length, false);
      const neighbor = oldStart === oldEnd ? Math.max(0, oldStart - 1) : oldStart;
      const inherits = oldSet.has(neighbor);
      const next = new Set();
      for (const idx of oldSet) {
        if (idx < oldStart) next.add(idx);
        else if (idx >= oldEnd) next.add(idx + delta);
      }
      if (inherits && insertedLen > 0) {
        for (let i = oldStart; i < oldStart + insertedLen; i++) next.add(i);
      }
      return setToRanges(next, newText.length);
    }

    const b = shiftSet(line.boldRanges, line.bold);
    line.bold = b.whole;
    if (b.ranges) line.boldRanges = b.ranges; else delete line.boldRanges;

    const s = shiftSet(line.strikeRanges, line.strike);
    line.strike = s.whole;
    if (s.ranges) line.strikeRanges = s.ranges; else delete line.strikeRanges;

    if (hasHeadings) {
      const nextH = new Set();
      for (const hs of line.headingStarts) {
        if (hs < oldStart) {
          nextH.add(lineStartOf(newText, hs));
        } else if (hs >= oldEnd) {
          const shifted = hs + delta;
          if (shifted <= newText.length && lineStartOf(newText, shifted) === shifted) {
            nextH.add(shifted);
          }
        } else if (hs === oldStart && insertedLen > 0) {
          if (lineStartOf(newText, oldStart) === oldStart) nextH.add(oldStart);
        }
      }
      const arr = Array.from(nextH).filter((x) => x >= 0 && x <= newText.length).sort((a, b2) => a - b2);
      if (arr.length) line.headingStarts = arr;
      else delete line.headingStarts;
    }

    line.text = newText;
  }

  function sliceLine(line, start, end) {
    const src = line.text || '';
    const sub = src.slice(start, end);
    const copy = makeLine({
      id: uuid(),
      text: sub,
      bold: line.bold,
      strike: line.strike,
      style: line.style,
      checked: line.checked,
      completedAt: line.completedAt,
      later: line.later,
      done: line.done
    });
    if (!line.bold && line.boldRanges) {
      const set = new Set();
      for (const idx of rangesToSet(line.boldRanges, src.length, false)) {
        if (idx >= start && idx < end) set.add(idx - start);
      }
      const res = setToRanges(set, sub.length);
      copy.bold = res.whole;
      if (res.ranges) copy.boldRanges = res.ranges;
    }
    if (!line.strike && line.strikeRanges) {
      const set = new Set();
      for (const idx of rangesToSet(line.strikeRanges, src.length, false)) {
        if (idx >= start && idx < end) set.add(idx - start);
      }
      const res = setToRanges(set, sub.length);
      copy.strike = res.whole;
      if (res.ranges) copy.strikeRanges = res.ranges;
    }
    if (line.headingStarts && line.headingStarts.length) {
      const hs = new Set();
      for (const h of line.headingStarts) {
        if (h >= start && h <= end) hs.add(h - start);
      }
      const mask = headingLineMask(line);
      if (sub.length > 0 && mask.has(start)) hs.add(0);
      const arr = Array.from(hs).filter((x) => x >= 0 && x <= sub.length).sort((a, b) => a - b);
      if (arr.length) copy.headingStarts = arr;
    }
    return copy;
  }

  function styledParagraphs(line, newStyle, selStart, selEnd) {
    if (!line || line.table) return null;
    const text = line.text || '';
    const s0 = Math.max(0, Math.min(selStart ?? text.length, text.length));
    const s1 = Math.max(s0, Math.min(selEnd ?? s0, text.length));
    if ((line.style || 'plain') === 'plain' && newStyle === 'plain') return [line];

    // Collect physical lines matching Apple getLineStart/contentsEnd semantics
    const boldSet = rangesToSet(line.boldRanges, text.length, line.bold);
    const strikeSet = rangesToSet(line.strikeRanges, text.length, line.strike);
    const headingStarts = new Set(line.headingStarts || []);
    const physical = [];
    let pos = 0;
    while (true) {
      let end = pos;
      let contentsEnd = pos;
      while (end < text.length) {
        const ch = text[end];
        if (ch === '\r' && text[end + 1] === '\n') { contentsEnd = end; end += 2; break; }
        if (ch === '\r' || ch === '\n' || ch === '\u2028' || ch === '\u2029') { contentsEnd = end; end += 1; break; }
        end++;
        contentsEnd = end;
      }
      const sliceText = text.slice(pos, contentsEnd);
      const isBlank = sliceText.trim().length === 0;
      let format = null;
      if (!isBlank) {
        const lead = sliceText.search(/\S/);
        const trail = sliceText.search(/\s+$/);
        const tStart = pos + (lead < 0 ? 0 : lead);
        const tEnd = pos + (trail < 0 ? sliceText.length : trail);
        const trimmed = text.slice(tStart, tEnd);
        let isWholeBold = tEnd > tStart;
        for (let i = tStart; i < tEnd; i++) { if (!boldSet.has(i)) { isWholeBold = false; break; } }
        let isWholeStrike = tEnd > tStart;
        for (let i = tStart; i < tEnd; i++) { if (!strikeSet.has(i)) { isWholeStrike = false; break; } }
        format = {
          isHeading: headingStarts.has(pos),
          isRule: /^-{5,}$/.test(trimmed),
          isWholeBold,
          isWholeStrike
        };
      }
      const prev = physical[physical.length - 1];
      if (!isBlank && prev && !prev.isBlank && prev.format && format &&
          !prev.format.isHeading && !format.isHeading &&
          !prev.format.isRule && !format.isRule &&
          prev.format.isWholeBold === format.isWholeBold &&
          prev.format.isWholeStrike === format.isWholeStrike) {
        prev.end = contentsEnd;
      } else {
        physical.push({ start: pos, end: contentsEnd, nextStart: end, isBlank, format });
      }
      if (end === contentsEnd) break;
      pos = end;
    }

    const targets = new Set();
    if (s1 > s0) {
      physical.forEach((p, idx) => {
        if (!p.isBlank && Math.min(s1, p.end) > Math.max(s0, p.start)) targets.add(idx);
      });
      if (targets.size === 0) {
        physical.forEach((p, idx) => {
          const nextS = idx + 1 < physical.length ? physical[idx + 1].start : text.length;
          if (p.isBlank && s0 < nextS && s1 > p.start) targets.add(idx);
        });
      }
    }
    if (targets.size === 0) {
      let caret = -1;
      for (let idx = 0; idx < physical.length; idx++) {
        if (physical[idx].start <= s0) caret = idx;
      }
      if (caret >= 0) targets.add(caret);
    }
    const firstTarget = targets.size ? Math.min(...targets) : -1;

    const result = [];
    let i = 0;
    while (i < physical.length) {
      const first = i;
      const isTarget = targets.has(first);
      const blank = physical[first].isBlank;
      i++;
      if (!isTarget) {
        while (i < physical.length && !targets.has(i) && ((line.style || 'plain') === 'plain' || (blank && physical[i].isBlank))) {
          i++;
        }
      }
      const part = sliceLine(line, physical[first].start, physical[i - 1].end);
      if (first === firstTarget) part.id = line.id;
      part.style = isTarget ? newStyle : (blank ? 'plain' : (line.style || 'plain'));
      part.checked = part.style === 'checklist' && (((line.style === 'checklist') && Boolean(line.checked)) || Boolean(line.done));
      if (!isLineDone(part)) delete part.completedAt;
      result.push(part);
    }
    return result;
  }

  // --- Merge algorithm matching Swift Store.merge(local:remote:) ---

  function mergePayloads(local, remote, now = nowApple()) {
    const mergedDeleted = {};
    const localDel = parseDeletedPages(local.deletedPages);
    const remoteDel = parseDeletedPages(remote.deletedPages);
    for (const src of [localDel, remoteDel]) {
      for (const [id, date] of Object.entries(src)) {
        if (now - date < TOMBSTONE_TTL_SEC) {
          if (mergedDeleted[id] == null || date > mergedDeleted[id]) {
            mergedDeleted[id] = date;
          }
        }
      }
    }

    const localByID = new Map(local.pages.map((p) => [p.id, p]));
    const remoteByID = new Map(remote.pages.map((p) => [p.id, p]));
    const remoteOrderNewer =
      remote.pageOrderUpdatedAt != null &&
      (local.pageOrderUpdatedAt == null || remote.pageOrderUpdatedAt > local.pageOrderUpdatedAt);

    const primary = (remoteOrderNewer ? remote.pages : local.pages).map((p) => p.id);
    const secondary = (remoteOrderNewer ? local.pages : remote.pages).map((p) => p.id);
    const seen = new Set();
    const orderedIDs = [];
    for (const id of [...primary, ...secondary]) {
      if (!seen.has(id)) {
        seen.add(id);
        orderedIDs.push(id);
      }
    }

    const mergedPages = [];
    for (const id of orderedIDs) {
      const lp = localByID.get(id);
      const rp = remoteByID.get(id);
      let candidate = null;
      if (lp && rp) candidate = (rp.updatedAt || 0) > (lp.updatedAt || 0) ? rp : lp;
      else candidate = lp || rp;
      if (!candidate) continue;
      if (mergedDeleted[id] != null && mergedDeleted[id] > (candidate.updatedAt || 0)) continue;
      const page = normalizePage(JSON.parse(JSON.stringify(candidate)));
      delete page.dailyRecords;
      if (page.pageKind === 'dailyPlanner') delete page.pageKind;
      mergedPages.push(page);
    }

    if (mergedPages.length === 0) mergedPages.push(makePage());
    const mergedPinned = new Set([mergedPages.find(p => p.showsLaterDivider)?.id].filter(Boolean));
    sanitizeParents(mergedPages, mergedPinned);
    numberPages(mergedPages);

    const nextCurrent = mergedPages.some((p) => p.id === local.currentPageID)
      ? local.currentPageID
      : mergedPages[0].id;
    const nextOrder =
      local.pageOrderUpdatedAt != null && remote.pageOrderUpdatedAt != null
        ? Math.max(local.pageOrderUpdatedAt, remote.pageOrderUpdatedAt)
        : (local.pageOrderUpdatedAt ?? remote.pageOrderUpdatedAt ?? undefined);

    const merged = {
      currentPageID: nextCurrent,
      pages: mergedPages
    };
    if (Object.keys(mergedDeleted).length) merged.deletedPages = mergedDeleted;
    if (nextOrder != null) merged.pageOrderUpdatedAt = nextOrder;

    const localChanged = canonicalStringify(merged.pages) !== canonicalStringify(local.pages)
      || merged.currentPageID !== local.currentPageID
      || canonicalStringify(mergedDeleted) !== canonicalStringify(localDel);
    const remoteNeedsPush = canonicalStringify(merged.pages) !== canonicalStringify(remote.pages)
      || canonicalStringify(mergedDeleted) !== canonicalStringify(remoteDel)
      || Array.isArray(remote.deletedPages);
    return { merged, localChanged, remoteNeedsPush };
  }

  // --- App State ---

  const state = {
    config: loadConfig(),
    payload: loadLocalPayload(),
    undoStack: [],
    redoStack: [],
    editingLineID: null,
    editingCell: null,
    lastSelection: { start: 0, end: 0 },
    syncStatus: 'idle',
    lastSyncedAt: null,
    lastETag: null,
    dirty: false,
    pushTimer: null,
    isSyncing: false,
    suppressClickUntil: 0
  };

  function loadConfig() {
    try {
      const raw = localStorage.getItem(LS_CONFIG);
      if (!raw) return null;
      const cfg = JSON.parse(raw);
      return cfg && cfg.gistID && cfg.token ? cfg : null;
    } catch {
      return null;
    }
  }

  function saveConfig(cfg) {
    state.config = cfg;
    if (cfg) localStorage.setItem(LS_CONFIG, JSON.stringify(cfg));
    else localStorage.removeItem(LS_CONFIG);
  }

  function loadLocalPayload() {
    try {
      const raw = localStorage.getItem(LS_DATA);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.pages) && parsed.pages.length) {
          parsed.pages.forEach(normalizePage);
          sanitizeParents(parsed.pages, new Set([parsed.pages.find((p) => p.showsLaterDivider)?.id].filter(Boolean)));
          numberPages(parsed.pages);
          pruneExpiredDone(parsed.pages);
          const cleanDel = parseDeletedPages(parsed.deletedPages);
          if (Object.keys(cleanDel).length) parsed.deletedPages = cleanDel;
          else delete parsed.deletedPages;
          return parsed;
        }
      }
    } catch {}
    const page = makePage();
    return { currentPageID: page.id, pages: [page] };
  }

  function persistLocal() {
    try {
      localStorage.setItem(LS_DATA, JSON.stringify(state.payload));
    } catch {}
  }

  function currentPage() {
    return state.payload.pages.find((p) => p.id === state.payload.currentPageID) || state.payload.pages[0];
  }

  function editorPage() {
    return currentPage();
  }

  function commitEditor() {
    markChanged(true);
  }

  function checkpointEditor() {
    checkpoint();
  }

  function pageDisplayTitle(page) {
    if (page.title && page.title.trim()) return page.title;
    return `${t('untitled')} ${page.untitledNumber || 1}`;
  }

  function checkpoint() {
    state.undoStack.push(JSON.stringify(state.payload));
    if (state.undoStack.length > 60) state.undoStack.shift();
    state.redoStack = [];
    updateUndoButtons();
  }

  function markChanged(touchPage = true) {
    if (touchPage) {
      const p = currentPage();
      p.updatedAt = stampAfter(p.updatedAt);
    }
    persistLocal();
    state.dirty = true;
    state.syncStatus = state.config ? 'dirty' : 'unpaired';
    schedulePush();
  }

  function undo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(JSON.stringify(state.payload));
    state.payload = JSON.parse(state.undoStack.pop());
    state.editingLineID = null;
    state.editingCell = null;
    persistLocal();
    state.dirty = true;
    schedulePush();
    renderAll();
  }

  function redo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(JSON.stringify(state.payload));
    state.payload = JSON.parse(state.redoStack.pop());
    state.editingLineID = null;
    state.editingCell = null;
    persistLocal();
    state.dirty = true;
    schedulePush();
    renderAll();
  }

  // --- Pairing via URL hash (#g=...&t=...) ---

  function parsePairingLink(str) {
    if (!str) return null;
    const hashIdx = str.indexOf('#');
    const query = hashIdx >= 0 ? str.slice(hashIdx + 1) : str;
    const params = new URLSearchParams(query.replace(/^\?/, ''));
    const gistID = (params.get('g') || params.get('gist') || '').trim();
    const token = (params.get('t') || params.get('token') || '').trim();
    if (!gistID || !token) return null;
    return { gistID, token };
  }

  function consumeURLHashPairing() {
    if (!location.hash) return false;
    const parsed = parsePairingLink(location.hash);
    if (!parsed) return false;
    saveConfig(parsed);
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch {}
    showToast(t('pairedOK'));
    return true;
  }

  // --- Cloud Sync (GitHub Secret Gist) ---

  function schedulePush() {
    if (!state.config) return;
    clearTimeout(state.pushTimer);
    state.pushTimer = setTimeout(() => syncWithCloud(true), 800);
  }

  async function syncWithCloud(forcePush = false) {
    if (!state.config) {
      state.syncStatus = 'unpaired';
      return;
    }
    if (!navigator.onLine) {
      state.syncStatus = 'dirty';
      return;
    }
    if (state.isSyncing) {
      if (forcePush) state.needsRetryPush = true;
      return;
    }
    state.isSyncing = true;
    state.syncStatus = 'syncing';

    const { gistID, token } = state.config;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };

    try {
      const getHeaders = { ...headers };
      if (state.lastETag) getHeaders['If-None-Match'] = state.lastETag;
      const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistID)}`, {
        method: 'GET',
        headers: getHeaders,
        cache: 'no-store'
      });
      updateClockOffsetFromResponse(res);

      if (res.status === 304) {
        if (forcePush || state.dirty) {
          await pushToGist(gistID, headers, state.payload);
        }
        state.dirty = false;
        state.lastSyncedAt = new Date();
        state.syncStatus = 'ok';
        return;
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const etag = res.headers.get('ETag');
      const json = await res.json();
      if (!json.files || typeof json.files !== 'object') throw new Error('Invalid Gist response');
      const file = json.files['pages.json'];
      let remotePayload = null;
      if (file) {
        let content = file.content;
        if (file.truncated || typeof content !== 'string') {
          const raw = new URL(file.raw_url);
          if (raw.protocol !== 'https:' || raw.hostname !== 'gist.githubusercontent.com' ||
              !raw.pathname.split('/').includes(gistID)) throw new Error('Invalid raw Gist URL');
          const full = await fetch(raw, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
          if (!full.ok) throw new Error('Cannot read full pages.json');
          content = await full.text();
        }
        const trimmed = content.trim();
        if (!trimmed) throw new Error('Empty pages.json');
        if (trimmed && trimmed !== '{}') {
          const parsed = JSON.parse(trimmed);
          if (!parsed || !Array.isArray(parsed.pages) || !parsed.pages.length) {
            throw new Error('Invalid remote pages.json');
          }
          remotePayload = parsed;
        }
      }

      if (remotePayload) {
        pruneExpiredDone(remotePayload.pages);
        const { merged, localChanged, remoteNeedsPush } = mergePayloads(state.payload, remotePayload);
        if (localChanged) {
          state.payload = merged;
          persistLocal();
          renderAll();
        }
        if (remoteNeedsPush || forcePush || state.dirty) {
          await pushToGist(gistID, headers, merged);
        } else {
          state.lastETag = etag;
        }
      } else {
        await pushToGist(gistID, headers, state.payload);
      }

      state.dirty = false;
      state.lastSyncedAt = new Date();
      state.syncStatus = 'ok';
    } catch (err) {
      console.error('Sync error:', err);
      state.syncStatus = 'error';
    } finally {
      state.isSyncing = false;
      if (state.needsRetryPush) {
        state.needsRetryPush = false;
        schedulePush();
      }
    }
  }

  async function pushToGist(gistID, headers, payload) {
    const clean = {
      currentPageID: payload.currentPageID,
      pages: payload.pages
    };
    const del = parseDeletedPages(payload.deletedPages);
    if (Object.keys(del).length) clean.deletedPages = del;
    if (payload.pageOrderUpdatedAt != null) clean.pageOrderUpdatedAt = payload.pageOrderUpdatedAt;

    const body = JSON.stringify({ files: { 'pages.json': { content: JSON.stringify(canonicalValue(clean)) } } });
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistID)}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      keepalive: new Blob([body]).size < 60000,
      body
    });
    updateClockOffsetFromResponse(res);
    if (!res.ok) throw new Error(`PATCH HTTP ${res.status}`);
    state.lastETag = res.headers.get('ETag');
  }

  // --- Mutations ---

  const fixedIDs = {
    nowLater: '00000000-0000-4000-8000-000000000001'
  };

  function fixedPage(kind) {
    const candidates = state.payload.pages.filter(page => page.showsLaterDivider);
    const reserved = candidates.find(page => page.id.toUpperCase() === fixedIDs[kind]);
    if (reserved) return reserved;
    const named = page => Number((page.title || '').toLowerCase() === 'now / later');
    return candidates.sort((a, b) => named(b) - named(a) ||
      (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.toUpperCase().localeCompare(b.id.toUpperCase()))[0];
  }

  function ensureVisiblePage() {
    const nowPage = fixedPage('nowLater');
    if (!nowPage || nowPage.id !== state.payload.currentPageID || fixedTabVisible('nowLater')) return;
    const other = state.payload.pages.find(page => page.id !== nowPage.id);
    if (other) {
      state.payload.currentPageID = other.id;
      state.editingLineID = null;
      state.editingCell = null;
      persistLocal();
    } else {
      addPage('note');
    }
  }

  function openFixedPage(kind) {
    const page = fixedPage(kind);
    if (page) selectPage(page.id);
    else addPage(kind);
  }

  function addPage(kind = 'note') {
    checkpoint();
    const reserved = new Set(state.payload.pages.map((p) => p.untitledNumber).filter(Boolean));
    let n = 1;
    while (reserved.has(n)) n++;
    const id = fixedIDs[kind];
    // Older clients may have explicitly converted a special page to an ordinary note.
    const occupied = id && state.payload.pages.some(page => page.id.toUpperCase() === id);
    const page = makePage({ id: occupied ? undefined : id, untitledNumber: n });
    if (kind === 'nowLater') {
      page.title = fixedTabTitle(kind);
      page.showsLaterDivider = true;
    }
    state.payload.pages.push(page);
    delete state.payload.deletedPages?.[page.id];
    state.payload.currentPageID = page.id;
    state.payload.pageOrderUpdatedAt = stampAfter(state.payload.pageOrderUpdatedAt);
    state.editingLineID = kind === 'note' ? page.lines[0].id : null;
    state.editingCell = null;
    markChanged(false);
    renderAll();
    if (kind === 'note') focusLine(page.lines[0].id, 0);
  }

  function selectPage(id) {
    if (state.payload.currentPageID === id) return;
    state.payload.currentPageID = id;
    state.editingLineID = null;
    state.editingCell = null;
    persistLocal();
    renderAll();
  }

  function renamePage(id, nextTitle) {
    const page = state.payload.pages.find((p) => p.id === id);
    if (!page) return;
    const trimmed = nextTitle.replace(/\s+/g, ' ').trim();
    const title = trimmed || undefined;
    if (page.title === title) return;
    checkpoint();
    if (title) page.title = title;
    else delete page.title;
    page.updatedAt = nowApple();
    markChanged(false);
    renderTabs();
  }

  function sanitizeParents(pages, pinnedSet) {
    const ids = new Set(pages.map((p) => p.id));
    const rootIDs = new Set(pages.filter((p) => !pinnedSet.has(p.id) && !p.parentID).map((p) => p.id));
    for (const p of pages) {
      if (pinnedSet.has(p.id)) { delete p.parentID; continue; }
      if (p.parentID && (p.parentID === p.id || !ids.has(p.parentID) || !rootIDs.has(p.parentID))) {
        delete p.parentID;
      }
    }
  }

  function pinnedPageIDSet() {
    return new Set([fixedPage('nowLater')?.id].filter(Boolean));
  }

  function unpinnedPagesList() {
    const pinned = pinnedPageIDSet();
    return state.payload.pages.filter((p) => !pinned.has(p.id));
  }

  function rootUnpinnedPages() {
    return unpinnedPagesList().filter((p) => !p.parentID);
  }

  function childPages(parentID) {
    return unpinnedPagesList().filter((p) => p.parentID === parentID);
  }

  function isFolderPage(id) {
    return unpinnedPagesList().some((p) => p.parentID === id);
  }

  function activeFolderID() {
    const cur = currentPage();
    if (!cur) return null;
    if (cur.parentID && unpinnedPagesList().some((p) => p.id === cur.parentID && !p.parentID)) {
      return cur.parentID;
    }
    return isFolderPage(cur.id) ? cur.id : null;
  }

  function folderGroupTail(rootID, pages) {
    const parentIdx = pages.findIndex((p) => p.id === rootID);
    if (parentIdx < 0) return -1;
    let lastChild = parentIdx;
    for (let i = pages.length - 1; i >= 0; i--) {
      if (pages[i].parentID === rootID) { lastChild = Math.max(lastChild, i); break; }
    }
    return lastChild + 1;
  }

  function nestPage(childID, parentID) {
    const pinned = pinnedPageIDSet();
    if (childID === parentID || pinned.has(childID) || pinned.has(parentID)) return;
    const child = state.payload.pages.find((p) => p.id === childID);
    const target = state.payload.pages.find((p) => p.id === parentID);
    if (!child || !target) return;
    const rootID = (target.parentID && !pinned.has(target.parentID)) ? target.parentID : target.id;
    if (rootID === childID) return;
    checkpoint();
    const now = nowApple();
    for (const p of state.payload.pages) {
      if (p.id === childID || p.parentID === childID) {
        p.parentID = rootID;
        p.updatedAt = now;
      }
    }
    sanitizeParents(state.payload.pages, pinned);
    const idx = state.payload.pages.findIndex((p) => p.id === childID);
    if (idx >= 0) {
      const [moving] = state.payload.pages.splice(idx, 1);
      const tail = folderGroupTail(rootID, state.payload.pages);
      state.payload.pages.splice(tail >= 0 ? tail : state.payload.pages.length, 0, moving);
    }
    state.payload.currentPageID = childID;
    state.payload.pageOrderUpdatedAt = now;
    markChanged(false);
    renderAll();
  }

  function unnestPage(childID) {
    const idx = state.payload.pages.findIndex((p) => p.id === childID);
    if (idx < 0 || !state.payload.pages[idx].parentID) return;
    const formerParent = state.payload.pages[idx].parentID;
    checkpoint();
    const now = nowApple();
    delete state.payload.pages[idx].parentID;
    state.payload.pages[idx].updatedAt = now;
    const [moving] = state.payload.pages.splice(idx, 1);
    const tail = folderGroupTail(formerParent, state.payload.pages);
    state.payload.pages.splice(tail >= 0 ? tail : state.payload.pages.length, 0, moving);
    state.payload.currentPageID = childID;
    state.payload.pageOrderUpdatedAt = now;
    markChanged(false);
    renderAll();
  }

  function addChildPage(parentID) {
    const target = unpinnedPagesList().find((p) => p.id === parentID);
    if (!target) return;
    const rootID = target.parentID || target.id;
    checkpoint();
    const now = nowApple();
    const reserved = new Set(state.payload.pages.map((p) => p.untitledNumber).filter(Boolean));
    let n = 1;
    while (reserved.has(n)) n++;
    const page = makePage({ untitledNumber: n, parentID: rootID, createdAt: now, updatedAt: now });
    const tail = folderGroupTail(rootID, state.payload.pages);
    state.payload.pages.splice(tail >= 0 ? tail : state.payload.pages.length, 0, page);
    state.payload.currentPageID = page.id;
    state.payload.pageOrderUpdatedAt = now;
    state.editingLineID = null;
    state.editingCell = null;
    markChanged(false);
    renderAll();
  }

  function movePageBy(id, delta) {
    const page = state.payload.pages.find((p) => p.id === id);
    if (!page) return;
    const scope = page.parentID ? childPages(page.parentID) : rootUnpinnedPages();
    const sIdx = scope.findIndex((p) => p.id === id);
    const sTo = sIdx + delta;
    if (sIdx < 0 || sTo < 0 || sTo >= scope.length) return;
    const targetID = scope[sTo].id;
    const idx = state.payload.pages.findIndex((p) => p.id === id);
    const to = state.payload.pages.findIndex((p) => p.id === targetID);
    if (idx < 0 || to < 0) return;
    checkpoint();
    const [p] = state.payload.pages.splice(idx, 1);
    state.payload.pages.splice(to, 0, p);
    state.payload.pageOrderUpdatedAt = nowApple();
    markChanged(false);
    renderTabs();
  }

  function deletePage(id) {
    const idx = state.payload.pages.findIndex((p) => p.id === id);
    if (idx < 0) return;
    checkpoint();
    const now = nowApple();
    if (state.payload.pages.length === 1) {
      const p = state.payload.pages[0];
      delete p.title;
      delete p.parentID;
      p.lines = [makeLine()];
      p.showsLaterDivider = false;
      p.updatedAt = now;
    } else {
      for (const p of state.payload.pages) {
        if (p.parentID === id) {
          delete p.parentID;
          p.updatedAt = now;
        }
      }
      state.payload.pages.splice(idx, 1);
      state.payload.deletedPages = state.payload.deletedPages || {};
      state.payload.deletedPages[id] = now;
      state.payload.pageOrderUpdatedAt = now;
      if (state.payload.currentPageID === id) {
        state.payload.currentPageID = state.payload.pages[Math.min(idx, state.payload.pages.length - 1)].id;
      }
    }
    state.editingLineID = null;
    state.editingCell = null;
    markChanged(false);
    renderAll();
  }

  function addLineInSection(section) {
    const page = editorPage();
    checkpointEditor();
    const lines = page.lines;
    const doneStart = page.showsLaterDivider ? lines.findIndex(isLineDone) : -1;
    const doneIdx = doneStart === -1 ? lines.length : doneStart;
    const laterRel = lines.slice(0, doneIdx).findIndex((l) => l.later);
    const laterIdx = laterRel === -1 ? doneIdx : laterRel;

    let line, insertAt;
    if (section === 'later') {
      line = makeLine({ later: true });
      insertAt = doneIdx;
    } else if (section === 'done') {
      line = makeLine({ done: true, completedAt: nowApple() });
      insertAt = lines.length;
    } else {
      line = makeLine({ later: false });
      insertAt = laterIdx;
    }
    lines.splice(insertAt, 0, line);
    const parent = headingFolds(lines).hiddenBy.get(line.id);
    if (parent) delete parent.collapsed;
    state.editingLineID = line.id;
    state.editingCell = null;
    commitEditor();
    renderAll();
    focusLine(line.id, 0);
  }

  function toggleChecked(lineID) {
    const page = editorPage();
    const idx = page.lines.findIndex((l) => l.id === lineID);
    if (idx < 0 || page.lines[idx].table) return;
    checkpointEditor();
    const item = page.lines[idx];
    const nextChecked = !item.checked;
    item.checked = nextChecked;
    const now = nowApple();
    if (page.showsLaterDivider && item.style === 'checklist') {
      if (nextChecked) {
        item.done = true;
        item.completedAt = now;
      } else {
        delete item.done;
        delete item.completedAt;
      }
      page.lines.splice(idx, 1);
      if (nextChecked) {
        const doneStart = page.lines.findIndex(isLineDone);
        page.lines.splice(doneStart === -1 ? page.lines.length : doneStart, 0, item);
      } else {
        let insertAt;
        if (item.later) {
          const doneStart = page.lines.findIndex(isLineDone);
          insertAt = doneStart === -1 ? page.lines.length : doneStart;
        } else {
          const boundary = page.lines.findIndex((l) => l.later || isLineDone(l));
          insertAt = boundary === -1 ? page.lines.length : boundary;
        }
        page.lines.splice(insertAt, 0, item);
      }
    } else {
      if (item.style === 'checklist' && nextChecked) item.completedAt = now;
      else delete item.completedAt;
    }
    commitEditor();
    renderAll();
  }

  function splitListItem(lineID, selStart, selEnd) {
    const page = editorPage();
    const idx = page.lines.findIndex((l) => l.id === lineID);
    if (idx < 0) return;
    const line = page.lines[idx];
    if (line.style === 'plain') return;
    checkpointEditor();

    if ((line.text || '') === '' && selStart === 0 && selEnd === 0) {
      const inDone = page.showsLaterDivider && isLineDone(line);
      page.lines[idx] = makeLine({
        id: line.id,
        style: 'plain',
        later: line.later,
        done: inDone,
        completedAt: inDone ? (line.completedAt ?? nowApple()) : undefined
      });
      commitEditor();
      renderAll();
      focusLine(line.id, 0);
      return;
    }

    const leading = sliceLine(line, 0, selStart);
    leading.id = line.id;
    const inDone = Boolean(line.done);
    let trailing;
    if (selEnd >= (line.text || '').length) {
      trailing = makeLine({
        style: line.style,
        checked: inDone && line.style === 'checklist',
        completedAt: inDone ? nowApple() : undefined,
        later: line.later,
        done: inDone
      });
    } else {
      trailing = sliceLine(line, selEnd, line.text.length);
      if (inDone) {
        trailing.done = true;
        trailing.checked = line.style === 'checklist';
        trailing.completedAt = nowApple();
      } else {
        trailing.checked = false;
        delete trailing.completedAt;
      }
    }
    page.lines.splice(idx, 1, leading, trailing);
    if (page.showsLaterDivider) page.lines = orderedLines(page.lines);
    state.editingLineID = trailing.id;
    commitEditor();
    renderAll();
    focusLine(trailing.id, 0);
  }

  /// Exact symmetric drag drop into (section, indexWithinSection) matching Mac Store.moveLines
  function moveLineTo(lineID, section, indexInSection) {
    const page = editorPage();
    const oldIdx = page.lines.findIndex((l) => l.id === lineID);
    if (oldIdx < 0) return;

    const grouped = Boolean(page.showsLaterDivider);
    const targetSection = grouped ? section : 'now';

    const beforeJSON = JSON.stringify(page.lines);
    const copyLines = JSON.parse(beforeJSON);
    const [item] = copyLines.splice(oldIdx, 1);
    const now = nowApple();

    if (grouped) {
      if (targetSection === 'now') {
        item.later = false;
        if (isLineDone(item)) {
          delete item.done;
          if (item.style === 'checklist') item.checked = false;
          delete item.completedAt;
        }
      } else if (targetSection === 'later') {
        item.later = true;
        if (isLineDone(item)) {
          delete item.done;
          if (item.style === 'checklist') item.checked = false;
          delete item.completedAt;
        }
      } else if (targetSection === 'done') {
        item.done = true;
        if (item.style === 'checklist') item.checked = true;
        item.completedAt = item.completedAt ?? now;
      }
    }

    const ordered = grouped ? orderedLines(copyLines) : copyLines;
    const doneIdxRaw = grouped ? ordered.findIndex(isLineDone) : -1;
    const doneStart = doneIdxRaw === -1 ? ordered.length : doneIdxRaw;
    const laterRel = grouped ? ordered.slice(0, doneStart).findIndex((l) => l.later) : -1;
    const laterStart = laterRel === -1 ? doneStart : laterRel;

    let start = 0, end = ordered.length;
    if (grouped) {
      if (targetSection === 'now') { start = 0; end = laterStart; }
      else if (targetSection === 'later') { start = laterStart; end = doneStart; }
      else { start = doneStart; end = ordered.length; }
    }
    const clampedOffset = Math.max(0, Math.min(indexInSection, end - start));
    ordered.splice(start + clampedOffset, 0, item);

    if (JSON.stringify(ordered) === beforeJSON) return;
    checkpointEditor();
    page.lines = ordered;
    commitEditor();
    renderAll();
  }

  function appendLineTo(prev, other) {
    const prevText = prev.text || '';
    const otherText = other.text || '';
    const base = prevText.length;
    const nextLength = base + otherText.length;
    for (const [wholeKey, rangeKey] of [['bold', 'boldRanges'], ['strike', 'strikeRanges']]) {
      const merged = rangesToSet(prev[rangeKey], base, prev[wholeKey]);
      const rhs = rangesToSet(other[rangeKey], otherText.length, other[wholeKey]);
      for (const i of rhs) merged.add(base + i);
      const res = setToRanges(merged, nextLength);
      prev[wholeKey] = res.whole;
      if (res.ranges) prev[rangeKey] = res.ranges;
      else delete prev[rangeKey];
    }
    const headings = new Set(prev.headingStarts || []);
    if (base === 0 && (other.headingStarts || []).includes(0)) headings.add(0);
    for (const start of (other.headingStarts || [])) {
      if (start > 0) headings.add(base + start);
    }
    if (headings.size > 0) prev.headingStarts = [...headings].sort((a, b) => a - b);
    else delete prev.headingStarts;
    prev.text = prevText + otherText;
  }

  function sameLineSection(a, b, grouped) {
    return grouped
      ? (isLineDone(a) === isLineDone(b) && Boolean(a.later) === Boolean(b.later))
      : (Boolean(a.later) === Boolean(b.later));
  }

  function backspaceAtStart(lineID) {
    const page = editorPage();
    const idx = page.lines.findIndex((l) => l.id === lineID);
    if (idx < 0 || page.lines[idx].table) return false;
    const current = page.lines[idx];
    const grouped = Boolean(page.showsLaterDivider);
    const folds = headingFolds(page.lines);
    let prevIdx = -1;
    for (let j = idx - 1; j >= 0; j--) {
      if (!folds.hiddenBy.has(page.lines[j].id)) { prevIdx = j; break; }
    }
    const prevSameSection = prevIdx >= 0 && sameLineSection(page.lines[prevIdx], current, grouped);
    const currentText = current.text || '';

    if ((current.style || 'plain') !== 'plain' && (currentText !== '' || !prevSameSection)) {
      checkpointEditor();
      current.style = 'plain';
      current.checked = false;
      if (!grouped || !isLineDone(current)) {
        current.later = false;
        delete current.done;
        delete current.completedAt;
      }
      if (grouped) page.lines = orderedLines(page.lines);
      state.editingLineID = current.id;
      state.editingCell = null;
      commitEditor();
      renderAll();
      focusLine(current.id, 0);
      return true;
    }

    if (currentText === '') {
      if (prevIdx >= 0 && prevSameSection) {
        const prev = page.lines[prevIdx];
        checkpointEditor();
        page.lines.splice(idx, 1);
        if (prev.table) {
          state.editingLineID = null;
          state.editingCell = { lineID: prev.id, cellID: prev.table.cells[0]?.id };
        } else {
          state.editingLineID = prev.id;
          state.editingCell = null;
        }
        commitEditor();
        renderAll();
        if (!prev.table) focusLine(prev.id, (prev.text || '').length);
        return true;
      }
      if ((current.headingStarts || []).includes(0)) {
        checkpointEditor();
        const nextHeadings = (current.headingStarts || []).filter((s) => s !== 0);
        if (nextHeadings.length > 0) current.headingStarts = nextHeadings;
        else {
          delete current.headingStarts;
          delete current.collapsed;
        }
        state.editingLineID = current.id;
        state.editingCell = null;
        commitEditor();
        renderAll();
        focusLine(current.id, 0);
        return true;
      }
      return false;
    }

    if ((current.style || 'plain') === 'plain' && prevIdx === idx - 1 && prevSameSection &&
        !page.lines[prevIdx].table && page.lines[prevIdx].style !== 'checklist' && !page.lines[prevIdx].collapsed) {
      const prev = page.lines[prevIdx];
      const joinCaret = (prev.text || '').length;
      checkpointEditor();
      appendLineTo(prev, current);
      page.lines.splice(idx, 1);
      state.editingLineID = prev.id;
      state.editingCell = null;
      commitEditor();
      renderAll();
      focusLine(prev.id, joinCaret);
      return true;
    }
    return false;
  }

  function deleteLine(lineID) {
    const page = editorPage();
    const idx = page.lines.findIndex((l) => l.id === lineID);
    if (idx < 0) return;
    checkpointEditor();
    page.lines.splice(idx, 1);
    if (page.lines.length === 0) page.lines.push(makeLine());
    state.editingLineID = null;
    state.editingCell = null;
    commitEditor();
    renderAll();
  }

  function activeLine() {
    const page = editorPage();
    if (state.editingCell) return page.lines.find((l) => l.id === state.editingCell.lineID) || null;
    if (state.editingLineID) return page.lines.find((l) => l.id === state.editingLineID) || null;
    const { hiddenBy } = headingFolds(page.lines);
    return page.lines.findLast(line => !hiddenBy.has(line.id)) || null;
  }

  function toggleHeadingAction() {
    const line = activeLine();
    if (!line || line.table) return;
    checkpointEditor();
    const text = line.text || '';
    const pos = Math.min(state.lastSelection.start || 0, text.length);
    const start = lineStartOf(text, pos);
    const set = new Set(line.headingStarts || []);
    if (set.has(start)) set.delete(start);
    else set.add(start);
    const arr = Array.from(set).sort((a, b) => a - b);
    if (arr.length) line.headingStarts = arr;
    else { delete line.headingStarts; delete line.collapsed; }
    commitEditor();
    renderAll();
    focusLine(line.id, pos);
  }

  function toggleFormatAction(format) {
    if (state.editingCell) {
      const page = editorPage();
      const line = page.lines.find((l) => l.id === state.editingCell.lineID);
      const cell = line && line.table && line.table.cells.find((c) => c.id === state.editingCell.cellID);
      if (!cell) return;
      checkpointEditor();
      if (format === 'bold') {
        cell.isBold = !cell.isBold;
        if (!cell.isBold) delete cell.isBold;
        delete cell.boldOffsets;
      } else {
        cell.isStruck = !cell.isStruck;
        if (!cell.isStruck) delete cell.isStruck;
        delete cell.strikeOffsets;
      }
      commitEditor();
      renderAll();
      return;
    }

    const line = activeLine();
    if (!line || line.table) return;
    checkpointEditor();
    const text = line.text || '';
    const start = Math.min(state.lastSelection.start || 0, text.length);
    const end = Math.min(state.lastSelection.end || 0, text.length);
    const keyFlag = format === 'bold' ? 'bold' : 'strike';
    const keyRanges = format === 'bold' ? 'boldRanges' : 'strikeRanges';

    if (end > start && text.length > 0) {
      const set = rangesToSet(line[keyRanges], text.length, line[keyFlag]);
      let allOn = true;
      for (let i = start; i < end; i++) if (!set.has(i)) { allOn = false; break; }
      for (let i = start; i < end; i++) {
        if (allOn) set.delete(i);
        else set.add(i);
      }
      const res = setToRanges(set, text.length);
      line[keyFlag] = res.whole;
      if (res.ranges) line[keyRanges] = res.ranges;
      else delete line[keyRanges];
    } else {
      line[keyFlag] = !line[keyFlag];
      delete line[keyRanges];
    }
    commitEditor();
    renderAll();
    focusLine(line.id, start, end);
  }

  function toggleStyleAction(style) {
    const page = editorPage();
    const line = activeLine();
    if (!line || line.table) return;
    const idx = page.lines.findIndex((l) => l.id === line.id);
    if (idx < 0) return;
    checkpointEditor();
    const nextStyle = line.style === style ? 'plain' : style;
    const text = line.text || '';
    const selStart = state.editingLineID === line.id ? (state.lastSelection.start ?? text.length) : text.length;
    const selEnd = state.editingLineID === line.id ? (state.lastSelection.end ?? selStart) : selStart;
    const parts = styledParagraphs(line, nextStyle, selStart, selEnd);
    if (parts) {
      page.lines.splice(idx, 1, ...parts);
    }
    if (page.showsLaterDivider) page.lines = orderedLines(page.lines);
    commitEditor();
    renderAll();
    const updated = page.lines.find((l) => l.id === line.id);
    focusLine(line.id, updated ? (updated.text || '').length : 0);
  }

  function insertTableAction() {
    const page = editorPage();
    checkpointEditor();
    const anchor = activeLine();
    const anchorIdx = anchor ? page.lines.findIndex((l) => l.id === anchor.id) : -1;
    const inDone = page.showsLaterDivider && anchor && isLineDone(anchor);
    const tblLine = makeLine({
      later: anchor ? anchor.later : false,
      done: inDone,
      completedAt: inDone ? nowApple() : undefined,
      table: makeTable(2, 2)
    });
    if (anchor && !anchor.table && anchor.style === 'plain' && !(anchor.text || '').trim()) {
      tblLine.id = anchor.id;
      page.lines[anchorIdx] = tblLine;
    } else if (anchorIdx >= 0) {
      page.lines.splice(anchorIdx + 1, 0, tblLine);
    } else {
      page.lines.push(tblLine);
    }
    state.editingLineID = null;
    state.editingCell = { lineID: tblLine.id, cellID: tblLine.table.cells[0].id };
    const parent = headingFolds(page.lines).hiddenBy.get(tblLine.id);
    if (parent) delete parent.collapsed;
    commitEditor();
    renderAll();
  }

  function toggleGroupsAction() {
    const page = editorPage();
    if (!page.showsLaterDivider) {
      checkpointEditor();
      const now = nowApple();
      page.showsLaterDivider = true;
      for (const l of page.lines) {
        if (l.style === 'checklist' && l.checked) {
          l.done = true;
          if (l.completedAt == null) l.completedAt = now;
        }
      }
      page.lines = orderedLines(page.lines);
      commitEditor();
      renderAll();
      return;
    }
    openModal(`
      <h3 class="modal-title">Now / Later / Done</h3>
      <p class="modal-desc">${t('confirmMerge')}</p>
      <div class="btn-row">
        <button class="btn" id="m-cancel">${t('cancel')}</button>
        <button class="btn primary" id="m-confirm">${t('merge')}</button>
      </div>
    `);
    document.getElementById('m-cancel').onclick = closeModal;
    document.getElementById('m-confirm').onclick = () => {
      closeModal();
      checkpointEditor();
      for (const l of page.lines) {
        l.later = false;
        if (l.done) {
          delete l.done;
          if (!isLineDone(l)) delete l.completedAt;
        }
      }
      page.showsLaterDivider = false;
      commitEditor();
      renderAll();
    };
  }

  // --- Table mutations ---

  function tableMutate(lineID, fn) {
    const page = editorPage();
    const line = page.lines.find((l) => l.id === lineID);
    if (!line || !line.table) return;
    checkpointEditor();
    fn(line.table);
    commitEditor();
    renderAll();
  }

  function tableAddRow(lineID) {
    tableMutate(lineID, (tbl) => {
      const r = tbl.rowHeights.length;
      const cols = tbl.columnWidths.length;
      tbl.rowHeights.push(30);
      for (let c = 0; c < cols; c++) {
        tbl.cells.push({ id: uuid(), row: r, column: c, rowSpan: 1, columnSpan: 1, text: '' });
      }
    });
  }

  function tableAddCol(lineID) {
    tableMutate(lineID, (tbl) => {
      const c = tbl.columnWidths.length;
      const rows = tbl.rowHeights.length;
      tbl.columnWidths.push(88);
      for (let r = 0; r < rows; r++) {
        tbl.cells.push({ id: uuid(), row: r, column: c, rowSpan: 1, columnSpan: 1, text: '' });
      }
    });
  }

  function tableDeleteRow(lineID, targetRow) {
    tableMutate(lineID, (tbl) => {
      if (tbl.rowHeights.length <= 1) return;
      tbl.rowHeights.splice(targetRow, 1);
      const next = [];
      for (const cell of tbl.cells) {
        const end = cell.row + (cell.rowSpan || 1) - 1;
        if (cell.row === targetRow && end === targetRow) continue;
        if (cell.row <= targetRow && targetRow <= end) {
          cell.rowSpan = Math.max(1, (cell.rowSpan || 1) - 1);
        } else if (cell.row > targetRow) {
          cell.row -= 1;
        }
        next.push(cell);
      }
      tbl.cells = next;
    });
  }

  function tableDeleteCol(lineID, targetCol) {
    tableMutate(lineID, (tbl) => {
      if (tbl.columnWidths.length <= 1) return;
      tbl.columnWidths.splice(targetCol, 1);
      const next = [];
      for (const cell of tbl.cells) {
        const end = cell.column + (cell.columnSpan || 1) - 1;
        if (cell.column === targetCol && end === targetCol) continue;
        if (cell.column <= targetCol && targetCol <= end) {
          cell.columnSpan = Math.max(1, (cell.columnSpan || 1) - 1);
        } else if (cell.column > targetCol) {
          cell.column -= 1;
        }
        next.push(cell);
      }
      tbl.cells = next;
    });
  }

  // --- Native-feel Long-Press Drag Reordering (touch + mouse) ---

  const drag = {
    timer: null,
    active: false,
    lineID: null,
    originEl: null,
    ghostEl: null,
    indicatorEl: null,
    startX: 0,
    startY: 0,
    lastY: 0,
    offsetY: 20,
    target: null, // { section, index }
    armedTrash: false,
    scrollRaf: null
  };

  function cancelLongPressTimer() {
    if (drag.timer) {
      clearTimeout(drag.timer);
      drag.timer = null;
    }
  }

  function attachLongPressDrag(el, lineID) {
    const startPending = (clientX, clientY, targetNode) => {
      if (drag.active) return;
      if (targetNode && (targetNode.closest('textarea') || targetNode.closest('button'))) return;
      cancelLongPressTimer();
      drag.startX = clientX;
      drag.startY = clientY;
      drag.lastY = clientY;
      drag.timer = setTimeout(() => {
        drag.timer = null;
        beginDrag(el, lineID, drag.lastY);
      }, 320);
    };

    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { cancelLongPressTimer(); return; }
      const touch = e.touches[0];
      startPending(touch.clientX, touch.clientY, e.target);
    }, { passive: true });

    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      startPending(e.clientX, e.clientY, e.target);
    });
  }

  function beginDrag(el, lineID, clientY) {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (navigator.vibrate) try { navigator.vibrate(12); } catch {}

    const rect = el.getBoundingClientRect();
    drag.active = true;
    drag.lineID = lineID;
    drag.originEl = el;
    drag.offsetY = Math.max(12, Math.min(clientY - rect.top, 44));
    drag.lastY = clientY;
    drag.target = null;
    drag.armedTrash = false;

    el.classList.add('drag-origin');
    document.getElementById('note-surface').classList.add('is-dragging');
    const trash = document.getElementById('drag-trash');
    trash.textContent = t('dragToDelete');
    trash.classList.remove('hidden', 'armed');

    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    const clone = el.cloneNode(true);
    clone.classList.remove('drag-origin');
    ghost.appendChild(clone);
    ghost.style.top = `${clientY - drag.offsetY}px`;
    document.body.appendChild(ghost);
    drag.ghostEl = ghost;

    const indicator = document.createElement('div');
    indicator.className = 'drop-indicator';
    drag.indicatorEl = indicator;

    updateDragTarget(clientY);
    startEdgeScrollLoop();
  }

  function updateDragTarget(clientY) {
    if (!drag.active) return;
    drag.lastY = clientY;
    if (drag.ghostEl) drag.ghostEl.style.top = `${clientY - drag.offsetY}px`;

    const trash = document.getElementById('drag-trash');
    const trashRect = trash.getBoundingClientRect();
    const overTrash = clientY >= trashRect.top - 8 && clientY <= trashRect.bottom + 16;
    drag.armedTrash = overTrash;
    trash.classList.toggle('armed', overTrash);
    trash.textContent = overTrash ? t('releaseToDelete') : t('dragToDelete');

    if (overTrash) {
      if (drag.indicatorEl.parentNode) drag.indicatorEl.remove();
      drag.target = null;
      return;
    }

    const page = editorPage();
    const grouped = Boolean(page.showsLaterDivider);
    const listEl = drag.originEl.closest('.note-list');
    const children = Array.from(listEl.children).filter((c) => c !== drag.indicatorEl);

    let section = 'now';
    if (grouped) {
      const laterDiv = listEl.querySelector('.section-divider[data-section="later"]');
      const doneDiv = listEl.querySelector('.section-divider[data-section="done"]');
      if (doneDiv && clientY >= doneDiv.getBoundingClientRect().top) {
        section = 'done';
      } else if (laterDiv && clientY >= laterDiv.getBoundingClientRect().top) {
        section = 'later';
      } else {
        section = 'now';
      }
    }

    // Collect non-dragging row elements inside `section`
    const sectionRows = children.filter((node) => {
      if (!node.dataset.lineId || node.dataset.lineId === drag.lineID) return false;
      if (!grouped) return true;
      return node.dataset.section === section;
    });

    let insertBeforeNode = null;
    for (let i = 0; i < sectionRows.length; i++) {
      const r = sectionRows[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) {
        insertBeforeNode = sectionRows[i];
        break;
      }
    }

    const remaining = page.lines.filter(line => line.id !== drag.lineID &&
      (!grouped || (isLineDone(line) ? 'done' : line.later ? 'later' : 'now') === section));
    const insertion = insertBeforeNode ? remaining.findIndex(line => line.id === insertBeforeNode.dataset.lineId) : remaining.length;
    drag.target = { section, index: insertion };

    if (insertBeforeNode) {
      listEl.insertBefore(drag.indicatorEl, insertBeforeNode);
    } else if (sectionRows.length > 0) {
      const last = sectionRows[sectionRows.length - 1];
      last.after(drag.indicatorEl);
    } else if (grouped) {
      const div = listEl.querySelector(`.section-divider[data-section="${section}"]`);
      if (div) {
        const nextSlot = div.nextElementSibling;
        if (nextSlot && nextSlot.classList.contains('empty-section-slot')) nextSlot.after(drag.indicatorEl);
        else div.after(drag.indicatorEl);
      } else {
        listEl.appendChild(drag.indicatorEl);
      }
    } else {
      listEl.appendChild(drag.indicatorEl);
    }
  }

  function startEdgeScrollLoop() {
    const surface = document.getElementById('note-surface');
    const step = () => {
      if (!drag.active) return;
      const rect = surface.getBoundingClientRect();
      const band = 56;
      if (drag.lastY < rect.top + band) {
        const ratio = Math.min(1, (rect.top + band - drag.lastY) / band);
        surface.scrollTop -= Math.ceil(10 * ratio);
        updateDragTarget(drag.lastY);
      } else if (drag.lastY > rect.bottom - band && !drag.armedTrash) {
        const ratio = Math.min(1, (drag.lastY - (rect.bottom - band)) / band);
        surface.scrollTop += Math.ceil(10 * ratio);
        updateDragTarget(drag.lastY);
      }
      drag.scrollRaf = requestAnimationFrame(step);
    };
    drag.scrollRaf = requestAnimationFrame(step);
  }

  function endDrag(commit) {
    cancelLongPressTimer();
    if (!drag.active) return;
    if (drag.scrollRaf) { cancelAnimationFrame(drag.scrollRaf); drag.scrollRaf = null; }

    const lineID = drag.lineID;
    const target = drag.target;
    const armedTrash = drag.armedTrash;

    if (drag.originEl) drag.originEl.classList.remove('drag-origin');
    if (drag.ghostEl) drag.ghostEl.remove();
    if (drag.indicatorEl && drag.indicatorEl.parentNode) drag.indicatorEl.remove();
    document.getElementById('note-surface').classList.remove('is-dragging');
    const trash = document.getElementById('drag-trash');
    trash.classList.add('hidden');
    trash.classList.remove('armed');

    drag.active = false;
    drag.lineID = null;
    drag.originEl = null;
    drag.ghostEl = null;
    drag.indicatorEl = null;
    drag.target = null;
    drag.armedTrash = false;
    state.suppressClickUntil = Date.now() + 350;

    if (!commit || !lineID) return;
    if (armedTrash) {
      deleteLine(lineID);
    } else if (target) {
      moveLineTo(lineID, target.section, target.index);
    }
  }

  // Global touch/mouse move/end listeners for drag
  window.addEventListener('touchmove', (e) => {
    if (drag.active) {
      e.preventDefault();
      if (e.touches.length) updateDragTarget(e.touches[0].clientY);
      return;
    }
    if (drag.timer && e.touches.length) {
      const touch = e.touches[0];
      drag.lastY = touch.clientY;
      if (Math.hypot(touch.clientX - drag.startX, touch.clientY - drag.startY) > 8) {
        cancelLongPressTimer();
      }
    }
  }, { passive: false });

  window.addEventListener('touchend', () => endDrag(true));
  window.addEventListener('touchcancel', () => endDrag(false));

  window.addEventListener('mousemove', (e) => {
    if (drag.active) {
      e.preventDefault();
      updateDragTarget(e.clientY);
      return;
    }
    if (drag.timer) {
      drag.lastY = e.clientY;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 8) {
        cancelLongPressTimer();
      }
    }
  });
  window.addEventListener('mouseup', () => endDrag(true));

  // --- Rendering ---

  function fixedTabTitle(kind) {
    return 'Now / Later';
  }

  function fixedTabVisible(kind) {
    return localStorage.getItem(LS_HIDDEN_TABS + '.' + kind) !== 'hidden';
  }

  function refreshTopBar() {
    const now = new Date();
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const time = document.getElementById('today-date');
    time.dateTime = key;
    time.textContent = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
      month: 'numeric', day: 'numeric', weekday: window.innerWidth < 365 ? 'short' : 'long'
    }).format(now);
    time.title = time.textContent;
    const button = document.getElementById('btn-new-now');
    if (button) {
      const active = fixedPage('nowLater')?.id === state.payload.currentPageID;
      button.textContent = fixedTabTitle('nowLater');
      button.className = 'page-tab' + (active ? ' active' : '') + (fixedTabVisible('nowLater') ? '' : ' hidden');
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(active));
    }
  }

  function renderAll() {
    ensureVisiblePage();
    refreshTopBar();
    renderTabs();
    renderNoteList();
    renderTableBar();
    updateUndoButtons();
    updateToolbarActive();
  }

  function updateUndoButtons() {
    const u = document.getElementById('btn-undo');
    const r = document.getElementById('btn-redo');
    if (u) u.disabled = state.undoStack.length === 0;
    if (r) r.disabled = state.redoStack.length === 0;
  }

  function updateToolbarActive() {
    const page = currentPage();
    const nlBtn = document.querySelector('[data-action="groups"]');
    if (nlBtn) nlBtn.classList.toggle('active', Boolean(page.showsLaterDivider));
  }

  function renderTabs() {
    const scroll = document.getElementById('tabs-scroll');
    const subBar = document.getElementById('sub-tabs-bar');
    const subScroll = document.getElementById('sub-tabs-scroll');
    const addSubBtn = document.getElementById('btn-add-subpage');
    scroll.innerHTML = '';
    const activeFolder = activeFolderID();
    const roots = rootUnpinnedPages();

    const makeTabButton = (page, isSub) => {
      const btn = document.createElement('button');
      const isFolder = !isSub && isFolderPage(page.id);
      const isFolderActive = isFolder && activeFolder === page.id;
      const isCurrent = page.id === state.payload.currentPageID || isFolderActive;
      btn.type = 'button';
      btn.dataset.pageId = page.id;
      btn.className = 'page-tab' + (isSub ? ' sub-tab' : '') + (isCurrent ? ' active' : '');
      const label = document.createElement('span');
      label.textContent = pageDisplayTitle(page);
      btn.appendChild(label);
      if (isFolder) {
        const arrow = document.createElement('span');
        arrow.className = 'folder-arrow';
        arrow.innerHTML = isFolderActive
          ? '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>'
          : '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 2.5 8 6 4.5 9.5"/></svg>';
        btn.appendChild(arrow);
      }

      let suppressedClick = false;
      btn.onclick = () => {
        if (suppressedClick) { suppressedClick = false; return; }
        if (page.id === state.payload.currentPageID) openPageOptionsModal(page);
        else selectPage(page.id);
      };

      // Pointer drag: on mouse drag immediately past 5px, on touch after long-press or clear drag.
      let dragState = null;
      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const startX = e.clientX;
        const startY = e.clientY;
        let armed = e.pointerType === 'mouse';
        let holdTimer = null;
        if (!armed) {
          holdTimer = setTimeout(() => {
            armed = true;
            btn.classList.add('dragging');
          }, 260);
        }
        const clearDropTargets = () => {
          scroll.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
          document.querySelectorAll('.tab-insert-line').forEach((el) => el.remove());
        };
        const computeReorderSlot = (cx) => {
          const container = isSub ? subScroll : scroll;
          const items = [...container.querySelectorAll('.page-tab')];
          const siblings = items.map((el) => el.dataset.pageId);
          const fromIdx = siblings.indexOf(page.id);
          const minIdx = isSub ? 1 : 0;
          if (fromIdx < minIdx) return { container, dest: fromIdx, x: null };
          const rawGap = items.filter((el) => {
            const r = el.getBoundingClientRect();
            return (r.left + r.right) / 2 < cx;
          }).length;
          const gap = Math.min(Math.max(minIdx, rawGap), items.length);
          const dest = gap <= fromIdx ? gap : (gap > fromIdx + 1 ? gap - 1 : fromIdx);
          if (dest === fromIdx) return { container, dest, x: null };
          const cRect = container.getBoundingClientRect();
          let lineX;
          if (gap <= 0) {
            lineX = items[0].getBoundingClientRect().left - cRect.left + container.scrollLeft - 1;
          } else if (gap >= items.length) {
            lineX = items[items.length - 1].getBoundingClientRect().right - cRect.left + container.scrollLeft + 1;
          } else {
            const leftR = items[gap - 1].getBoundingClientRect();
            const rightR = items[gap].getBoundingClientRect();
            lineX = (leftR.right + rightR.left) / 2 - cRect.left + container.scrollLeft;
          }
          return { container, dest, x: lineX };
        };
        const findNestTarget = (cx, cy) => {
          if (isSub) return null;
          for (const candidate of scroll.querySelectorAll('.page-tab')) {
            const cid = candidate.dataset.pageId;
            if (!cid || cid === page.id) continue;
            const r = candidate.getBoundingClientRect();
            const inset = Math.min(14, r.width * 0.24);
            if (cy >= r.top - 10 && cy <= r.bottom + 10 && cx >= r.left + inset && cx <= r.right - inset) {
              return cid;
            }
          }
          return null;
        };
        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          if (!armed) {
            if (Math.hypot(dx, dy) > 8) { clearTimeout(holdTimer); cleanup(); }
            return;
          }
          if (!dragState) {
            if (Math.hypot(dx, dy) < 5) return;
            dragState = { nestTarget: null, unnestUp: false };
            btn.classList.add('dragging');
          }
          clearDropTargets();
          if (isSub && page.parentID) {
            const barRect = subScroll.getBoundingClientRect();
            dragState.unnestUp = ev.clientY < barRect.top - 12;
          }
          if (!dragState.unnestUp) {
            const target = findNestTarget(ev.clientX, ev.clientY);
            dragState.nestTarget = target;
            if (target) {
              const el = scroll.querySelector(`.page-tab[data-page-id="${target}"]`);
              if (el) el.classList.add('drop-target');
            } else {
              const slot = computeReorderSlot(ev.clientX);
              dragState.reorderDest = slot.dest;
              if (slot.x != null) {
                const bar = document.createElement('div');
                bar.className = 'tab-insert-line';
                bar.style.left = `${slot.x}px`;
                slot.container.appendChild(bar);
              }
            }
          }
        };
        const cleanup = () => {
          clearTimeout(holdTimer);
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', cleanup);
          btn.classList.remove('dragging');
          clearDropTargets();
        };
        const onUp = (ev) => {
          const active = dragState;
          dragState = null;
          cleanup();
          if (!active) return;
          suppressedClick = true;
          if (active.nestTarget) {
            nestPage(page.id, active.nestTarget);
          } else if (active.unnestUp) {
            unnestPage(page.id);
          } else {
            const slot = computeReorderSlot(ev.clientX);
            const container = isSub ? subScroll : scroll;
            const siblings = [...container.querySelectorAll('.page-tab')].map((el) => el.dataset.pageId);
            const fromIdx = siblings.indexOf(page.id);
            if (fromIdx >= 0 && slot.dest !== fromIdx) movePageBy(page.id, slot.dest - fromIdx);
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', cleanup);
      });
      return btn;
    };

    for (const page of roots) {
      const btn = makeTabButton(page, false);
      scroll.appendChild(btn);
      if (page.id === state.payload.currentPageID || (activeFolder && activeFolder === page.id)) {
        requestAnimationFrame(() => btn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' }));
      }
    }

    if (subBar && subScroll && addSubBtn) {
      if (activeFolder) {
        const parent = state.payload.pages.find((p) => p.id === activeFolder);
        const items = parent ? [parent, ...childPages(activeFolder)] : childPages(activeFolder);
        subScroll.innerHTML = '';
        for (const item of items) {
          const btn = makeTabButton(item, true);
          subScroll.appendChild(btn);
          if (item.id === state.payload.currentPageID) {
            requestAnimationFrame(() => btn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' }));
          }
        }
        addSubBtn.onclick = () => addChildPage(activeFolder);
        subBar.classList.remove('hidden');
      } else {
        subBar.classList.add('hidden');
        subScroll.innerHTML = '';
      }
    }
  }

  function headingAnchor(line, offset) {
    const anchor = document.createElement('span');
    anchor.className = 'heading-anchor' + (offset === 0 && line.style !== 'plain' ? ' has-list-marker' : '');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'heading-fold';
    button.setAttribute('aria-expanded', String(!line.collapsed));
    button.setAttribute('aria-label', lang === 'zh' ? (line.collapsed ? '展开标题' : '折叠标题') : (line.collapsed ? 'Expand heading' : 'Collapse heading'));
    button.onmousedown = event => event.preventDefault();
    button.onclick = event => {
      event.stopPropagation();
      checkpointEditor();
      if (line.collapsed) delete line.collapsed;
      else line.collapsed = true;
      state.editingLineID = null;
      state.editingCell = null;
      commitEditor();
      renderAll();
    };
    anchor.append(button);
    return anchor;
  }

  function renderRichLine(line, collapsible = false) {
    const frag = document.createDocumentFragment();
    const text = line.text || '';
    const rules = new Map(noteProjection(text, line.style === 'plain').rules.map(rule => [rule.start, rule.end]));
    const anchorAt = collapsible ? lastHeadingOffset(line) : -1;
    const boldSet = rangesToSet(line.boldRanges, text.length, line.bold);
    const strikeSet = rangesToSet(line.strikeRanges, text.length, line.strike);
    const headSet = headingLineMask(line);

    let i = 0;
    while (i < text.length) {
      if (i === anchorAt) frag.append(headingAnchor(line, i));
      if (rules.has(i)) {
        i = rules.get(i);
        frag.append(noteRule(i));
        continue;
      }
      const h = headSet.has(i);
      const b = boldSet.has(i);
      const s = strikeSet.has(i);
      let j = i + 1;
      while (j < text.length && j !== anchorAt && !rules.has(j) && headSet.has(j) === h && boldSet.has(j) === b && strikeSet.has(j) === s) j++;
      const chunk = text.slice(i, j).replace(/\r\n|[\r\u2028\u2029]/g, '\n');
      if (!h && !b && !s) {
        frag.appendChild(document.createTextNode(chunk));
      } else {
        const span = document.createElement('span');
        if (h) span.classList.add('seg-heading');
        if (b) span.classList.add('seg-bold');
        if (s) span.classList.add('seg-strike');
        span.textContent = chunk;
        frag.appendChild(span);
      }
      i = j;
    }
    if (anchorAt === text.length) frag.append(headingAnchor(line, anchorAt));
    return frag;
  }

  function autoSizeTextarea(el) {
    el.style.height = 'auto';
    el.style.height = Math.max(28, el.scrollHeight) + 'px';
  }

  function renderNoteList(listEl = document.getElementById('note-list'), page = editorPage()) {
    listEl.innerHTML = '';

    const lines = page.lines;
    const folds = headingFolds(lines);
    const grouped = Boolean(page.showsLaterDivider);
    const doneIdxRaw = grouped ? lines.findIndex(isLineDone) : -1;
    const doneStart = doneIdxRaw === -1 ? lines.length : doneIdxRaw;
    const laterRel = grouped ? lines.slice(0, doneStart).findIndex((l) => l.later) : -1;
    const laterStart = laterRel === -1 ? doneStart : laterRel;

    const addDivider = (section, label) => {
      const div = document.createElement('div');
      div.className = 'section-divider';
      div.dataset.section = section;
      div.innerHTML = `<span>${label}</span>`;
      listEl.appendChild(div);
    };

    const addEmptySlot = (section, hint) => {
      const slot = document.createElement('div');
      slot.className = 'empty-section-slot';
      slot.textContent = hint;
      slot.onclick = () => addLineInSection(section);
      listEl.appendChild(slot);
    };

    const appendRow = (idx, section) => {
      const line = lines[idx];
      if (folds.hiddenBy.has(line.id)) return;
      const node = line.table ? buildTableRow(line, section) : buildTextRow(page, line, idx, section, folds.controls.has(line.id));
      listEl.appendChild(node);
    };

    if (!grouped) {
      for (let i = 0; i < lines.length; i++) appendRow(i, 'now');
      return;
    }

    addDivider('now', 'Now');
    if (laterStart === 0) addEmptySlot('now', t('addInNow'));
    for (let i = 0; i < laterStart; i++) appendRow(i, 'now');

    addDivider('later', 'Later');
    if (laterStart === doneStart) addEmptySlot('later', t('addInLater'));
    for (let i = laterStart; i < doneStart; i++) appendRow(i, 'later');

    addDivider('done', 'Done');
    for (let i = doneStart; i < lines.length; i++) appendRow(i, 'done');
  }

  function buildTextRow(page, line, idx, section, collapsible) {
    const row = document.createElement('div');
    const isList = line.style !== 'plain';
    const done = isLineDone(line);
    const isEditing = state.editingLineID === line.id;
    row.className = 'note-row'
      + (isList ? ' is-list' : '')
      + (done ? ' is-done' : (line.later ? ' is-later' : ''))
      + (isEditing ? ' is-focused' : '');
    row.dataset.lineId = line.id;
    row.dataset.section = section;

    if (!isEditing) {
      attachLongPressDrag(row, line.id);
    }

    if (isList) {
      const gutter = document.createElement('div');
      const hasFirstHeading = Array.isArray(line.headingStarts) && line.headingStarts.includes(0);
      gutter.className = 'row-gutter' + (hasFirstHeading ? ' heading-gutter' : '');
      if (line.style === 'numbered') {
        const span = document.createElement('span');
        span.className = 'gutter-num';
        const num = numberAt(page, idx);
        span.textContent = num != null ? `${num}.` : '';
        gutter.appendChild(span);
      } else if (line.style === 'checklist') {
        const btn = document.createElement('button');
        btn.className = 'check-btn';
        btn.setAttribute('aria-label', 'toggle');
        btn.innerHTML = line.checked
          ? '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.3 7.7-5 5a1 1 0 0 1-1.4 0l-2.2-2.2a1 1 0 1 1 1.4-1.4l1.5 1.5 4.3-4.3a1 1 0 0 1 1.4 1.4z"/></svg>'
          : '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/></svg>';
        btn.onclick = (e) => {
          e.stopPropagation();
          toggleChecked(line.id);
        };
        gutter.appendChild(btn);
      }
      row.appendChild(gutter);
    }

    const body = document.createElement('div');
    body.className = 'row-body';

    if (isEditing) {
      const ta = document.createElement('textarea');
      ta.className = 'line-input'
        + (Array.isArray(line.headingStarts) && line.headingStarts.includes(0) ? ' is-heading' : '')
        + (line.bold ? ' is-bold' : '')
        + (line.strike ? ' is-strike' : '');
      ta.rows = 1;
      let projection = noteProjection(line.text || '', !isList);
      ta.value = projection.value;
      if (page.lines.length === 1) ta.placeholder = t('startTyping');
      ta.dataset.lineId = line.id;

      // The overlay follows the native textarea's line wrapping while it
      // draws controls and rules; the textarea still owns selection and IME.
      const mirror = document.createElement('div');
      function updateDecorations() {
        const heading = collapsible ? lastHeadingOffset(line) : -1;
        const hasRules = projection.rules.length > 0;
        ta.classList.toggle('with-rules', hasRules);
        if (heading < 0 && !hasRules) { mirror.remove(); return; }
        mirror.className = ta.className + ' heading-mirror';
        mirror.replaceChildren();
        const at = heading < 0 ? -1 : projection.field(heading);
        const events = projection.rules.map(rule => ({at: rule.view, rule: true}));
        if (at >= 0) events.unshift({at, rule: false});
        events.sort((a, b) => a.at - b.at);
        let pos = 0;
        const textUntil = end => {
          if (end <= pos) return;
          const span = document.createElement('span');
          span.setAttribute('aria-hidden', 'true');
          span.textContent = projection.value.slice(pos, end);
          mirror.append(span);
        };
        for (const event of events) {
          textUntil(event.at);
          mirror.append(event.rule ? noteRule() : headingAnchor(line, heading));
          pos = event.at + (event.rule ? 5 : 0);
        }
        if (hasRules) textUntil(projection.value.length);
        if (mirror.parentNode !== body) body.appendChild(mirror);
      }
      updateDecorations();
      let typedCheckpoint = false;
      ta.addEventListener('input', () => {
        const old = projection.value, next = ta.value;
        let a = 0, b = old.length, end = next.length;
        while (a < b && a < end && old[a] === next[a]) a++;
        while (b > a && end > a && old[b - 1] === next[end - 1]) { b--; end--; }
        const source = line.text || '';
        const start = projection.source(a), stop = projection.source(b);
        const inserted = next.slice(a, end);
        const raw = source.slice(0, start) + inserted + source.slice(stop);
        const updated = noteProjection(raw, !isList);
        const formed = updated.rules.length > projection.rules.length;
        if (!typedCheckpoint || formed) checkpointEditor();
        typedCheckpoint = !formed;
        if (formed) ta.dataset.ruleUndo = '1';
        else if (old !== next) delete ta.dataset.ruleUndo;
        if (next !== updated.value) {
          const cursor = i => updated.field(i <= a ? projection.source(i) : i <= end
            ? start + i - a : projection.source(b + i - end) + inserted.length - (stop - start));
          const left = cursor(ta.selectionStart), right = cursor(ta.selectionEnd);
          ta.value = updated.value;
          ta.setSelectionRange(left, right);
        }
        shiftLineFormatting(line, raw);
        projection = updated;
        updateDecorations();
        autoSizeTextarea(ta);
        recordSel();
        commitEditor();
      });
      const recordSel = () => {
        state.lastSelection = { start: projection.source(ta.selectionStart), end: projection.source(ta.selectionEnd) };
      };
      ta.addEventListener('select', recordSel);
      ta.addEventListener('keyup', recordSel);
      ta.addEventListener('mouseup', recordSel);
      ta.addEventListener('touchend', () => setTimeout(recordSel, 30));

      function eraseRule(backward) {
        const text = line.text || '';
        const start = projection.source(ta.selectionStart), end = projection.source(ta.selectionEnd);
        const range = ruleDeleteRange(text, projection.rules, start, end, backward);
        let caret = start;
        if (range) {
          checkpointEditor();
          shiftLineFormatting(line, text.slice(0, range[0]) + text.slice(range[1]));
          caret = range[0];
        } else {
          if (start !== end || start !== (backward ? 0 : text.length)) return false;
          const neighborIndex = idx + (backward ? -1 : 1);
          const neighbor = page.lines[neighborIndex];
          if (!neighbor || neighbor.style !== 'plain' || neighbor.table || isLineDone(neighbor) !== done ||
              (!done && !!neighbor.later !== !!line.later) || headingFolds(page.lines).hiddenBy.has(neighbor.id)) return false;
          const other = neighbor.text || '';
          const rules = noteProjection(other, true).rules;
          const rule = backward ? rules.at(-1) : rules[0];
          if (!rule || (backward ? rule.end !== other.length : rule.start !== 0)) return false;
          checkpointEditor();
          if (rule.start === 0 && rule.end === other.length) page.lines.splice(neighborIndex, 1);
          else if (backward) shiftLineFormatting(neighbor, other.slice(0, rule.start).replace(/(?:\r\n|[\r\n\u2028\u2029])$/, ''));
          else shiftLineFormatting(neighbor, other.slice(rule.end).replace(/^(?:\r\n|[\r\n\u2028\u2029])/, ''));
        }
        commitEditor();
        renderAll();
        focusLine(line.id, caret);
        const active = document.querySelector('textarea[data-line-id="' + line.id + '"]');
        if (active) active.dataset.ruleUndo = '1';
        return true;
      }
      function restoreRule() {
        if (!ta.dataset.ruleUndo) return false;
        undo();
        return true;
      }
      ta.addEventListener('beforeinput', event => {
        if (!event.cancelable || event.isComposing) return;
        if (event.inputType === 'historyUndo' && restoreRule()) event.preventDefault();
        if (event.inputType === 'deleteContentBackward' || event.inputType === 'deleteContentForward') {
          const backward = event.inputType === 'deleteContentBackward';
          if (eraseRule(backward)) {
            event.preventDefault();
            return;
          }
          if (backward && ta.selectionStart === 0 && ta.selectionEnd === 0 && backspaceAtStart(line.id)) {
            event.preventDefault();
          }
        }
      });
      ta.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && restoreRule()) {
          e.preventDefault();
          return;
        }
        if ((e.key === 'Backspace' || e.key === 'Delete') && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const backward = e.key === 'Backspace';
          if (eraseRule(backward)) {
            e.preventDefault();
            return;
          }
          if (backward && ta.selectionStart === 0 && ta.selectionEnd === 0 && backspaceAtStart(line.id)) {
            e.preventDefault();
            return;
          }
        }
        if (e.key === 'Enter' && !e.shiftKey && line.style !== 'plain') {
          e.preventDefault();
          splitListItem(line.id, projection.source(ta.selectionStart), projection.source(ta.selectionEnd));
        }
      });

      ta.addEventListener('blur', () => {
        if (state.dirty) syncWithCloud(true);
      });
      body.appendChild(ta);
      requestAnimationFrame(() => autoSizeTextarea(ta));
    } else {
      const display = document.createElement('div');
      const isEmpty = !(line.text || '');
      const hint = !collapsible && isEmpty && page.lines.length === 1;
      display.className = 'line-display' + (hint ? ' placeholder' : '');
      if (hint) {
        display.textContent = t('startTyping');
      } else if (!isEmpty || collapsible) {
        display.appendChild(renderRichLine(line, collapsible));
      } else {
        display.innerHTML = '&nbsp;';
      }
      display.onclick = event => {
        if (Date.now() < state.suppressClickUntil) return;
        const rule = event.target.closest('.note-rule');
        const caret = rule ? Number(rule.dataset.end) : (line.text || '').length;
        state.editingLineID = line.id;
        state.editingCell = null;
        renderAll();
        focusLine(line.id, caret);
      };
      body.appendChild(display);
    }

    row.appendChild(body);
    return row;
  }

  function buildTableRow(line, section) {
    const wrap = document.createElement('div');
    const done = isLineDone(line);
    wrap.className = 'table-row' + (done ? ' is-done' : (line.later ? ' is-later' : ''));
    wrap.dataset.lineId = line.id;
    wrap.dataset.section = section;
    attachLongPressDrag(wrap, line.id);

    const scroll = document.createElement('div');
    scroll.className = 'table-scroll';
    const tbl = document.createElement('table');
    tbl.className = 'note-table';
    const data = line.table;
    const rows = data.rowHeights.length;
    const cols = data.columnWidths.length;

    const colgroup = document.createElement('colgroup');
    for (let c = 0; c < cols; c++) {
      const col = document.createElement('col');
      col.style.width = `${Math.max(72, data.columnWidths[c] || 88)}px`;
      colgroup.appendChild(col);
    }
    tbl.appendChild(colgroup);

    const anchorMap = new Map();
    const covered = new Set();
    for (const cell of data.cells) {
      anchorMap.set(`${cell.row},${cell.column}`, cell);
      const rs = cell.rowSpan || 1, cs = cell.columnSpan || 1;
      for (let r = cell.row; r < cell.row + rs; r++) {
        for (let c = cell.column; c < cell.column + cs; c++) {
          if (r !== cell.row || c !== cell.column) covered.add(`${r},${c}`);
        }
      }
    }

    const tbody = document.createElement('tbody');
    for (let r = 0; r < rows; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < cols; c++) {
        const key = `${r},${c}`;
        if (covered.has(key)) continue;
        const cell = anchorMap.get(key) || { id: uuid(), row: r, column: c, rowSpan: 1, columnSpan: 1, text: '' };
        const td = document.createElement('td');
        if ((cell.rowSpan || 1) > 1) td.rowSpan = cell.rowSpan;
        if ((cell.columnSpan || 1) > 1) td.colSpan = cell.columnSpan;
        if (cell.alignment === 'center') td.classList.add('cell-center');
        if (cell.isBold) td.classList.add('cell-bold');
        if (cell.isStruck) td.classList.add('cell-strike');

        const isActive = state.editingCell && state.editingCell.lineID === line.id && state.editingCell.cellID === cell.id;
        if (isActive) {
          td.classList.add('cell-active');
          const ta = document.createElement('textarea');
          ta.className = 'cell-input';
          ta.rows = 1;
          ta.value = cell.text || '';
          let cellCk = false;
          ta.addEventListener('input', () => {
            if (!cellCk) { checkpointEditor(); cellCk = true; }
            cell.text = ta.value;
            delete cell.boldOffsets;
            delete cell.strikeOffsets;
            ta.style.height = 'auto';
            ta.style.height = Math.max(22, ta.scrollHeight) + 'px';
            commitEditor();
          });
          td.appendChild(ta);
          requestAnimationFrame(() => {
            ta.style.height = 'auto';
            ta.style.height = Math.max(22, ta.scrollHeight) + 'px';
            if (document.activeElement !== ta) ta.focus();
          });
        } else {
          td.textContent = cell.text || '';
          td.onclick = () => {
            if (Date.now() < state.suppressClickUntil) return;
            state.editingLineID = null;
            state.editingCell = { lineID: line.id, cellID: cell.id };
            renderAll();
          };
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    tbl.appendChild(tbody);
    scroll.appendChild(tbl);
    wrap.appendChild(scroll);
    return wrap;
  }

  /// Compact table-structure bar ONLY when actively editing a table cell (never shown for text/list rows).
  function renderTableBar() {
    const bar = document.getElementById('table-bar');
    bar.innerHTML = '';
    if (!state.editingCell) {
      bar.classList.add('hidden');
      return;
    }
    const page = editorPage();
    const line = page.lines.find((l) => l.id === state.editingCell.lineID);
    const cell = line && line.table && line.table.cells.find((c) => c.id === state.editingCell.cellID);
    if (!line || !cell) {
      bar.classList.add('hidden');
      return;
    }

    const chip = (label, onClick, cls = '') => {
      const b = document.createElement('button');
      b.className = 'ctx-chip' + (cls ? ' ' + cls : '');
      b.textContent = label;
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = onClick;
      bar.appendChild(b);
    };

    bar.classList.remove('hidden');
    chip(t('addRow'), () => tableAddRow(line.id));
    chip(t('addCol'), () => tableAddCol(line.id));
    if (line.table.rowHeights.length > 1) chip(t('delRow'), () => tableDeleteRow(line.id, cell.row));
    if (line.table.columnWidths.length > 1) chip(t('delCol'), () => tableDeleteCol(line.id, cell.column));
    chip(t('align'), () => {
      tableMutate(line.id, () => {
        cell.alignment = cell.alignment === 'center' ? 'left' : 'center';
      });
    }, cell.alignment === 'center' ? 'active' : '');
    chip(t('delTable'), () => deleteLine(line.id), 'danger');
  }

  function focusLine(lineID, selStart, selEnd) {
    const apply = () => {
      const ta = document.querySelector(`textarea.line-input[data-line-id="${lineID}"]`);
      if (!ta) return;
      ta.focus();
      const line = editorPage().lines.find(row => row.id === lineID);
      const view = noteProjection(line?.text || '', line?.style === 'plain');
      const s = Math.min(selStart == null ? ta.value.length : view.field(selStart), ta.value.length);
      const e = Math.min(selEnd == null ? s : view.field(selEnd), ta.value.length);
      try { ta.setSelectionRange(s, e); } catch {}
      state.lastSelection = { start: view.source(s), end: view.source(e) };
      autoSizeTextarea(ta);
    };
    apply();
    requestAnimationFrame(() => {
      const ta = document.querySelector(`textarea.line-input[data-line-id="${lineID}"]`);
      if (ta) autoSizeTextarea(ta);
    });
  }

  // --- Modals & Toast ---

  function openModal(html) {
    const backdrop = document.getElementById('modal-backdrop');
    const sheet = document.getElementById('modal-sheet');
    sheet.innerHTML = html;
    backdrop.classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2000);
  }

  function openPairingModal(closable = true) {
    openModal(`
      <h3 class="modal-title">${t('pairTitle')}</h3>
      <p class="modal-desc">${t('pairDesc')}</p>
      <input id="pair-input" class="field-input" type="text" autocomplete="off" autocapitalize="none" placeholder="${t('pairLinkPlaceholder')}" />
      <div class="btn-row">
        ${closable ? `<button class="btn" id="m-close">${t('close')}</button>` : ''}
        <button class="btn primary" id="m-connect">${t('connect')}</button>
      </div>
    `);
    if (closable) document.getElementById('m-close').onclick = closeModal;
    document.getElementById('m-connect').onclick = () => {
      const val = document.getElementById('pair-input').value.trim();
      const parsed = parsePairingLink(val);
      if (!parsed) {
        showToast(t('pairInvalid'));
        return;
      }
      saveConfig(parsed);
      state.lastETag = null;
      closeModal();
      showToast(t('pairedOK'));
      syncWithCloud(false);
    };
  }

  function openSettingsModal() {
    const statusText = !state.config
      ? t('unpaired')
      : state.syncStatus === 'syncing'
        ? t('syncing')
        : state.syncStatus === 'error'
          ? t('syncError')
          : state.lastSyncedAt
            ? `${t('synced')} ${state.lastSyncedAt.toTimeString().slice(0, 5)}`
            : t('synced');

    openModal(`
      <h3 class="modal-title">${t('settingsTitle')}</h3>
      <p class="modal-desc">${statusText}</p>
      <div class="sheet-list">
        ${state.config ? `<button class="sheet-item" id="s-sync"><span>${t('syncNow')}</span><span>↻</span></button>` : ''}
        ${['nowLater'].map(kind => `<button class="sheet-item" data-show-tab="${kind}" role="switch" aria-checked="${fixedTabVisible(kind)}"><span>${fixedTabTitle(kind)}</span><span aria-hidden="true">${fixedTabVisible(kind) ? '✓' : '○'}</span></button>`).join('')}
        <button class="sheet-item" id="s-lang"><span>${t('language')}</span><span>${lang === 'zh' ? '简体中文' : 'English'}</span></button>
        <button class="sheet-item" id="s-pair"><span>${t('rePair')}</span><span>›</span></button>
        ${state.config ? `<button class="sheet-item danger" id="s-disconnect"><span>${t('disconnect')}</span></button>` : ''}
      </div>
      <div class="btn-row">
        <button class="btn" id="s-close">${t('close')}</button>
      </div>
    `);
    document.querySelectorAll('[data-show-tab]').forEach(button => {
      button.onclick = () => {
        const kind = button.dataset.showTab;
        const hide = fixedTabVisible(kind);
        if (hide) localStorage.setItem(LS_HIDDEN_TABS + '.' + kind, 'hidden');
        else localStorage.removeItem(LS_HIDDEN_TABS + '.' + kind);
        ensureVisiblePage();
        renderAll();
        openSettingsModal();
      };
    });
    if (state.config) {
      document.getElementById('s-sync').onclick = () => { closeModal(); syncWithCloud(true); };
      document.getElementById('s-disconnect').onclick = () => {
        saveConfig(null);
        state.lastETag = null;
        state.syncStatus = 'unpaired';
        closeModal();
      };
    }
    document.getElementById('s-lang').onclick = () => {
      lang = lang === 'zh' ? 'en' : 'zh';
      localStorage.setItem(LS_LANG, lang);
      renderAll();
      openSettingsModal();
    };
    document.getElementById('s-pair').onclick = () => openPairingModal(true);
    document.getElementById('s-close').onclick = closeModal;
  }

  function openPageOptionsModal(page) {
    const scope = page.parentID ? childPages(page.parentID) : rootUnpinnedPages();
    const idx = scope.findIndex((p) => p.id === page.id);
    const folderRoots = rootUnpinnedPages().filter((p) => p.id !== page.id && p.id !== page.parentID);
    const folder = isFolderPage(page.id);
    openModal(`
      <h3 class="modal-title">${t('pageActions')}</h3>
      <label class="field-label">${t('rename')}</label>
      <input id="page-title-input" class="field-input" type="text" />
      <div class="sheet-list">
        ${folder ? `<button class="sheet-item" id="p-add-sub"><span>${t('newSubPage')}</span><span>+</span></button>` : ''}
        ${page.parentID ? `<button class="sheet-item" id="p-unnest"><span>${t('removeFromFolder')}</span><span>↗</span></button>` : ''}
        ${!page.parentID && folderRoots.length ? `<div id="p-nest-list" style="display:flex;gap:6px;flex-wrap:wrap;padding:4px 0;"></div>` : ''}
        ${page.showsLaterDivider ? `<button class="sheet-item" id="p-plain">${lang === 'zh' ? '取消页面类型' : 'Convert to plain note'}</button>` : ''}
        ${idx > 0 ? `<button class="sheet-item" id="p-left"><span>${t('moveLeft')}</span><span>←</span></button>` : ''}
        ${idx >= 0 && idx < scope.length - 1 ? `<button class="sheet-item" id="p-right"><span>${t('moveRight')}</span><span>→</span></button>` : ''}
        <button class="sheet-item danger" id="p-del"><span>${t('deletePage')}</span></button>
      </div>
      <div class="btn-row">
        <button class="btn" id="p-cancel">${t('cancel')}</button>
        <button class="btn primary" id="p-save">${t('save')}</button>
      </div>
    `);
    const title = document.getElementById('page-title-input');
    title.value = page.title || '';
    title.placeholder = pageDisplayTitle(page);
    const addSub = document.getElementById('p-add-sub');
    if (addSub) addSub.onclick = () => { closeModal(); addChildPage(page.id); };
    const unnest = document.getElementById('p-unnest');
    if (unnest) unnest.onclick = () => { closeModal(); unnestPage(page.id); };
    const nestList = document.getElementById('p-nest-list');
    if (nestList) {
      for (const r of folderRoots) {
        const b = document.createElement('button');
        b.className = 'sheet-item';
        b.style.cssText = 'flex:0 0 auto;width:auto;padding:6px 10px;font-size:13px;';
        b.textContent = `${t('moveToFolder')}: ${pageDisplayTitle(r)}`;
        b.onclick = () => { closeModal(); nestPage(page.id, r.id); };
        nestList.appendChild(b);
      }
    }
    const plain = document.getElementById('p-plain');
    if (plain) plain.onclick = () => {
      closeModal();
      const active = currentPage();
      if (active.id !== page.id) return;
      toggleGroupsAction();
    };
    if (idx > 0) document.getElementById('p-left').onclick = () => { movePageBy(page.id, -1); closeModal(); };
    if (idx >= 0 && idx < scope.length - 1) document.getElementById('p-right').onclick = () => { movePageBy(page.id, 1); closeModal(); };
    document.getElementById('p-del').onclick = () => { closeModal(); deletePage(page.id); };
    document.getElementById('p-cancel').onclick = closeModal;
    document.getElementById('p-save').onclick = () => {
      renamePage(page.id, document.getElementById('page-title-input').value);
      closeModal();
    };
  }

  // --- Wire Events & VisualViewport keyboard lock ---

  function wireUI() {
    // Reflow native textareas when the phone rotates while editing. Their
    // height also determines the hit area alongside a wrapped heading.
    let listWidth;
    new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === listWidth) return;
      listWidth = entry.contentRect.width;
      entry.target.querySelectorAll('textarea.line-input').forEach(autoSizeTextarea);
    }).observe(document.getElementById('note-surface'));
    document.getElementById('btn-add-page').onclick = () => addPage();
    document.getElementById('btn-new-now').onclick = () => openFixedPage('nowLater');
    document.getElementById('btn-settings').onclick = openSettingsModal;

    document.getElementById('modal-backdrop').onclick = (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    };

    // Tap empty draft area below the last line: enter editing directly in Done (if grouped) or bottom plain line
    document.getElementById('draft-area').onclick = () => {
      if (Date.now() < state.suppressClickUntil) return;
      const page = currentPage();
      const last = page.lines[page.lines.length - 1];
      if (page.showsLaterDivider) {
        if (last && isLineDone(last) && !last.table && last.style === 'plain') {
          state.editingLineID = last.id;
          state.editingCell = null;
          renderAll();
          focusLine(last.id, (last.text || '').length);
        } else {
          addLineInSection('done');
        }
      } else if (last && !last.table && last.style === 'plain') {
        state.editingLineID = last.id;
        state.editingCell = null;
        renderAll();
        focusLine(last.id, (last.text || '').length);
      } else {
        addLineInSection('now');
      }
    };

    const toolbar = document.getElementById('toolbar');
    toolbar.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) e.preventDefault();
    });
    toolbar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.action;
      switch (action) {
        case 'heading': toggleHeadingAction(); break;
        case 'bold': toggleFormatAction('bold'); break;
        case 'strike': toggleFormatAction('strike'); break;
        case 'numbered': toggleStyleAction('numbered'); break;
        case 'checklist': toggleStyleAction('checklist'); break;
        case 'table': insertTableAction(); break;
        case 'groups': toggleGroupsAction(); break;
        case 'undo': undo(); break;
        case 'redo': redo(); break;
      }
    });

    const appShell = document.getElementById('app');
    if (window.visualViewport) {
      const syncViewport = () => {
        const vv = window.visualViewport;
        appShell.style.height = `${vv.height}px`;
        appShell.style.transform = `translateY(${vv.offsetTop}px)`;
        appShell.classList.toggle('keyboard-open', vv.height < window.innerHeight - 100);
      };
      window.visualViewport.addEventListener('resize', syncViewport);
      window.visualViewport.addEventListener('scroll', syncViewport);
      syncViewport();
    }

    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    if (isIOS && !isStandalone && !localStorage.getItem(LS_TIP_DISMISSED)) {
      document.getElementById('install-tip').classList.remove('hidden');
      document.getElementById('btn-dismiss-tip').onclick = () => {
        localStorage.setItem(LS_TIP_DISMISSED, '1');
        document.getElementById('install-tip').classList.add('hidden');
      };
    }

    let midnightTimer;
    function refreshDay() {
      refreshTopBar();
      const now = new Date();
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      clearTimeout(midnightTimer);
      midnightTimer = setTimeout(refreshDay, Math.max(1, midnight - now));
    }
    refreshDay();
    window.addEventListener('pageshow', refreshDay);
    window.addEventListener('focus', refreshDay);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        refreshDay();
        syncWithCloud(false);
      }
      else if (state.dirty) syncWithCloud(true);
    });
    window.addEventListener('pagehide', () => {
      if (state.dirty) syncWithCloud(true);
    });
    window.addEventListener('online', () => syncWithCloud(state.dirty));
    setInterval(() => {
      if (document.visibilityState === 'visible' && !state.editingLineID && !state.editingCell && !drag.active) {
        syncWithCloud(false);
      }
    }, 10000);
  }

  // --- Boot ---

  if ('serviceWorker' in navigator) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
    }).catch(() => {});
  }

  consumeURLHashPairing();
  wireUI();
  renderAll();
  if (state.config) {
    syncWithCloud(false);
  } else {
    state.syncStatus = 'unpaired';
    openPairingModal(true);
  }
})();
