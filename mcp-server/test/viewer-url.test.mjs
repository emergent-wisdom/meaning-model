import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../viewer/public/view.js', import.meta.url), 'utf8');
const start = source.indexOf('function syncURL(');
const end = source.indexOf('\n}', start);
assert.ok(start >= 0 && end > start, 'the trajectory URL serializer must be present');
const syncURLSource = source.slice(start, end + 2);

test('saving any trajectory layout keeps its explicit route across refresh and layout changes', () => {
  for (const layout of ['together', 'layers', 'terrain']) {
    const saved = [], timers = [];
    const context = { DEFAULT_SMOOTHING: 0.2, isCharacter: () => true,
      URLSearchParams, ready: true, temporalActive: true, urlTimer: null,
      params: new URLSearchParams('view=layers&title=Example'),
      opt: { layout, camera: 'locked', glare: 'soft', edges: true,
        readingPosition: false, readingOverview: 'story', mode: 'story', speed: 1,
        depth: 2, show: new Set(['events', 'notes']), lenses: new Set() },
      currentPreset: 'story', DEFAULT_SHOW: ['events', 'notes'], lensList: [],
      defaultShow: () => ['events', 'notes'], defaultDepth: (chosen) => chosen === 'layers' ? 4 : 2,
      layerOverrides: new Map(), explicitDepth: false, explicitNoteLayout: false, explicitEverything: false, MAX_DEPTH: 6,
      atEnd: true, playing: false, isEverything: () => false,
      document: { getElementById: () => ({ hidden: true }) }, qrPanel: { hidden: true },
      location: { pathname: '/model-token/' },
      history: { replaceState: (_state, _title, url) => saved.push(url) },
      clearTimeout() {}, setTimeout(callback) { timers.push(callback); return timers.length; },
    };
    vm.createContext(context);
    vm.runInContext(syncURLSource, context);
    context.syncURL();
    assert.equal(timers.length, 1);
    timers[0]();
    assert.equal(saved.length, 1);
    const url = new URL(saved[0], 'http://127.0.0.1:1234');
    assert.equal(url.pathname, '/model-token/');
    assert.equal(url.searchParams.get('view'), layout,
      `${layout} must not return to the default graph on refresh`);
    assert.equal(url.searchParams.get('title'), 'Example');
    assert.equal(url.searchParams.get('camera'), 'locked');
    assert.equal(url.searchParams.get('glare'), null, 'the quieter default does not need a URL override');
    assert.equal(url.searchParams.get('reading'), null, 'the reading position is off unless asked for, so off needs no override');
    // A layout choice must be visible to a navigation click before the debounce runs.
    context.opt.layout = layout === 'terrain' ? 'layers' : 'terrain';
    context.syncURL(true);
    assert.equal(timers.length, 1, 'immediate saves must not wait for another timer');
    assert.equal(new URL(saved.at(-1), 'http://127.0.0.1:1234').searchParams.get('view'), context.opt.layout);
    context.opt.readingPosition = true; context.syncURL(true);
    assert.equal(new URL(saved.at(-1), 'http://127.0.0.1:1234').searchParams.get('reading'), 'on', 'a reading position turned on is kept');
  }
});

