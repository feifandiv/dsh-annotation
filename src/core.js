/**
 * Pure annotation model shared by the browser half and the offline tests.
 *
 * Nothing here touches the DOM, React or localStorage directly: extraction
 * (DOM) lives in `engine.js`, persistence passes a storage-like object in.
 * The core owns the persisted shape and the quote-anchoring algorithm, which
 * is the part most worth testing without a browser.
 */

import { ANNO_EN, ANNO_ZH } from './strings.js';

/** Highlight colors, in toolbar order. Each maps to a theme token in CSS. */
export const ANNO_COLORS = ['yellow', 'green', 'blue', 'pink'];

/** localStorage key holding every annotation of this profile. */
export const ANNO_STORAGE_KEY = 'dsh.annotation.v1';

/** Persisted-envelope version; bump only when the stored shape changes. */
export const ANNO_STORE_VERSION = 1;

/** Characters of surrounding context stored per segment for re-anchoring. */
export const ANNO_QUOTE_CONTEXT = 42;

/** Caps keep a hostile or accidental page from growing storage without bound. */
export const ANNO_MAX_QUOTE = 4000;
export const ANNO_MAX_NOTE = 4000;
export const ANNO_MAX_SEGMENTS = 40;
export const ANNO_MAX_ANNOTATIONS = 5000;

/** Monotonic-enough local time for sorting; tests may pass an explicit value. */
export function annoNow() {
  return Date.now();
}

/** Identifier for a new annotation. */
export function annoMakeId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return 'a-' + globalThis.crypto.randomUUID();
    }
  } catch {
    /* fall through to the Math.random form */
  }
  return 'a-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/** Coerce any value to a bounded string. */
export function annoClampText(value, max) {
  if (typeof value !== 'string' || value === '') return '';
  const clean = value.replace(/\u0000/g, '');
  return clean.length > max ? clean.slice(0, max) : clean;
}

/** Length of the common prefix of two strings. */
export function annoCommonPrefixLen(a, b) {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a.charCodeAt(i) === b.charCodeAt(i)) i += 1;
  return i;
}

/** Length of the common suffix of two strings. */
export function annoCommonSuffixLen(a, b) {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a.charCodeAt(a.length - 1 - i) === b.charCodeAt(b.length - 1 - i)) i += 1;
  return i;
}

/**
 * Build the stored quote selector for one selected range.
 *
 * @param {string} text canonical root text (same extraction is reused on read)
 * @param {number} start start offset in that text
 * @param {number} end end offset (exclusive)
 * @param {{anchorKey?: string, nodeKind?: string}} [extra] root identity hints
 * @returns {{exact: string, prefix: string, suffix: string, start: number, anchorKey?: string, nodeKind?: string} | null}
 */
export function annoBuildSegment(text, start, end, extra) {
  if (typeof text !== 'string') return null;
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
  if (start < 0 || end <= start || end > text.length) return null;
  const raw = text.slice(start, end);
  if (raw.trim() === '') return null;
  const exact = annoClampText(raw, ANNO_MAX_QUOTE);
  const seg = {
    exact,
    prefix: text.slice(Math.max(0, start - ANNO_QUOTE_CONTEXT), start),
    suffix: text.slice(end, end + ANNO_QUOTE_CONTEXT),
    start,
  };
  if (extra && typeof extra.anchorKey === 'string' && extra.anchorKey) seg.anchorKey = extra.anchorKey;
  if (extra && typeof extra.nodeKind === 'string' && extra.nodeKind) seg.nodeKind = extra.nodeKind;
  return seg;
}

/**
 * Find one stored quote in the current root text.
 *
 * Every occurrence of `exact` is scored by how much of the stored prefix and
 * suffix still surrounds it; the stored offset breaks ties. This tolerates
 * content inserted before or after the annotation (streaming, pagination,
 * folded rows) as long as the annotated text itself is unchanged.
 *
 * @param {string} text current root text
 * @param {{exact: string, prefix?: string, suffix?: string, start?: number}} segment
 * @returns {{start: number, end: number} | null}
 */
