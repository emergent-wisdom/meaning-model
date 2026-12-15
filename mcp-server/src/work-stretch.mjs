// A stretch of work, and what waits when one has been done.
//
// A modeler asks itself where its model is weak (the review of areas, areas.mjs) and takes the model a step further
// down its two trees (the checklist, checklist-hold.mjs). The replies ask both after every write, and refuse nothing:
// work that is going well goes on, and the questions are passed by. So they are held to the work itself, the same in
// every mode and whatever is being made: after a stretch of work, more of it waits until the modeler has asked itself.
//
// A stretch is measured in the work, never in the form of what is made. A text has stretches whether it has chapters,
// sections or no parts at all, and a long chapter holds several.
// - Of text, a stretch is STRETCH_WORDS words, counted in the order the text was written (textStretches in
//   checklist-hold.mjs). The first passages of a text, and the passages that begin each new stretch, wait for the
//   review and the checklist (passage-write.mjs). One call writes CALL_WORDS at most, so no call passes the wait by
//   size.
// - Of work on the model, a stretch is STRETCH_WRITES revisions of it, counted from the revision at which the modeler
//   last answered an area of the review. After one stretch the next area leads every report; after two, what adds to
//   the model waits until one area has been looked at and answered. What reads, divides, weighs causes or answers
//   passes meanwhile, and so does a write that changes what the model holds of the area the wait names, so the wait
//   is never one that the work it asks for cannot meet: the modeler can look, add there, and then answer.
// - A round is the work of one server process on a model. Work that was here before the round began starts with the
//   review: the next area leads from the first report, and adding waits after one stretch in the round with no area
//   looked at.
//
// The numbers say how often the modeler asks itself, never how deep it goes: an area is answered with what was found,
// and "left for a later round", with a plan, or "not followed here", with the reason, is always an answer. Everything
// here is read from the stored model, so it holds across a restart and is the same for a retry.
import { AREA_PREFIX, areasReview, roundStart, stretchLine, workWait } from './areas.mjs';
import { breadthAnswers } from './breadth.mjs';
import { questionModel } from './model-questions.mjs';

// A stretch of text, in words; the most one call writes; a stretch of work on the model, in revisions of it.
export const STRETCH_WORDS = 2_000;
export const CALL_WORDS = 3_000;
export const STRETCH_WRITES = 10;

// The revision at which the modeler last asked itself: its newest answer to an area of the review. Null when no area
// has been answered.
export function askedAt(model) {
  let newest = null;
  for (const answer of breadthAnswers(model).values()) {
    if (!answer.candidate.startsWith(AREA_PREFIX)) continue;
    const revision = answer.signals?.revision;
    if (Number.isFinite(revision) && (newest === null || revision > newest)) newest = revision;
  }
  return newest;
}

// Where the work on a model stands: the revisions made since the modeler last asked itself, whether the next area
// leads the reports (lead) and whether adding waits (waits). `returned` says the model was here before this round
// began and no area has been looked at in the round.
export function modelStretch(model) {
  const now = model?.revision?.number ?? 0;
  const round = roundStart(model) ?? now;
  const asked = askedAt(model);
  const inRound = asked !== null && asked > round;
  const returned = round > 0 && !inRound;
  const writes = Math.max(0, now - (inRound ? asked : round));
  const limit = (returned ? 1 : 2) * STRETCH_WRITES;
  // `left`: how many more revisions pass before adding waits.
  return { writes, asked, round, returned, lead: returned || writes >= STRETCH_WRITES, waits: writes >= limit, left: Math.max(0, limit - writes) };
}

// Whether a write adds to an area: what the model holds of it, as the review counts it, is not what it was.
function addsTo(area, successor, round) {
  const after = areasReview(questionModel(successor, []), { round }).areas.find((item) => item.key === area.key);
  return Boolean(after) && Object.entries(after.signals).some(([key, value]) => (area.signals?.[key] ?? 0) !== value);
}

// The refusal for a write that adds to the model, or null: judged on the model as it stands before the write.
// `successor` is the model as the write would leave it. A write that adds to the area the wait names passes: it is
// the work the wait asks for, and without it an area the model holds nothing of could not be answered as modeled,
// nor one that an earlier round left for this one be answered at all.
export function modelWorkWait(model, successor = null) {
  try {
    const stretch = modelStretch(model);
    if (!stretch.waits) return null;
    const review = areasReview(questionModel(model, []), { round: stretch.round });
    if (!review.next) return null;
    if (successor && addsTo(review.next, successor, stretch.round)) return null;
    return workWait(review, stretch);
  } catch { return null; }
}

// The line that leads a reply once a stretch of work has been done, or null: the next area to look at.
export function modelWorkLine(model) {
  try {
    const stretch = modelStretch(model);
    if (!stretch.lead) return null;
    return stretchLine(areasReview(questionModel(model, []), { round: stretch.round }), stretch);
  } catch { return null; }
}
