import test from 'node:test';
import assert from 'node:assert/strict';
import { readerInline, renderReaderBlocks, mountPassageTrace } from '../viewer/public/reader-markdown.js';

test('soft source wrapping reflows while explicitly lineated text retains its breaks', () => {
  assert.equal(readerInline('She opened the\nregister.'), 'She opened the register.');
  assert.equal(readerInline('water  \nstone\\\nlight'), 'water<br>stone<br>light');
  assert.equal(readerInline('First\r\nsecond'), 'First second');
  assert.equal(readerInline('**Wait**  \n<img src=x> & "listen"'), '<strong>Wait</strong><br>&lt;img src=x&gt; &amp; &quot;listen&quot;');
});

test('emphasis runs over a wrapped line, and a star with spaces beside it is a star', () => {
  assert.equal(readerInline('She read _The Times\nof London_ at noon.'), 'She read <em>The Times of London</em> at noon.');
  assert.equal(readerInline('one *two\nthree* four *five* six, **seven\neight**'), 'one <em>two three</em> four <em>five</em> six, <strong>seven eight</strong>');
  assert.equal(readerInline('2 * 3 * 4 = 24'), '2 * 3 * 4 = 24'); assert.equal(readerInline('* * *'), '* * *', 'a scene break');
  assert.equal(readerInline('the mill* was\nsold.* He left'), 'the mill* was sold.* He left', 'marks of footnotes');
  assert.equal(readerInline('the Duke*, who came\nlater with the Earl*, left'), 'the Duke*, who came later with the Earl*, left'); assert.deepEqual(['5*3 and\n4*2', '2**3 and\n4**5'].map(readerInline), ['5*3 and 4*2', '2**3 and 4**5'], 'nor do signs on two lines');
  assert.equal(readerInline('the Duke*, who\ncame with “*Anna\nand Ben*”, (**two\nmore**)'), 'the Duke*, who came with “<em>Anna and Ben</em>”, (<strong>two more</strong>)');
  assert.equal(readerInline('***bold and italic\nover the line***'), '<strong><em>bold and italic over the line</em></strong>');
  for (const [open, close] of [['«', '»'], ['„', '“'], ['”', '”'], ['He read ', '…'], ['»', '«']]) assert.equal(readerInline(`${open}*The\nTimes*${close}`), `${open}<em>The Times</em>${close}`);
  assert.equal(readerInline('(*) means this\nand (*) that'), '(*) means this and (*) that', 'a star in brackets is a sign'); assert.equal(readerInline('sold.* He\nleft.* She'), 'sold.* He left.* She');
  assert.equal(readerInline('*a* and ***b***, 5*3*2'), '<em>a</em> and <strong><em>b</strong></em>, 5<em>3</em>2', 'the rest as before');
  assert.equal(readerInline('*one*  \n_two_\\\n*three*'), '<em>one</em><br><em>two</em><br><em>three</em>');
});

function page(units, options) {
  const body = { children: [], replaceChildren() { this.children = []; }, append(element) { this.children.push(element); }, ownerDocument: { createElement: (tag) => ({ tag, dataset: {} }) } };
  const target = renderReaderBlocks(body, units, options);
  return { target, blocks: body.children, shown: body.children.map((element) => `${element.tag} ${element.innerHTML}`) };
}

test('a document kept whole in its root shows all its text, with the title only in place of its first heading', () => {
  const report = { id: 'report', role: 'document_root', text: '# Harbour report\nPrepared for the council, 1850\n\n# What happened\n\nThe nets burned.\n\n# What to do\n\nBuild in stone.' };
  assert.deepEqual(page([report], { title: 'The harbour report' }).shown,
    ['h1 The harbour report', 'p Prepared for the council, 1850', 'h1 What happened', 'p The nets burned.', 'h1 What to do', 'p Build in stone.']);
  assert.deepEqual(page([{ ...report, text: 'For the council\n\n# What happened' }], { title: 'The harbour report' }).shown, ['p For the council', 'h1 What happened']);
  assert.deepEqual(page([{ ...report, text: '# Harbour report' }, { id: 'fire', role: 'story_passage', text: '# The fire' }], { title: 'The harbour report' }).shown, ['h1 The harbour report', 'h1 The fire']);
});

test('a heading ends at its line, and the text directly under it is a paragraph of the same passage', () => {
  const { target, blocks, shown } = page([{ id: 'one', role: 'story_passage', text: 'Before.' }, { id: 'fire', role: 'story_passage', text: '# Part two\n## The fire\nIt began\nat dusk.' }], { targetId: 'fire' });
  assert.deepEqual(shown, ['p Before.', 'h1 Part two', 'h2 The fire', 'p It began at dusk.']);
  assert.deepEqual(blocks.map((element) => element.dataset.nodeId), ['one', 'fire', 'fire', 'fire']);
  assert.equal(target, blocks[1], 'a passage still opens at its first line');
  assert.deepEqual(page([{ id: 'title', text: '# The Lamp  \nand the Harbour' }]).shown, ['h1 The Lamp<br>and the Harbour'], 'a break the author wrote into a heading stays in it');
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