export function annoResolveSegment(text, segment) {
  if (typeof text !== 'string' || !segment || typeof segment.exact !== 'string') return null;
  const exact = segment.exact;
  if (exact === '') return null;
  const prefix = typeof segment.prefix === 'string' ? segment.prefix : '';
  const suffix = typeof segment.suffix === 'string' ? segment.suffix : '';
  const hint = Number.isInteger(segment.start) && segment.start >= 0 ? segment.start : -1;
  let best = null;
  let from = 0;
  let seen = 0;
  while (seen < 200) {
    const index = text.indexOf(exact, from);
    if (index < 0) break;
    seen += 1;
    const before = text.slice(Math.max(0, index - prefix.length), index);
    const after = text.slice(index + exact.length, index + exact.length + suffix.length);
    let score = annoCommonSuffixLen(prefix, before) + annoCommonPrefixLen(suffix, after);
    if (index === hint) score += 0.5;
    if (best === null || score > best.score) {
      best = { start: index, end: index + exact.length, score };
    }
    from = index + Math.max(1, exact.length);
  }
  return best === null ? null : { start: best.start, end: best.end };
}

function annoFinite(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Normalize a persisted segment, dropping anything unusable. */
export function annoNormalizeSegment(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const exact = annoClampText(raw.exact, ANNO_MAX_QUOTE);
  if (exact === '' || exact.trim() === '') return null;
  const segment = {
    exact,
    prefix: annoClampText(raw.prefix, ANNO_QUOTE_CONTEXT),
    suffix: annoClampText(raw.suffix, ANNO_QUOTE_CONTEXT),
    start: Number.isInteger(raw.start) && raw.start >= 0 ? raw.start : 0,
  };
  if (typeof raw.anchorKey === 'string' && raw.anchorKey !== '') segment.anchorKey = raw.anchorKey;
  if (typeof raw.nodeKind === 'string' && raw.nodeKind !== '') segment.nodeKind = raw.nodeKind;
  return segment;
}

/**
 * Normalize one persisted annotation.
 *
 * @param {unknown} raw candidate loaded from storage or a window message
 * @param {number} [now] timestamp used when the record has none
 * @returns {object | null} a valid annotation, or null when it cannot be used
 */
export function annoNormalizeAnnotation(raw, now) {
  if (!raw || typeof raw !== 'object') return null;
  const stamp = annoFinite(now, annoNow());
  const source = raw.source === 'document' ? 'document' : raw.source === 'chat' ? 'chat' : null;
  if (source === null) return null;
  const segments = Array.isArray(raw.segments)
    ? raw.segments.slice(0, ANNO_MAX_SEGMENTS).map(annoNormalizeSegment).filter(Boolean)
    : [];
  if (segments.length === 0) return null;
  if (source === 'chat') {
    if (typeof raw.sessionId !== 'string' || raw.sessionId === '') return null;
    if (segments.some((segment) => !segment.anchorKey)) return null;
  } else if (typeof raw.docKey !== 'string' || raw.docKey === '') {
    return null;
  }
  const annotation = {
    id: typeof raw.id === 'string' && raw.id !== '' ? raw.id : annoMakeId(),
    color: ANNO_COLORS.includes(raw.color) ? raw.color : 'yellow',
    note: annoClampText(raw.note, ANNO_MAX_NOTE),
    createdAt: annoFinite(raw.createdAt, stamp),
    updatedAt: annoFinite(raw.updatedAt, stamp),
    source,
    segments,
  };
  if (typeof raw.sentAt === 'number' && Number.isFinite(raw.sentAt) && raw.sentAt > 0) {
    annotation.sentAt = raw.sentAt;
  }
  if (source === 'chat') {
    annotation.sessionId = raw.sessionId;
  } else {
    annotation.docKey = raw.docKey;
    const path = annoClampText(raw.path, 2000);
    if (path !== '') annotation.path = path;
    // The conversation a document annotation was made in. Records written
    // before this field existed have no session and keep the older
    // open-document fallback, so they still reach the right conversation.
    if (typeof raw.sessionId === 'string' && raw.sessionId !== '') {
      annotation.sessionId = raw.sessionId;
    }
  }
  return annotation;
}

/** Creation order used for numbering and list ordering. */
function annoCreatedOrder(a, b) {
  const left = typeof a.createdAt === 'number' ? a.createdAt : 0;
  const right = typeof b.createdAt === 'number' ? b.createdAt : 0;
  if (left !== right) return left - right;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

/**
 * Annotations a reader can currently reach: chat rows of the active session
 * plus the documents annotated in it. Storage may hold unsent annotations of
 * other sessions, or of documents this conversation never touched; they are
 * not numbered, so the visible set starts at 1 and does not shift between
 * sessions. Numbers are assigned in creation order so pins and the composer
 * card always agree.
 */
export function annoVisibleAnnotations(list, options) {
  const opts = options || {};
  const sessionId = typeof opts.sessionId === 'string' ? opts.sessionId : null;
  // With `openDocs`, a document annotation is visible when it was made in this
  // conversation or when its document is open here (the older records); without
  // it every document annotation is considered, which is the offline/test
  // default. Sent annotations never take a number.
  const scoped = Array.isArray(opts.openDocs);
  const openKeys = new Set();
  const openPaths = new Set();
  if (scoped) {
    for (const entry of opts.openDocs) {
      if (!entry) continue;
      if (typeof entry.docKey === 'string' && entry.docKey !== '') openKeys.add(entry.docKey);
      if (typeof entry.path === 'string' && entry.path !== '') openPaths.add(entry.path);
    }
  }
  const chat = [];
  const documents = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || annoIsSent(item)) continue;
    if (item.source === 'chat') {
      if (sessionId !== null && item.sessionId === sessionId) chat.push(item);
      continue;
    }
    if (item.source !== 'document') continue;
    if (scoped && !annoDocumentInSession(item, sessionId, openKeys, openPaths)) continue;
    documents.push(item);
  }
  chat.sort(annoCreatedOrder);
  documents.sort(annoCreatedOrder);
  const ordered = [...chat, ...documents].sort(annoCreatedOrder);
  const numbers = new Map();
  let next = 0;
  for (const item of ordered) {
    next += 1;
    numbers.set(item.id, next);
  }
  return { chat: chat, documents: documents, numbers: numbers, count: next };
}

