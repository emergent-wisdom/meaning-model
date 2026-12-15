// One person with a life and nothing more, and the same person given the least a life needs (src/people-check.mjs):
// the nine slow processes with values across the life, a process of their own, an Event moving a process, and the four
// kinds of Cut read over two periods. The same shapes as the fixture of people-check.test.mjs.
import { SLOW_PROCESSES } from '../../src/model-questions.mjs';

const event = (id, start, end = start + 1) => ({ id, boundary: id, interval: { start, end }, process_ids: [], observation_process_ids: [], participants: {}, substrate: null, region: null, provenance: ['x'] });
const scalar = (id, subject) => ({ id, value_type: { kind: 'scalar', bounds: { minimum: 0, maximum: 10 } }, initial_value: { kind: 'scalar', value: 1 }, unit: 'u',
  update_mode: 'observed', uncertainty: { kind: 'unknown' }, support: ['s'], provenance: ['sketch: fixture'], access_scopes: [], scale: { label: id, subject_referent_id: subject } });
const values = (processId, times) => ({ id: `values.${processId}`, process_id: processId, holder: 'm', points: times.map((time) => ({ time, value: 5, tag: 'sketch' })) });
const contains = (id, source, target) => ({ id, kind: 'contains', source_event_id: source, target_event_id: target, provenance: ['x'] });
const cut = (id, parent, unit, question) => ({ id, parent_event_id: parent, question, unit, answers: [{ key: 'a', weight: 0.6 }, { key: 'b', weight: 0.4 }], provenance: ['authored'] });

export const lifeModel = () => ({ schema: 'life-sim-rust-model/v1', id: 'm', time_unit: 'year', revision: { number: 0, previous_model_hash: null, reason: 'r', provenance: ['p'] },
  processes: [], decomposition: [], dependencies: [], laws: [], initial_claims: [], value_series: [],
  meaning_model: { schema: 'life-sim-rust-meaning-model/v1', concepts: [], events: [event('world', 1800, 1900), event('ada.life', 1815, 1852)],
    referents: [{ id: 'ada', lifecycle_event_id: 'ada.life', continuity_criterion: 'one continuous human life', boundary: 'Ada Lovelace, mathematician', provenance: ['x'] }],
    event_relations: [], normalized_cuts: [] } });

export function completeLife(m) {
  for (const key of SLOW_PROCESSES) { m.processes.push(scalar(`ada.${key}`, 'ada')); m.value_series.push(values(`ada.${key}`, [1815, 1852])); }
  m.processes.push(scalar('ada.betting_debt', 'ada')); m.value_series.push(values('ada.betting_debt', [1849, 1852]));
  for (const [period, start, end] of [['early', 1815, 1843], ['late', 1843, 1852]]) {
    const parent = `ada.${period}`;
    const ev = event(parent, start, end);
    if (period === 'early') ev.process_ids = ['ada.work'];
    m.meaning_model.events.push(ev);
    m.meaning_model.event_relations.push(contains(`c.${parent}`, 'ada.life', parent));
    m.meaning_model.normalized_cuts.push(
      cut(`ada.wants.${period}`, parent, 'one unit of Ada\'s motivational attention', 'What does Ada want?'),
      cut(`ada.outlook.${period}`, parent, 'represented fulfillment outlook', 'How does Ada see her wants\' fulfilment?'),
      cut(`ada.threat.${period}`, parent, 'share of what is seen as threatened', 'What does Ada see as threatened?'),
      cut(`ada.feels.${period}`, parent, 'emotional attention', 'What does Ada feel?'));
  }
  return m;
}
