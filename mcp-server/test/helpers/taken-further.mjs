// The passages that begin a stretch of a text wait for an addition to the model in answer to its checklist
// (src/checklist-hold.mjs). A test that is about something else makes one as a writer would: a whole followed over
// time, opened together with two parts that are followed over time, and, where the stretch before began without a
// division, the carve of that whole into those parts.
const scale = { minimum: 0, maximum: 10, anchors: [[0, 'none'], [10, 'full']] };
const points = (times, from) => times.map((time, index) => ({ time, value: from + index, tag: 'sketch' }));

// The entries of one such addition for life_values_record (its values). `name` keeps one addition apart from the
// next, `under` is the process the whole is filed under, `times` the two dates each of the three is given.
export const wholeWithParts = (name = 'household', { under = 'world', times = [1805, 1845] } = {}) => [
  { processId: name, process: { label: `The ${name}`, scale, parent: under }, points: points(times, 5) },
  { processId: `${name}.means`, process: { label: `The ${name}'s means`, scale, parent: name }, points: points(times, 4) },
  { processId: `${name}.standing`, process: { label: `The ${name}'s standing`, scale, parent: name }, points: points(times, 6) },
];

// The whole call, for a model whose newest revision is previousModelHash. A whole opened with its parts is an
// addition to the tree of processes, and not yet a division.
export const takenFurther = (previousModelHash, name = 'household', { holder = 'writer', requestId = `further-${name}`, ...where } = {}) => ({
  requestId, previousModelHash, holder, reason: 'A whole opened with its parts, before the next part of the text.', values: wholeWithParts(name, where),
});

const pass = (reason) => ({ verdict: 'pass', reason });
const part = (name, key, label) => ({ key, label, meaning: `What ${label.toLowerCase()} covers.`, processId: `${name}.${key}`,
  necessity: pass('Without it the whole is not the whole it is.'), independence: pass('It can change while the other holds.'), universality: pass('Every case in the range has it.') });

// The carve of such a whole into the two parts it was opened with, for life_carve_record: a division.
export const carved = (previousModelHash, name = 'household', { holder = 'writer', requestId = `carve-${name}` } = {}) => ({
  requestId, previousModelHash, holder, tag: 'sketch',
  concept: { id: `concept.${name}`, label: `The ${name}`, process: name },
  frame: { concept: `The ${name} as one going whole`, purpose: `To follow what the ${name} lives on and how it is regarded.`, range: `Every year the ${name} lasts.` },
  ascent: [{ label: 'A group that keeps itself', differentia: 'it shares one purse' }],
  candidates: [part(name, 'means', `The ${name}'s means`), part(name, 'standing', `The ${name}'s standing`)],
  completeness: { verdict: 'pass', reason: 'What it lives on and how it is regarded cover the whole for this purpose.' },
  synthesis: `Means keep the ${name} going, and its standing decides what those means can buy.`,
  reason: 'Why these are the parts, before the next part of the text.',
});

// Both through a server, one after the other: `call` sends one tool call and gives its structured result. Gives the
// hash of the model that holds the division.
export const dividedFurther = async (call, previousModelHash, name = 'household', where = {}) => {
  const { requestId, ...rest } = where;
  const opened = await call('life_values_record', takenFurther(previousModelHash, name, { ...rest, ...(requestId ? { requestId } : {}) }));
  return (await call('life_carve_record', carved(opened.modelHash, name, { holder: rest.holder, requestId: requestId ? `${requestId}-carve` : undefined }))).modelHash;
};