/** Whether an annotation already travelled to the agent and was not edited since. */
export function annoIsSent(annotation) {
  return (
    !!annotation &&
    typeof annotation.sentAt === 'number' &&
    (annotation.updatedAt || 0) <= annotation.sentAt
  );
}

/** Normalize a whole stored list, keeping order and dropping invalid rows. */
export function annoNormalizeList(rawList, now) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const raw of rawList) {
    if (out.length >= ANNO_MAX_ANNOTATIONS) break;
    const annotation = annoNormalizeAnnotation(raw, now);
    if (annotation !== null) out.push(annotation);
  }
  return out;
}

/** Read annotations from a Storage-like object. Never throws. */
export function annoReadStore(storage) {
  if (!storage || typeof storage.getItem !== 'function') return [];
  try {
    const raw = storage.getItem(ANNO_STORAGE_KEY);
    if (typeof raw !== 'string' || raw === '') return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.annotations) ? parsed.annotations : null;
    return annoNormalizeList(list);
  } catch {
    return [];
  }
}

/** Write annotations through a Storage-like object. Returns false on failure. */
export function annoWriteStore(storage, list) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    const annotations = annoNormalizeList(list);
    storage.setItem(
      ANNO_STORAGE_KEY,
      JSON.stringify({ version: ANNO_STORE_VERSION, annotations }),
    );
    return true;
  } catch {
    return false;
  }
}

/** Insert or replace one annotation, newest first. Returns a new array. */
export function annoUpsert(list, annotation, now) {
  const normalized = annoNormalizeAnnotation(annotation, now);
  if (normalized === null) return Array.isArray(list) ? list.slice() : [];
  const base = Array.isArray(list) ? list.filter((item) => item && item.id !== normalized.id) : [];
  return [normalized, ...base].slice(0, ANNO_MAX_ANNOTATIONS);
}

/** Patch note/color/updatedAt of one annotation. Returns a new array. */
export function annoPatch(list, id, patch, now) {
  if (!Array.isArray(list)) return [];
  const stamp = annoFinite(now, annoNow());
  return list.map((item) => {
    if (!item || item.id !== id) return item;
    const next = { ...item, updatedAt: stamp };
    if (patch && ANNO_COLORS.includes(patch.color)) next.color = patch.color;
    if (patch && typeof patch.note === 'string') next.note = annoClampText(patch.note, ANNO_MAX_NOTE);
    return next;
  });
}

/** Remove one annotation. Returns a new array. */
export function annoRemove(list, id) {
  return Array.isArray(list) ? list.filter((item) => item && item.id !== id) : [];
}

/** Whether a path is absolute in a spelling the Host accepts. */
export function annoPathIsAbsolute(path) {
  return (
    typeof path === 'string' &&
    path !== '' &&
    (path.startsWith('/') || path.startsWith('\\\\') || /^[A-Za-z]:[\\/]/.test(path))
  );
}

