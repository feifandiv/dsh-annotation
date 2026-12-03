/**
 * Regression guard for the note editor's footer buttons.
 *
 * The dialog stops click propagation on its card, so the host's delegated React
 * handler never sees those clicks and the buttons are routed by a native
 * listener instead. That wiring is invisible to the bundle smoke test, and
 * dropping it breaks the buttons silently — hence these assertions.
 *
 * Run: node --test test/editor.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ANNO_EDITOR_ACTIONS, annoEditorActionOf } from '../src/core.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Minimal stand-in for the parts of an Element the dispatcher touches. */
const elementWith = (action) => ({
  closest: () => (action === null ? null : { getAttribute: () => action }),
});

test('the editor exposes exactly the two footer actions', () => {
  assert.deepEqual([...ANNO_EDITOR_ACTIONS], ['close', 'delete']);
});

test('a click inside a close button resolves to close', () => {
  assert.equal(annoEditorActionOf(elementWith('close')), 'close');
});

test('a click inside a delete button resolves to delete', () => {
  assert.equal(annoEditorActionOf(elementWith('delete')), 'delete');
});

test('an unknown action is ignored', () => {
  assert.equal(annoEditorActionOf(elementWith('archive')), null);
});

test('a click outside any action button is ignored', () => {
  assert.equal(annoEditorActionOf(elementWith(null)), null);
});

test('a non-element target is ignored', () => {
  assert.equal(annoEditorActionOf(null), null);
  assert.equal(annoEditorActionOf('text'), null);
  assert.equal(annoEditorActionOf({}), null);
});

test('the built bundle carries the native dispatch and both button markers', () => {
  const source = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  assert.match(source, /annoEditorActionOf/, 'the dispatcher must survive the build');
  assert.match(source, /data-anno-action/, 'the buttons must carry data-anno-action');
  assert.match(source, /'data-anno-action':\s*'close'|"data-anno-action":\s*"close"/, 'close button marker');
  assert.match(source, /'data-anno-action':\s*'delete'|"data-anno-action":\s*"delete"/, 'delete button marker');
});

test('the editor card still registers the native click listener', () => {
  const source = fs.readFileSync(path.join(root, 'src', 'ui.js'), 'utf8');
  assert.match(source, /card\.addEventListener\('click', act, false\)/, 'native click listener');
  assert.match(source, /card\.removeEventListener\('click', act, false\)/, 'listener cleanup');
});
