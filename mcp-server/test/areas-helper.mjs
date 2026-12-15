import { areasReview, forgetRounds, roundStart } from '../src/areas.mjs';
import { breadthChange } from '../src/breadth-record.mjs';
import { applyModelChange } from '../src/model-change.mjs';

// For tests that read a report from a model in hand, without a server.
//
// begunHere: this process began the model. Its round starts where the model did, so the review of areas is asked as
// it is of new work: it does not lead the report from the first line, as it does on work that was here before the
// round began (work-stretch.mjs).
export function begunHere(model) {
  forgetRounds();
  roundStart({ id: model.id, revision: { number: 0 } });
  return model;
}
// reviewedHere: the same model with every area of the review looked at in this round, each answered as not followed.
// A pass is done only then (values-record.mjs), so a test of what else done depends on reads its report from this.
export function reviewedHere(model, { holder = 'test' } = {}) {
  // An answer is a concept of the meaning model: a fixture that has none is given an empty one.
  let current = model.meaning_model ? model
    : { ...model, meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [], referents: [], events: [], event_relations: [], normalized_cuts: [] } };
  for (let step = 0; step < 16; step += 1) {
    const review = areasReview(current, { round: roundStart(current) });
    const area = review.unanswered[0] ?? review.earlier[0];
    if (!area) return current;
    const { change } = breadthChange(current, { holder, tag: 'sketch', candidate: area.candidate, answer: 'not_modeled', concept: { label: `${area.title}: not followed here` },
      reason: 'Looked at, and not followed in this small test world.' });
    current = applyModelChange(current, 'a'.repeat(64), change).successor;
  }
  return current;
}

// reviewedIn: the same through a service, for a test that writes without a server: each answer is a stored revision.
// Returns the hash of the model with every area answered.
export async function reviewedIn(service, modelHash, { holder = 'test' } = {}) {
  let hash = modelHash;
  for (let step = 0; step < 16; step += 1) {
    const { model } = await service.inspectModel({ modelHash: hash, includeDefinition: true });
    const review = areasReview(model, { round: roundStart(model) });
    const area = review.unanswered[0] ?? review.earlier[0];
    if (!area) return hash;
    const { change } = breadthChange(model, { holder, tag: 'sketch', candidate: area.candidate, answer: 'not_modeled', concept: { label: `${area.title}: not followed here` },
      reason: 'Looked at, and not followed in this small test world.' });
    const { successor } = applyModelChange(model, hash, change);
    hash = (await service.reviseModel({ requestId: `areas-${step}-${area.candidate}`, previousModelHash: hash, model: successor })).modelHash;
  }
  return hash;
}

// For tests of other things in the storytelling profile: the review of areas answered as a writer that looked at each
// area and decided, here every time that the area is not followed. `call(name, args)` returns the reply's structured
// content, or { value } holding it. The areas of the model are answered first; with a graph, each answer rebinds it
// to the new revision, and the areas read from the graph (the thinking, the text, the author) are answered after.
export async function answerAreas(call, { modelHash, graph = null, holder = 'test', tag = 'r' }) {
  let hash = modelHash; let graphHash = graph?.graphHash ?? null;
  const scopes = graph?.accessScopes ?? ['author'];
  const valueOf = (reply) => reply?.value ?? reply;
  const answer = async (withGraph) => {
    const read = valueOf(await call('life_model_questions', { modelHash: hash, accessScopes: scopes, ...(withGraph ? { graphHash } : {}) }));
    for (const area of read.review.areas) {
      if (area.answer !== 'not looked at yet' && !area.answer.earlierRound) continue;
      const done = valueOf(await call('life_breadth_record', { requestId: `areas-${tag}-${area.candidate}`, previousModelHash: hash, holder, tag: 'sketch', candidate: area.candidate, answer: 'not_modeled',
        concept: { label: `${area.title}: not followed here` }, reason: 'Looked at, and not followed in this small test world.', ...(graphHash ? { graph: { graphHash, accessScopes: scopes } } : {}) }));
      hash = done.modelHash; graphHash = done.graph?.graphHash ?? graphHash;
    }
  };
  await answer(false);
  if (graphHash) {
    // A graph that no answer rebound is brought to the model first, so the two can be read together.
    await call('life_narrative_rebind', { requestId: `areas-${tag}-rebind`, graphHash, modelHash: hash, accessScopes: scopes, reason: 'Bound to the model the review was answered on.' })
      .then((reply) => { graphHash = valueOf(reply)?.graphHash ?? graphHash; }).catch(() => {});
    await answer(true);
  }
  return { modelHash: hash, graphHash };
}