/** Annotations anchored in one conversation. */
export function annoForSession(list, sessionId) {
  if (!Array.isArray(list) || typeof sessionId !== 'string') return [];
  return list.filter((item) => item && item.source === 'chat' && item.sessionId === sessionId);
}

/** Annotations of one document, matched by resource address or absolute path. */
export function annoForDocument(list, docKey, path) {
  if (!Array.isArray(list)) return [];
  return list.filter((item) => {
    if (!item || item.source !== 'document') return false;
    if (docKey && item.docKey === docKey) return true;
    return Boolean(path) && item.path === path;
  });
}

/**
 * Short label for one document annotation: the file it was made in.
 *
 * A batch may now hold annotations from several documents, so the composer
 * card names the file whenever the list spans more than one. Paths win over
 * resource addresses because they read better; both are reduced to the file
 * name.
 *
 * @param annotation - stored annotation of either source.
 * @returns the last path segment, or '' when the record names no document.
 */
export function annoDocumentLabel(annotation) {
  if (!annotation || typeof annotation !== 'object') return '';
  const raw =
    typeof annotation.path === 'string' && annotation.path !== ''
      ? annotation.path
      : typeof annotation.docKey === 'string'
        ? annotation.docKey
        : '';
  const parts = raw.split(/[?#]/)[0].split(/[\\/]/).filter(Boolean);
  if (parts.length === 0) return '';
  let last = parts[parts.length - 1];
  try {
    last = decodeURIComponent(last);
  } catch {
    /* keep the literal spelling */
  }
  return annoClampText(last, 60);
}

/**
 * Annotations waiting to be sent to the agent.
 *
 * A record is pending when it was never sent, or changed after the last send.
 * Chat records belong to the given conversation, and so do document records:
 * switching to another document must not hide what is still waiting, because
 * the batch is sent to the conversation, not to one preview tab. Records from
 * before document records carried a session fall back to the open documents.
 */
export function annoPendingAnnotations(list, options) {
  const opts = options || {};
  const sessionId = typeof opts.sessionId === 'string' ? opts.sessionId : null;
  const docKeys = new Set(Array.isArray(opts.docKeys) ? opts.docKeys : []);
  const docPaths = new Set(Array.isArray(opts.docPaths) ? opts.docPaths : []);
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item) continue;
    if (annoIsSent(item)) continue;
    if (item.source === 'chat') {
      if (sessionId !== null && item.sessionId === sessionId) out.push(item);
      continue;
    }
    if (annoDocumentInSession(item, sessionId, docKeys, docPaths)) out.push(item);
  }
  // The store prepends new records, so `list` arrives newest first. Numbering,
  // the pending card and the agent message all follow selection order instead.
  return out.sort(annoCreatedOrder);
}

/**
 * Whether one document annotation belongs to the conversation being read.
 *
 * A record carries the session it was made in, so it stays reachable after
 * another document replaces the preview. Records written before that field
 * existed only know their document, so they count when that document is one of
 * the open ones.
 *
 * @param item - stored document annotation.
 * @param sessionId - conversation being read, or null for any conversation.
 * @param openKeys - resource addresses open in the sidebar.
 * @param openPaths - absolute paths open in the sidebar.
 * @returns whether the annotation belongs to this conversation's batch.
 */
function annoDocumentInSession(item, sessionId, openKeys, openPaths) {
  if (!item) return false;
  const owner = typeof item.sessionId === 'string' ? item.sessionId : '';
  if (owner !== '') return sessionId === null || owner === sessionId;
  const byKey = typeof item.docKey === 'string' && openKeys.has(item.docKey);
  const byPath = annoPathIsAbsolute(item.path) && openPaths.has(item.path);
  return byKey || byPath;
}

/** Stamp annotations as sent at the given time. Returns a new list. */
export function annoMarkSent(list, ids, now) {
  const stamp = annoFinite(now, annoNow());
  const wanted = new Set(Array.isArray(ids) ? ids : []);
  if (!Array.isArray(list) || wanted.size === 0) return Array.isArray(list) ? list : [];
  return list.map((item) => {
    if (!item || !wanted.has(item.id)) return item;
    return { ...item, sentAt: stamp, updatedAt: Math.max(item.updatedAt || 0, stamp) };
  });
}

