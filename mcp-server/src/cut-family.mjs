// Which reading of a person's inner life a Cut is: what they want, how they see their wants' fulfilment, what they see
// as threatened, what they feel. It is read from the Cut's own words, its unit and its question, so a reading recorded
// in the modeler's words is the reading the people check, the open questions and the reply to a passage all take it for.

// The Cut families every person's life is read through, in the order a reading is classified: what is threatened
// before outlook, since a threatened-fulfilment unit names fulfilment too.
export const PERSON_CUT_FAMILIES = Object.freeze([
  ['threat', /threat|at risk/iu, 'what they see as threatened'],
  ['outlook', /outlook|fulfil/iu, 'how they see their wants\' fulfilment'],
  ['wants', /motivational|\bwants?\b/iu, 'what they want'],
  ['feelings', /emotional|feeling|appraisal/iu, 'what they feel'],
]);

// An outlook divides how the fulfilment of wants is anticipated (assured or threatened); a threat reading divides what
// is at stake within the threatened share. Their answers tell them apart where their words overlap.
const OUTLOOK_ANSWER = /^(?:assured|threatened|at_?risk|secure|insecure|uncertain|unresolved|fulfilled|frustrated|remainder)/iu;
export function cutFamily(cut) {
  const text = `${cut?.unit ?? ''} ${cut?.question ?? ''}`;
  const keys = (cut?.answers ?? []).map((answer) => String(answer?.key ?? '')).filter(Boolean);
  if (keys.length && keys.some((key) => key !== 'remainder') && keys.every((key) => OUTLOOK_ANSWER.test(key))) return 'outlook';
  return PERSON_CUT_FAMILIES.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}