test('URL persistence distinguishes deliberate display choices from implicit all-visible data', () => {
  const allLayers = ['processes', 'threads', 'decisions', 'lovefear', 'causal', 'notes', 'events', 'subsidiary', 'prose'];
  for (const choice of ['explicit-layers', 'implicit-all-visible', 'explicit-everything']) {
    const saved = [];
    const everything = choice === 'explicit-everything';
    const implicit = choice === 'implicit-all-visible';
    const chosen = everything ? allLayers : ['events', 'notes'];
    const context = { DEFAULT_SMOOTHING: 0.2, isCharacter: () => true,
      URLSearchParams, ready: true, temporalActive: true, urlTimer: null, params: new URLSearchParams('view=layers'),
      opt: { layout: 'layers', camera: 'locked', glare: 'full', edges: true, readingPosition: true,
        readingOverview: 'named', mode: 'story', speed: 1, depth: everything ? 6 : implicit ? 4 : 2,
        show: new Set(chosen), lenses: new Set(everything ? ['historical-lens'] : []) },
      currentPreset: 'story', DEFAULT_SHOW: chosen, defaultShow: () => chosen, defaultDepth: () => 4,
      layerOverrides: new Map(implicit ? [] : allLayers.map((key) => [key, chosen.includes(key)])), explicitDepth: !implicit, explicitNoteLayout: false,
      explicitEverything: everything, MAX_DEPTH: everything ? 6 : 4,
      lensList: everything ? [{ id: 'historical-lens' }] : [], atEnd: true, playing: false,
      isEverything: () => choice !== 'explicit-layers',
      document: { getElementById: () => ({ hidden: true }) }, qrPanel: { hidden: true },
      location: { pathname: '/model-token/' }, history: { replaceState: (_state, _title, url) => saved.push(url) },
      clearTimeout() {}, setTimeout() { throw new Error('An explicit layout save must run immediately.'); },
    };
    vm.createContext(context);
    vm.runInContext(syncURLSource, context);
    context.syncURL(true);
    const url = new URL(saved[0], 'http://127.0.0.1:1234');
    assert.equal(url.searchParams.has('everything'), everything, 'only a deliberate Everything choice transfers full depth and visibility to another model');
    if (choice === 'explicit-layers') {
      assert.equal(url.searchParams.get('depth'), '2', 'an explicitly chosen depth remains explicit even when equal to an older default');
      assert.equal(url.searchParams.get('show'), [...chosen].sort().join(','), 'explicit layer choices persist even when they match this model\'s defaults');
    } else {
      assert.equal(url.searchParams.has('depth'), false);
      assert.equal(url.searchParams.has('show'), false);
      assert.equal(url.searchParams.has('lenses'), false);
    }
  }
});

test('URL persistence saves or clears each line filter independently of layer visibility and the other filter', () => {
  const saved = [];
  const context = { DEFAULT_SMOOTHING: 0.2, isCharacter: () => true,
    URLSearchParams, ready: true, temporalActive: true, urlTimer: null, params: new URLSearchParams('view=layers&unopened=hide&flat=hide'),
    opt: { layout: 'layers', camera: 'locked', glare: 'full', edges: true, readingPosition: true,
      readingOverview: 'named', mode: 'story', speed: 1, depth: 4, hideUnopened: true, hideFlat: true,
      show: new Set(['events', 'numbers']), lenses: new Set() },
    currentPreset: 'story', defaultShow: () => ['events', 'numbers'], defaultDepth: () => 4,
    layerOverrides: new Map(), explicitDepth: false, explicitNoteLayout: false, explicitEverything: false, MAX_DEPTH: 4,
    lensList: [], atEnd: true, playing: false, isEverything: () => false,
    document: { getElementById: () => ({ hidden: true }) }, qrPanel: { hidden: true },
    location: { pathname: '/model-token/' }, history: { replaceState: (_state, _title, url) => saved.push(url) },
    clearTimeout() {}, setTimeout() { throw new Error('An explicit filter change must save immediately.'); },
  };
  vm.createContext(context); vm.runInContext(syncURLSource, context);
  context.syncURL(true);
  let url = new URL(saved.at(-1), 'http://127.0.0.1:1234');
  assert.equal(url.searchParams.get('unopened'), 'hide');
  assert.equal(url.searchParams.get('flat'), 'hide');
  assert.equal(url.searchParams.has('show'), false, 'filtering does not freeze the implicit layer defaults');
  context.opt.hideUnopened = false; context.syncURL(true);
  url = new URL(saved.at(-1), 'http://127.0.0.1:1234');
  assert.equal(url.searchParams.has('unopened'), false, 'clearing the filter removes the earlier URL preference');
  assert.equal(url.searchParams.get('flat'), 'hide', 'clearing one filter preserves the other');
  context.opt.hideFlat = false; context.opt.hideUnopened = true; context.syncURL(true);
  url = new URL(saved.at(-1), 'http://127.0.0.1:1234');
  assert.equal(url.searchParams.has('flat'), false);
  assert.equal(url.searchParams.get('unopened'), 'hide');
});

