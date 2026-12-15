import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { appendDocumentSpans } from '../viewer/public/document-spans.js';
import { renderReaderBlocks } from '../viewer/public/reader-markdown.js';

function fixture() {
  const document = { createElement(tag) {
    return { tag, ownerDocument: document, children: [], className: '', textContent: '', style: {}, open: false,
      append(...children) { this.children.push(...children); },
      set innerHTML(value) { assert.fail(`Authored span data must not be parsed as HTML: ${value}`); } };
  } };
  const root = document.createElement('div');
  const all = (node = root) => [node, ...node.children.flatMap((child) => all(child))];
  return { root, all, text: () => all().map((node) => node.textContent).join('\n') };
}
const projection = (spans, extra = {}) => ({ coordinate: 'utf8_byte', interval: 'half_open', byteLength: 10, spans, ...extra });

test('document spans are absent without authored records and otherwise start collapsed', () => {
  const f = fixture();
  assert.equal(appendDocumentSpans(f.root, undefined), false);
  assert.equal(appendDocumentSpans(f.root, projection([])), false);
  assert.equal(f.root.children.length, 0);
  assert.equal(appendDocumentSpans(f.root, projection([{ nodeId: 'span', title: 'Explicit span', status: 'resolved', start: 4, end: 8, links: [] }])), true);
  assert.equal(f.root.children[0].tag, 'details');
  assert.equal(f.root.children[0].open, false);
  const band = f.all().find((node) => node.className === 'document-span-band');
  assert.deepEqual(band.style, { left: '40%', width: '40%' });
  assert.match(f.text(), /UTF-8 bytes \[4, 8\) of 10/);
  assert.match(f.text(), /not world time/);
});

test('unresolved or invalid spans never receive invented positions; empty spans remain points', () => {
  const f = fixture();
  appendDocumentSpans(f.root, projection([
    { nodeId: 'missing', status: 'unresolved', reason: 'boundary_not_in_projection' },
    { nodeId: 'invalid', status: 'resolved', start: 9, end: 11 },
    { nodeId: 'point', status: 'resolved', start: 5, end: 5 },
  ]));
  assert.equal(f.all().filter((node) => node.className === 'document-span-axis').length, 1);
  assert.deepEqual(f.all().find((node) => node.className === 'document-span-band point').style, { left: '50%', width: '0%' });
  assert.match(f.text(), /Unresolved: boundary_not_in_projection/);
  assert.match(f.text(), /Unresolved: invalid_byte_range/);
  const empty = fixture();
  appendDocumentSpans(empty.root, projection([{ nodeId: 'empty', status: 'resolved', start: 0, end: 0 }], { byteLength: 0 }));
  assert.deepEqual(empty.all().find((node) => node.className === 'document-span-band point').style, { left: '0%', width: '0%' });
});

test('span titles and original relation labels stay literal text and retain endpoint direction', () => {
  const f = fixture();
  const title = '<img src=x onerror=alert(1)>';
  const relation = '<em>evaluates</em>';
  appendDocumentSpans(f.root, projection([{ nodeId: 'span', title, status: 'resolved', start: 0, end: 10,
    links: [{ family: 'semantic', relation, source: { kind: 'anchor', anchor_kind: 'process', anchor_id: 'author.metric' }, target: { kind: 'node', node_id: 'span' } }] }]));
  assert.ok(f.all().some((node) => node.className === 'document-span-title' && node.textContent === title));
  assert.ok(f.all().some((node) => node.className === 'document-span-link' && node.textContent === `semantic / ${relation}: process:author.metric → node:span`));
  assert.equal(f.all().some((node) => node.tag === 'img' || node.tag === 'em'), false);
});

