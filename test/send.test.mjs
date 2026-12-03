/**
 * Regression guard for the composer merge route.
 *
 * The send bridge is the only place that can keep composer attachments and the
 * host's queue/steer decision, and its effect body is too DOM-heavy for the
 * pure core tests. These assertions keep the route and the key decision in the
 * generated bundle; the merge/idempotency logic itself is covered in
 * `test/core.test.mjs`.
 *
 * Run: node --test test/send.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('the bundle keeps the composer merge route', () => {
  const source = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  assert.match(source, /runtime\.composerSubmit = submitMerged/, 'the bridge must expose the composer route');
  assert.match(source, /annoMergeDraft\(current, prompt\)/, 'the prompt must merge through the helper');
  assert.match(source, /button\.click\(\)/, 'the host send button must be clicked');
  assert.match(source, /querySelector\('svg rect'\)/, 'the stop square must be excluded');
  assert.doesNotMatch(source, /inputActions\.submit\(\s*\)\s*;/, 'submit() always queues; it must not be the send route');
});

test('the bundle keeps the Cmd/Ctrl+Enter send-all decision', () => {
  const source = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  assert.match(source, /annoSendAllKeyAction\(/, 'the key decision must survive the build');
  assert.match(source, /pendingCount: pendingCount/, 'pending annotations must be counted');
});

test('the engine no longer excludes composer inputs from send-all', () => {
  const source = fs.readFileSync(path.join(root, 'src', 'engine.js'), 'utf8');
  assert.doesNotMatch(
    source,
    /closest\('\[data-dsh-anno-ui\], input, textarea/,
    'focus in an input must not block the gesture',
  );
  assert.match(source, /inAnnotationUi: target instanceof Element/, 'the plugin UI still owns its keys');
});