test('shared URLs preserve coarse scope and each detail level, then clear them when global depth is chosen', () => {
  const saved = [];
  const context = { DEFAULT_SMOOTHING: 0.2, isCharacter: () => true,
    URLSearchParams, ready: true, temporalActive: true, urlTimer: null,
    params: new URLSearchParams('view=layers&scope=old-scope&detail=4'),
    opt: { layout: 'layers', camera: 'locked', glare: 'soft', edges: true, readingPosition: false,
      readingOverview: 'story', mode: 'story', speed: 1, depth: 4, hideFlat: true, hideUnopened: true,
      detailLevel: 0, processScope: 'event:engine/mill', show: new Set(['events', 'processes']), lenses: new Set() },
    currentPreset: 'story', defaultShow: () => ['events', 'processes'], defaultDepth: () => 4,
    layerOverrides: new Map(), explicitDepth: false, explicitNoteLayout: false, explicitEverything: false, MAX_DEPTH: 10,
    lensList: [], atEnd: true, playing: false, isEverything: () => false,
    document: { getElementById: () => ({ hidden: true }) }, qrPanel: { hidden: true },
    location: { pathname: '/model-token/' }, history: { replaceState: (_state, _title, url) => saved.push(url) },
    clearTimeout() {}, setTimeout() { throw new Error('The explicit choice should save immediately.'); },
  };
  vm.createContext(context); vm.runInContext(syncURLSource, context);
  for (const level of [0, 1, 3, 0]) {
    context.opt.detailLevel = level; context.syncURL(true);
    const url = new URL(saved.at(-1), 'http://127.0.0.1:1234');
    assert.equal(url.searchParams.get('detail'), String(level));
    assert.equal(url.searchParams.get('scope'), 'event:engine/mill');
    assert.equal(url.searchParams.get('flat'), 'hide');
    assert.equal(url.searchParams.get('unopened'), 'hide');
  }
  context.opt.detailLevel = null; context.opt.processScope = null; context.opt.depth = 2; context.explicitDepth = true;
  context.syncURL(true);
  const url = new URL(saved.at(-1), 'http://127.0.0.1:1234');
  assert.equal(url.searchParams.has('detail'), false); assert.equal(url.searchParams.has('scope'), false);
  assert.equal(url.searchParams.get('depth'), '2');
});

test("a look at a time view keeps the Chart's whole and the drawing of the Earth in the address, and the reader's window beside the whole", () => {
  const saved = [];
  const context = { DEFAULT_SMOOTHING: 0.2, isCharacter: () => true,
    URLSearchParams, ready: true, temporalActive: true, urlTimer: null, params: new URLSearchParams('view=space&focus=war&earth=map'),
    opt: { layout: 'together', camera: 'locked', glare: 'soft', edges: true, readingPosition: false, readingOverview: 'story', onlyChanging: true, allNoteAttachments: true,
      mode: 'story', speed: 1, depth: 2, show: new Set(['events']), lenses: new Set() },
    currentPreset: 'story', F: { a: 1840, b: 1850, s: 10 }, lives: [], defaultShow: () => ['events'], defaultDepth: () => 2,
    layerOverrides: new Map(), explicitDepth: false, explicitNoteLayout: false, explicitEverything: false, MAX_DEPTH: 6,
    lensList: [], atEnd: true, playing: false, isEverything: () => false,
    document: { getElementById: () => ({ hidden: true }) }, qrPanel: { hidden: true },
    location: { pathname: '/model-token/', search: '?view=space&focus=war&earth=map&within=war.cost' }, history: { replaceState: (_state, _title, url) => saved.push(url) },
    clearTimeout() {}, setTimeout() { throw new Error('A layout choice should save immediately.'); },
  };
  vm.createContext(context); vm.runInContext(syncURLSource, context);
  const search = () => { context.syncURL(true); return new URL(saved.at(-1), 'http://127.0.0.1:1234').search; };
  assert.equal(search(), '?camera=locked&t0=1840.00&t1=1850.00&view=together&within=war.cost&focus=war&earth=map',
    'the whole would move the window when the address is opened again, so the window the reader has is written with it');
  context.location.search = '?view=space&earth=globe';
  assert.equal(search(), '?camera=locked&view=together&earth=globe', 'without a whole the whole story needs no window');
});