test('opening a part renders the whole manuscript including its root, and beginning resets reader scroll', () => {
  const source = readFileSync(new URL('../viewer/public/view.js', import.meta.url), 'utf8');
  const readerCode = source.slice(source.indexOf('const readerUnits ='), source.indexOf("document.getElementById('read').addEventListener"));
  assert.ok(readerCode.includes('function renderReader('));
  const elements = {
    'reader-body': { children: [], replaceChildren() { this.children = []; }, append(node) { this.children.push(node); } },
    'reader-status': { textContent: '' }, 'reader-scroll': { scrollTop: 900, style: {} },
  };
  const units = [{ id: 'root', role: 'document_root', text: '# Root title' }, { id: 'p1', text: 'First passage.' }, { id: 'p2', text: 'Second passage.' }];
  const context = { data: { story: { units } }, document: {
    getElementById: (id) => elements[id],
    querySelector: (selector) => selector === '#reader .reader-head' ? { getBoundingClientRect: () => ({height: 84}) } : null,
    createElement: (tag) => ({ tag, dataset: {}, innerHTML: '', scrollIntoView() { this.scrolledIntoView = true; } }),
  }, storyParts: [{ n: 1, unit: units[1] }, { n: 2, unit: units[2] }], titleText: 'The whole book', inline: (text) => text,
  renderReaderBlocks, readerShown: 0, building: () => true, bornAt: () => 100, tau: 0 };
  elements['reader-body'].ownerDocument = context.document;
  context.storyRoots = context.storyParts;
  vm.createContext(context); vm.runInContext(`${readerCode}\nrenderReader('p2');`, context);
  assert.deepEqual(elements['reader-body'].children.map((node) => node.innerHTML), ['The whole book', 'First passage.', 'Second passage.']);
  assert.equal(elements['reader-body'].children[2].scrolledIntoView, true);
  assert.equal(elements['reader-scroll'].style.scrollPaddingTop, '84px', 'passage navigation leaves room for the sticky toolbar');
  assert.equal(elements['reader-status'].textContent, 'Full story · p2');
  vm.runInContext('renderReader();', context);
  assert.equal(elements['reader-scroll'].scrollTop, 0);
  assert.equal(elements['reader-body'].children.length, 3);
  assert.equal(elements['reader-status'].textContent, 'Full story · Complete manuscript');
  const parent = { n: 1, path: '1', unit: { id: 'retained-parent', text: 'Old excluded version.' }, renderedUnitIds: ['p1'], children: [] };
  parent.children.push({ n: 1, path: '1.1', parent, unit: units[1], renderedUnitIds: ['p1'] });
  context.storyParts = [parent, { n: 2, path: '2', unit: units[2], renderedUnitIds: ['p2'] }];
  context.storyRoots = context.storyParts;
  vm.runInContext("renderReader('retained-parent');", context);
  assert.equal(elements['reader-body'].children[1].scrolledIntoView, true, 'reading an excluded parent starts at its first current descendant');
  assert.deepEqual(elements['reader-body'].children.map((node) => node.innerHTML), ['The whole book', 'First passage.', 'Second passage.']);
  assert.equal(elements['reader-status'].textContent, 'Full story · retained-parent');
  vm.runInContext("renderReader('p1');", context);
  assert.equal(elements['reader-status'].textContent, 'Full story · p1');
});

test('shared reader links open before the time view activates and follow later reader controls', () => {
  const source = readFileSync(new URL('../viewer/public/view.js', import.meta.url), 'utf8');
  const controls = source.slice(source.indexOf("document.getElementById('read').addEventListener"),
    source.indexOf("document.getElementById('reader-download').addEventListener"));
  const restore = source.slice(source.indexOf("if (params.has('read')"), source.indexOf('const thoughtsButton ='));
  for (const [search, hasText, visible, full] of [
    ['?read=full', true, true, true], ['?read', true, true, false],
    ['?read=full', false, false, false], ['', true, false, false],
  ]) {
    const buttons = new Map(), keys = [], updates = [];
    let rendered = 0;
    const panel = { hidden: true, full: false, classList: {
      contains: () => panel.full, toggle: (_, on) => { panel.full = on; },
    } };
    const getElementById = (id) => {
      if (id === 'reader') return panel;
      if (!buttons.has(id)) buttons.set(id, { addEventListener(_, fn) { this.click = fn; } });
      return buttons.get(id);
    };
    const context = { params: new URLSearchParams(search), temporalActive: false, document: { getElementById },
      readerUnits: () => hasText ? [{ id: 'one' }] : [], renderReader() { rendered++; }, setText() {},
      syncURL() { if (context.temporalActive) updates.push(panel.hidden ? null : panel.full ? 'full' : ''); },
      addEventListener: (type, fn) => { if (type === 'keydown') keys.push(fn); } };
    vm.runInNewContext(controls + '\n' + restore, context);
    assert.equal(!panel.hidden, visible, search);
    assert.equal(panel.full, full);
    assert.equal(rendered, Number(visible));
    getElementById('read').click();
    assert.equal(rendered, Number(visible), 'a click still belongs to the active representation only');
    for (const keydown of keys) { keydown({ key: 'f' }); keydown({ key: 'Escape' }); }
    assert.equal(!panel.hidden, visible, 'an inactive time view leaves the reader in Space alone');
    assert.equal(panel.full, full);
    if (!hasText) continue;
    context.temporalActive = true;
    if (visible) { getElementById('reader-close').click(); assert.equal(updates.at(-1), null); }
    getElementById('read').click();
    assert.equal(panel.hidden, false);
    assert.equal(updates.at(-1), full ? 'full' : '');
    getElementById('reader-full').click();
    assert.equal(updates.at(-1), full ? '' : 'full');
    for (const keydown of keys) keydown({ key: 'Escape' });
    assert.equal(panel.hidden, true);
    assert.equal(updates.at(-1), null);
  }
});