/**
 * Compose the message the agent receives for a batch of annotations.
 * Quotes carry the exact selected text; document records also carry the path
 * the agent can open, so it can act on the right file.
 *
 * Each note carries its own intent — a question is answered, a problem or a
 * requested change is edited — so a batch may mix both without a mode switch.
 */
export function annoBuildAgentPrompt(list, options) {
  const opts = options || {};
  const zh = opts.zh !== false;
  const copy = zh ? ANNO_ZH : ANNO_EN;
  const items = Array.isArray(list) ? list : [];
  const lines = [];
  lines.push(copy['prompt.open'].replace('{n}', String(items.length)));
  lines.push('');
  let index = 0;
  for (const item of items) {
    index += 1;
    const quote = annoAnnotationText(item).replace(/\s+/g, ' ').trim();
    const note = typeof item.note === 'string' ? item.note.trim() : '';
    const where =
      item.source === 'chat'
        ? zh ? '对话回复正文' : 'conversation reply'
        : '`' + (item.path || item.docKey || '?') + '`';
    if (zh) {
      lines.push(`${index}. 原文：「${quote}」`);
      lines.push(`   位置：${where}`);
      lines.push(`   批注：${note === '' ? copy['prompt.noteEmpty'] : note}`);
    } else {
      lines.push(`${index}. Quote: "${quote}"`);
      lines.push(`   Location: ${where}`);
      lines.push(`   Note: ${note === '' ? copy['prompt.noteEmpty'] : note}`);
    }
  }
  lines.push('');
  lines.push(copy['prompt.closing']);
  return lines.join('\n');
}

/** All document annotations grouped by their display path. */
export function annoGroupDocuments(list) {
  const groups = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || item.source !== 'document') continue;
    const key = item.path || item.docKey || '';
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { path: item.path, docKey: item.docKey, annotations: [item] });
    else group.annotations.push(item);
  }
  return [...groups.values()];
}

/** First-line, length-bounded quote used by list rows. */
export function annoQuotePreview(annotation, max) {
  const limit = Number.isInteger(max) && max > 0 ? max : 120;
  const first = annotation && Array.isArray(annotation.segments) && annotation.segments[0];
  const text = first && typeof first.exact === 'string' ? first.exact : '';
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > limit ? flat.slice(0, limit - 1) + '\u2026' : flat;
}

/** Join every segment's exact text — the annotation's full quoted content. */
export function annoAnnotationText(annotation) {
  if (!annotation || !Array.isArray(annotation.segments)) return '';
  return annotation.segments.map((segment) => segment.exact).join('');
}

/**
 * Render annotations as Markdown for the clipboard.
 *
 * @param {object[]} list annotations, already filtered by the caller
 * @param {{title?: string, group?: (annotation: object) => string, noNote?: string, locale?: string}} [options]
 */
