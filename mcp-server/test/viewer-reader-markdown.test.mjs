import test from 'node:test';
import assert from 'node:assert/strict';
import { readerInline, mountPassageTrace } from '../viewer/public/reader-markdown.js';

test('soft source wrapping reflows while explicitly lineated text retains its breaks', () => {
  assert.equal(readerInline('She opened the\nregister.'), 'She opened the register.');
  assert.equal(readerInline('water  \nstone\\\nlight'), 'water<br>stone<br>light');
  assert.equal(readerInline('First\r\nsecond'), 'First second');
  assert.equal(readerInline('**Wait**  \n<img src=x> & "listen"'), '<strong>Wait</strong><br>&lt;img src=x&gt; &amp; &quot;listen&quot;');
});

function traceFixture(openRecord) {
  function element() {
    return {
      classList: { add() {}, remove() {} },
      setAttribute(key, value) { this[key] = value; }, removeAttribute(key) { delete this[key]; },
      addEventListener(key, listener) { this[key] = listener; },
      focus() { this.focused = true; }, scrollIntoView() { this.scrolled = true; },
    };
  }
  const button = element(), reader = element(), close = element(), start = element(), message = {};
  const blocks = ['title', 'p1', 'p1', 'p2'].map((nodeId, i) => ({
    ...element(), dataset: { nodeId }, textContent: 'The same words.',
    getBoundingClientRect: () => ({ bottom: i * 40 }), closest(selector) { return selector === '[data-node-id]' ? this : null; },
  }));
  blocks.forEach((b, i) => { b.nextElementSibling = blocks[i + 1]; b.previousElementSibling = blocks[i - 1]; });
  const body = { ...element(), children: blocks, firstElementChild: blocks[0] };
  reader.querySelector = (query) => ({ '.reader-trace': button, '.trace-message': message,
    '.reader-head': { getBoundingClientRect: () => ({ bottom: 60 }) }, '[id$="reader-body"]': body,
    '[id$="reader-close"]': close, '[id$="reader-start"]': start })[query];
  const press = (key, target) => reader.keydown({ key, target, preventDefault() {}, stopPropagation() {} });
  mountPassageTrace(reader, openRecord);
  return { button, body, blocks, message, close, start, press };
}

test('passage tracing is opt-in and follows the exact stored id, independent of repeated text and nested emphasis', async () => {
  const links = [];
  const { button, body, blocks, message } = traceFixture((id) => { links.push(id); return true; });
  body.click({ target: blocks[1] }); assert.deepEqual(links, []);
  button.click(); assert.equal(blocks[2].tabIndex, 0, 'first paragraph below the pinned reader controls');
  body.click({ target: { closest: (selector) => selector === '[data-node-id]' ? blocks[2] : null } });
  await Promise.resolve();
  assert.deepEqual(links, ['p1']); assert.equal(message.hidden, true); assert.equal(button['aria-pressed'], 'false');
  assert.deepEqual(blocks.map((b) => b.textContent), Array(4).fill('The same words.'));
});

test('keyboard tracing follows the chosen paragraph, Escape cancels, and a missing record keeps reading available', async () => {
  const links = [];
  const { blocks, button, press, message, close } = traceFixture((id) => { links.push(id); return false; });
  button.click(); press('ArrowDown', blocks[2]);
  assert.ok(blocks[3].focused && blocks[3].scrolled);
  press('Enter', blocks[3]); press('Enter', blocks[3]);
  await Promise.resolve();
  assert.deepEqual(links, ['p2'], 'duplicate activation while opening is ignored');
  assert.match(message.textContent, /no matching record/u);
  assert.equal(button.disabled, false);
  press('Escape', blocks[3]); assert.ok(button.focused); assert.equal(message.hidden, true);
  button.click(); close.click(); assert.equal(button['aria-pressed'], 'false');
});

test('cancel and close prevent a delayed record from taking over the reader or a newer selection', async () => {
  const calls = [];
  const { button, body, blocks, message, close } = traceFixture((id, signal) => new Promise(resolve => calls.push({ id, signal, resolve })));
  const pick = (index) => { button.click(); body.click({ target: blocks[index] }); };
  pick(1);
  assert.equal(button.disabled, false);
  button.click();
  assert.ok(calls[0].signal.aborted);
  pick(3);
  calls[0].resolve(true);
  await Promise.resolve();
  assert.equal(button['aria-pressed'], 'true');
  assert.match(message.textContent, /Opening connections/);
  close.click();
  assert.ok(calls[1].signal.aborted);
  calls[1].resolve(false);
  await Promise.resolve();
  assert.ok(message.hidden);
});
