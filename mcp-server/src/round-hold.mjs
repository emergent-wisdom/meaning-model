// A round starts with the review of areas (areas.mjs).
//
// A round is the work of one server process on a model. In every mode, a text that was here before the round began
// changes, by new passages or by an edit, only once every area of the review has been answered in this round: the
// writer reads what the model holds of each, looks, adds what it can, and writes down what it found and what it
// leaves for later. What an earlier round left for later is named, and is due. A text is here before the round when
// its newest passages were written against a revision the round began at or before: no part of the text is asked
// about, so it holds for a text with chapters and for one with none.
//
// It is checked until it passes, and then not again in this process: an answer is never taken back within a round.
import { modelHeadsAfter } from './construction-record.mjs';
import { textStretches } from './checklist-hold.mjs';
import { areasReview, clearRound, roundCleared, roundStart, roundWait } from './areas.mjs';

// The refusal for a change to the text, or null. `definition` is the graph as it stands; the model is given, or found
// from the revision the graph is bound to (the newest revision on its line).
export async function textRoundWait(service, { definition, model = null, modelHash = null }) {
  if (!model) {
    if (!modelHash) return null;
    const header = (await service.modelLineage({ modelHash, limit: 1 }).catch(() => null))?.revisions?.[0] ?? null;
    if (header?.modelId && roundCleared({ id: header.modelId })) return null;
    const heads = await modelHeadsAfter(service, modelHash).catch(() => []);
    const newest = heads.length === 1 ? heads[0].modelHash : modelHash;
    model = (await service.inspectModel({ modelHash: newest, includeDefinition: true }).catch(() => null))?.model ?? null;
    if (!model) return null;
  }
  if (roundCleared(model)) return null;
  const round = roundStart(model);
  const { writtenAt } = await textStretches(service, definition);
  // No text yet, or its newest passages were written in this round: the wait on each stretch (checklist-hold.mjs) is
  // what applies.
  if (!Number.isFinite(writtenAt) || writtenAt > round) { clearRound(model); return null; }
  const wait = roundWait(areasReview(model, { view: definition, round }));
  if (!wait) clearRound(model);
  return wait;
}
