// After prose changes, find the records that still quote text the prose no longer has: notes, plans, reviews
// and the bound model's Event descriptions. Found by the 2026-09-23 instruction test, where Events and writer's
// notes kept quoting sentences that later revisions had cut, and no tool said so. This is a mechanical text
// match: it finds quoted or copied sentences, not paraphrases, and says nothing about whether a record is wrong.
import { textStart } from './paging.mjs';

const MIN_WORDS = 4;
const normalize = (text) => String(text ?? '').replace(/[‘’]/gu, "'").replace(/[“”]/gu, '"').replace(/[–—]/gu, '-')
  .replace(/\s+/gu, ' ').trim().toLowerCase();
// Match the literal normalized phrase at word boundaries: "he" inside "she" is not a quotation.
// A passage can be longer than a regular expression can compile. Search the
// literal text and allow two UTF-16 units for each adjacent code point.
function hasFragment(text, fragment) {
  if (!fragment) return false;
  for (let i = text.indexOf(fragment); i !== -1; i = text.indexOf(fragment, i + 1)) {
    const end = i + fragment.length;
    if (/(?<![\p{L}\p{M}\p{N}_])$/u.test(text.slice(Math.max(0, i - 2), i))
      && /^(?![\p{L}\p{M}\p{N}_])/u.test(text.slice(end, end + 2))) return true;
  }
  return false;
}

// Where a sentence also ends: at the closing quotation mark or bracket after its mark (unless the sentence goes on in
// lower case, as in “Stop!” she said), at a blank line and at the end of a heading. A single line break is a wrapped line.
const SENTENCE_END = /(?<=[.!?…]["'”’)\]]{1,3})\s+(?![\s\p{Ll}])|\n\s*\n|\n(?<=^[^\S\n]*#{1,6}[^\S\n][^\n]*\n)/mu;

// Sentences, and quoted phrases inside them, long enough to be distinctive.
export function distinctiveFragments(text) {
  const plain = String(text ?? '').replace(/\s+/gu, ' ');
  // What stands between two marks is kept whole as well, so that a piece too short to be distinctive is found with its neighbour.
  const sentences = String(text ?? '').split(/(?<=[.!?…])\s+/u).flatMap((item) => [item, ...item.split(SENTENCE_END)]).map((item) => item.replace(/^["'“‘(]+|["'”’)]+$/gu, '').trim());
  const quoted = [...plain.matchAll(/["“]([^"”]{8,400})["”]/gu)].map((match) => match[1].trim());
  // Trim quotation marks and end punctuation, so a quoted line matches however a note punctuates it.
  const trimmed = (item) => normalize(item).replace(/^[\s"'(\[]+|[\s"',.;:!?…)\]-]+$/gu, '');
  return [...new Set([...sentences, ...quoted].map(trimmed).filter((item) => item.split(/\s+/u).filter(Boolean).length >= MIN_WORDS))];
}

// Fragments of the old prose that are gone from the new prose.
export function removedFragments(beforeTexts, afterTexts) {
  const after = normalize(afterTexts.join(' \n '));
  // A fragment that the new prose has as one of its own is there: only the others are searched for in the whole text.
  const still = new Set(distinctiveFragments(afterTexts.join('\n\n')));
  return distinctiveFragments(beforeTexts.join('\n\n')).filter((fragment) => !still.has(fragment) && !hasFragment(after, fragment));
}

// Records whose text still contains a removed fragment. Records are {kind, id, text, holder?}.
export function recordsQuoting(records, fragments, { limit = 40 } = {}) {
  if (!fragments.length) return [];
  const found = [];
  for (const record of records) {
    const text = normalize(record.text);
    if (!text) continue;
    const quotes = fragments.filter((fragment) => hasFragment(text, fragment));
    if (quotes.length) found.push({ kind: record.kind, id: record.id, ...(record.holder ? { holder: record.holder } : {}), quotes: quotes.slice(0, 3).map((quote) => textStart(quote, 160)) });
    if (found.length >= limit) break;
  }
  return found;
}

// Records that describe the present story: plans, disclosure and context records, writer's notes and the
// model's Events. Reviews, drafts, candidates, assessments and revision notes quote old text on purpose, as
// history, and a record already superseded by another is history too.
const historical = /(^|[._])(review|draft|candidate|assessment|revision|audit|direction_draw|cut_question_definition|estimator_situation_text|understanding_process_root)$/u;
export function textRecords(view, model = null, { excludeNodeIds = new Set() } = {}) {
  const superseded = new Set((view.edges ?? []).filter((edge) => edge.relation === 'supersedes' && edge.target?.kind === 'node').map((edge) => edge.target.node_id));
  const records = [];
  for (const node of view.nodes ?? []) {
    if (node.role === 'story_passage' || node.role === 'document_root' || excludeNodeIds.has(node.id) || superseded.has(node.id)
      || typeof node.text !== 'string' || historical.test(String(node.node_type ?? ''))) continue;
    records.push({ kind: `node:${node.node_type}`, id: node.id, text: `${node.title ?? ''} ${node.text}`, holder: node.holder ?? null });
  }
  for (const event of model?.meaning_model?.events ?? []) records.push({ kind: 'event', id: event.id, text: `${event.boundary ?? ''} ${event.description ?? ''}` });
  return records;
}