export function annoFormatMarkdown(list, options) {
  const opts = options || {};
  const lines = [];
  if (opts.title) {
    lines.push('# ' + opts.title, '');
  }
  let lastGroup = null;
  for (const annotation of Array.isArray(list) ? list : []) {
    if (!annotation) continue;
    const group = typeof opts.group === 'function' ? opts.group(annotation) : null;
    if (group && group !== lastGroup) {
      lines.push('## ' + group, '');
      lastGroup = group;
    }
    const quote = annoAnnotationText(annotation).replace(/\s+/g, ' ').trim();
    lines.push('> ' + quote);
    if (typeof annotation.note === 'string' && annotation.note.trim() !== '') {
      lines.push('', annotation.note.trim());
    } else if (opts.noNote) {
      lines.push('', '_' + opts.noNote + '_');
    }
    const when = new Date(annotation.createdAt || Date.now());
    const stamp = Number.isNaN(when.getTime()) ? '' : when.toLocaleString(opts.locale);
    if (stamp !== '') lines.push('', '<sub>' + stamp + '</sub>');
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}

/** Serializable export payload for the JSON download. */
export function annoExportPayload(list, meta) {
  return {
    version: ANNO_STORE_VERSION,
    exportedAt: new Date().toISOString(),
    ...(meta && typeof meta === 'object' ? meta : {}),
    annotations: annoNormalizeList(list),
  };
}

/** The two actions the note editor's footer carries, as `data-anno-action` values. */
export const ANNO_EDITOR_ACTIONS = Object.freeze(['close', 'delete']);

/**
 * Which editor action a click carries, or null.
 *
 * Pure so it can be tested without a DOM: the caller passes whatever
 * `event.target` was, and a non-Element (or an element outside a button with a
 * known action) yields null. The card's own click shield keeps the host's
 * delegated React handler from ever seeing these clicks, so this dispatch is
 * the only path the footer buttons have.
 */
export function annoEditorActionOf(target) {
  if (target === null || typeof target !== 'object') return null;
  const closest = typeof target.closest === 'function' ? target.closest : null;
  if (closest === null) return null;
  const button = closest.call(target, 'button[data-anno-action]');
  if (button === null || button === undefined || typeof button.getAttribute !== 'function') return null;
  const action = button.getAttribute('data-anno-action');
  return ANNO_EDITOR_ACTIONS.includes(action) ? action : null;
}

/**
 * Merge the annotation prompt into a composer draft exactly once.
 *
 * A retry must not stack the prompt: if the draft already ends with it, the
 * draft is returned unchanged. Trailing whitespace on the user's draft is
 * dropped before the blank-line separator.
 */
export function annoMergeDraft(current, prompt) {
  const base = typeof current === 'string' ? current : '';
  const add = typeof prompt === 'string' ? prompt : '';
  if (add === '') return base;
  const trimmed = base.trim() === '' ? '' : base.replace(/\s+$/, '');
  if (trimmed === '') return add;
  if (trimmed === add || trimmed.endsWith('\n\n' + add)) return trimmed;
  return trimmed + '\n\n' + add;
}

/**
 * Whether the host took a merged submission.
 *
 * Success is a transition, not an absolute state: a composer that was already
 * sending before we clicked must not be mistaken for ours. `before` and
 * `after` are the composer's `{ draft, phase }` snapshots.
 */
export function annoComposerTookSubmission(before, after) {
  if (after === null || after === undefined) return false;
  const draft = typeof after.draft === 'string' ? after.draft : '';
  if (draft.trim() === '') return true;
  const beforePhase = before && typeof before.phase === 'string' ? before.phase : 'plain';
  if (beforePhase === 'sending' || beforePhase === 'submitting') return false;
  const afterPhase = typeof after.phase === 'string' ? after.phase : '';
  return afterPhase === 'sending' || afterPhase === 'submitting';
}

/**
 * What a Cmd/Ctrl+Enter keydown should do for annotation sending.
 *
 * The plugin owns the gesture whenever annotations are pending and the key is
 * not aimed at its own UI (the note editor or the comment box handle their own
 * keys). Otherwise the host keeps its native steer.
 */
export function annoSendAllKeyAction(input) {
  const ev = input || {};
  if (ev.isComposing || ev.keyCode === 229) return 'pass';
  if (ev.key !== 'Enter' || (!ev.metaKey && !ev.ctrlKey) || ev.shiftKey || ev.altKey) return 'pass';
  if (ev.inAnnotationUi || ev.editorOpen) return 'pass';
  if (!(typeof ev.pendingCount === 'number' && ev.pendingCount > 0)) return 'pass';
  return 'send-all';
}

/**
 * Whether the composer can accept a send-all merge right now.
 *
 * A slash command, an open command menu or a pending approval belongs to the
 * host; merging the annotation prompt into it would corrupt the command.
 */
export function annoComposerAcceptsSendAll(input) {
  const ev = input || {};
  if (ev.pendingInteraction) return false;
  if (ev.commandOpen) return false;
  return !(typeof ev.draft === 'string' && ev.draft.trimStart().startsWith('/'));
}

/**
 * The host's primary SEND button among `buttons`, or null.
 *
 * The host renders Stop either as an independent `_primary` button or as the
 * single primary action while the composer is empty. Stop draws a square
 * (`<rect>`); Send, Retry and the sending spinner draw paths. Excluding the
 * square keeps a click from aborting the run, and requiring `aria-busy`
 * (present on the send action, with "false" when idle) avoids guessing.
 */
export function annoPickSendButton(buttons) {
  for (const candidate of buttons || []) {
    if (!candidate) continue;
    const className = typeof candidate.className === 'string' ? candidate.className : '';
    if (!/(?:^|\s)\S*_primary(?:\s|$)/.test(className)) continue;
    if (typeof candidate.querySelector === 'function' && candidate.querySelector('svg rect') !== null) continue;
    if (typeof candidate.hasAttribute === 'function' && candidate.hasAttribute('aria-busy')) return candidate;
  }
  return null;
}