test('an address that turned to a life reopens that person\'s life, and an older one what it opened, where two people share a first name', () => {
  const line = (from) => source.split('\n').find((item) => item.startsWith(from)), fn = (name) => source.slice(source.indexOf(`function ${name}(`), source.indexOf('\n}', source.indexOf(`function ${name}(`)) + 2);
  const person = (id, name, start, end) => ({ id, name, principal: true, life: { eventId: `life.${id}`, start, end } });
  const open = (people, address = '') => {
    const context = { params: new URLSearchParams(address), URLSearchParams, data: { people }, principals: people, referents: new Map(people.map(({ id, name, life }) => [id, { id, name, person: true, life: life.eventId }])) };
    vm.createContext(context);
    vm.runInContext(`${line('const first =')}\n${line('const calledBy =') ?? ''}\n${fn('eventName')}\n${line('const lives =')}\n${line('const lifeAt =') ?? ''}\n${line('let lifeTurn =')}
      this.opened = () => lives[lifeTurn % lives.length]; this.inTree = (id) => eventName({ id: 'life.' + id, role: 'life' });
      this.turn = (i) => { lifeTurn = i; const currentPreset = 'life', next = new URLSearchParams(); ${source.split('\n').find((item) => item.includes("next.set('zoom', currentPreset)"))} return next.toString(); };`, context);
    return context;
  };
  const people = [person('john_carter', 'John Carter', 1950, 2020), person('john', 'John Smith', 1900, 1960), person('person.ada', 'Ada Lind', 1815, 1852), person('clarissa', 'Mrs Dalloway', 1872, 1930), person('john_hale', 'John Hale', 1880, 1950)], view = open(people);
  for (const [i, { life }] of people.entries()) assert.equal(open(people, view.turn(i)).opened().start, life.start, people[i].name);
  assert.equal(view.turn(0), 'zoom=life&life=john', 'a first word that opens this life is written as before'); assert.equal(view.turn(2), 'zoom=life&life=ada'); assert.equal(view.turn(4), 'zoom=life&life=john_hale', 'and otherwise the id');
  assert.equal(open(people, 'zoom=life&life=john').opened().start, 1950, 'an older address opens what it opened');
  assert.equal(open(people, 'zoom=life&life=person.ada').opened().start, 1815, 'a person\'s id names the life too'); assert.equal(open(people, 'zoom=life&life=nobody').opened().start, 1950);
  // 0.25.0 made some names from the id, and wrote their first word: "life=ystein" for Øystein Dahl.
  const others = [person('ana', 'Ana Berg', 1800, 1860), person('person.ystein-dahl', 'Øystein Dahl', 1820, 1890), person('person.55a9f006', '李白', 701, 762), person('person.rohe', 'Ludwig Mies van der Rohe', 1886, 1969), person('person.old_miller', 'Ystein Moe', 1700, 1750)];
  for (const [word, start] of [['55a9f006', 701], ['rohe', 1886], ['old', 1700], ['ystein', 1700], ['ana', 1800], ['', 1800]]) assert.equal(open(others, `zoom=life&life=${word}`).opened().start, start, `an older address with life=${word}`);
  assert.equal(open(others.slice(0, 4), 'zoom=life&life=ystein').opened().start, 1820, 'and one that no name begins with now');
  for (const [i, { life }] of others.entries()) assert.equal(open(others, open(others).turn(i)).opened().start, life.start, others[i].name);
  assert.deepEqual(people.map(({ id }) => view.inTree(id)), ["John Carter's life", "John Smith's life", "Ada's life", "Mrs Dalloway's life", "John Hale's life"]);
  assert.deepEqual(people.map((_, i) => { view.turn(i); return view.opened().name; }), ['John Carter', 'John Smith', 'Ada', 'Mrs Dalloway', 'John Hale'], 'the time button names the life it shows');
});
