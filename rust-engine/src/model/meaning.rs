//! The optional Meaning Model layer of a model definition: a static semantic schema of concepts with their abstract
//! relations and cuts, referents, events with their relations and referent bindings, physical and encapsulation cuts,
//! realizations, normalized cuts and their temporal recompositions, context roots, importance scales, and causal
//! questions with their assessments.
//!
//! It is validated when a model compiles and never executes: processes and laws remain the physical substrate. A model
//! without the layer serializes without it, so its absence changes no hash.

use super::{ClaimAuthority, ClaimUncertainty, ProcessDefinition, ProcessType};
use crate::limits::{MAX_MODEL_IDENTIFIER_BYTES, MAX_QUERY_STRING_BYTES};
use crate::{error, finite, EngineResult};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

pub const MEANING_MODEL_SCHEMA: &str = "life-sim-rust-meaning-model/v1";
pub const MAX_MEANING_MODEL_RECORDS: usize = 2_000_000;
pub const MAX_MEANING_CUT_CHILDREN: usize = 2_048;
pub const MAX_MEANING_EVENT_PROCESSES: usize = 2_048;
pub const MAX_MEANING_REALIZATION_BINDINGS: usize = 2_048;
pub const NORMALIZED_CUT_REMAINDER_KEY: &str = "remainder";
pub const NORMALIZED_CUT_SUM_TOLERANCE: f64 = 1e-9;
pub const MAX_MEANING_EVENT_DESCRIPTION_BYTES: usize = 64 * 1024;
pub const MAX_NORMALIZED_CUT_ANSWER_MEANING_BYTES: usize = 64 * 1024;
pub const MIN_IMPORTANCE_LEVELS: usize = 2;
pub const MAX_IMPORTANCE_LEVELS: usize = 12;
/// How far a cause's reading may cross the actual outcome before its direction is refused: floating-point slack only.
pub const CAUSE_DIRECTION_TOLERANCE: f64 = 1e-9;

/// An abstract schema in the optional Meaning Model layer.
///
/// The fields intentionally admit incomplete concepts. They make the known
/// parts of the concept schema addressable without pretending that an authored
/// string is already executable behavior.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ConceptDefinition {
    pub id: String,
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default)]
    pub differentia: Vec<String>,
    #[serde(default)]
    pub boundary: Option<String>,
    #[serde(default)]
    pub state_schema: BTreeMap<String, String>,
    #[serde(default)]
    pub direction_families: Vec<String>,
    #[serde(default)]
    pub observation_methods: Vec<String>,
    pub provenance: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub withdrawn: Option<RecordWithdrawal>,
}

/// A record that a later model revision withdrew. It stays in the model as
/// history, with the reason and its replacements, so every note anchored to it
/// keeps its link; it is no longer part of the current account. The first
/// revision that carries the withdrawal is the one that made it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct RecordWithdrawal {
    pub reason: String,
    /// Records of the same kind that replace this one, if any.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub superseded_by: Vec<String>,
}

impl RecordWithdrawal {
    fn validate(&self, label: &str, own_id: &str, same_kind: &BTreeSet<&str>) -> EngineResult<()> {
        validate_text(&self.reason, &format!("{label} withdrawal reason"))?;
        if self.superseded_by.len() > MAX_MEANING_CUT_CHILDREN {
            return Err(error(format!(
                "{label} withdrawal names more than {MAX_MEANING_CUT_CHILDREN} replacements"
            )));
        }
        let mut seen = BTreeSet::new();
        for replacement in &self.superseded_by {
            if replacement == own_id
                || !same_kind.contains(replacement.as_str())
                || !seen.insert(replacement.as_str())
            {
                return Err(error(format!(
                    "{label} withdrawal names invalid replacement {replacement}; name other records of the same kind once each"
                )));
            }
        }
        Ok(())
    }
}

/// A typed edge in the abstract concept graph. For specialization, `source`
/// is the more general parent and `target` is the more specific child.
/// Conceptual decomposition is represented only by `AbstractCutDefinition`.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AbstractRelationKind {
    Specialization,
    Constrains,
    Analogy,
    Opposition,
    Other,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct AbstractRelationDefinition {
    pub id: String,
    pub source_concept_id: String,
    pub target_concept_id: String,
    pub kind: AbstractRelationKind,
    #[serde(default)]
    pub label: Option<String>,
    pub provenance: Vec<String>,
    /// A withdrawn relation stays as history; a withdrawn specialization is no longer part of the current hierarchy,
    /// so a re-carve can change its climb. Absent, it stays out of the record, so existing model hashes are unchanged.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub withdrawn: Option<RecordWithdrawal>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct AbstractCutDefinition {
    pub id: String,
    pub parent_concept_id: String,
    pub child_concept_ids: Vec<String>,
    pub lens: String,
    #[serde(default)]
    pub query: Option<String>,
    pub provenance: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub withdrawn: Option<RecordWithdrawal>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct EventInterval {
    pub start: f64,
    pub end: f64,
}

/// A stable model address for one bounded physical target. The optional
/// lifecycle event records the paper's partial `lambda_O` link; cuts remain
/// separate records so alternative lenses do not mutate or duplicate identity.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ReferentDefinition {
    pub id: String,
    pub boundary: String,
    pub continuity_criterion: String,
    #[serde(default)]
    pub interval: Option<EventInterval>,
    #[serde(default)]
    pub lifecycle_event_id: Option<String>,
    #[serde(default)]
    pub uncertainty: ClaimUncertainty,
    pub provenance: Vec<String>,
    #[serde(default)]
    pub authority: Option<ClaimAuthority>,
}

/// One typed child relation `(alpha_i, O_i, J_i, v_i, p_i)` in an
/// encapsulation cut. Relation names are an open, validated vocabulary so a
/// domain can distinguish material parts, members, regions, interfaces, and
/// other paper-compatible relations without changing the engine schema.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct EncapsulationChildDefinition {
    pub relation: String,
    pub referent_id: String,
    #[serde(default)]
    pub interval: Option<EventInterval>,
    #[serde(default)]
    pub uncertainty: ClaimUncertainty,
    pub provenance: Vec<String>,
    #[serde(default)]
    pub authority: Option<ClaimAuthority>,
}

/// A static, lens-relative opening of one referent. `residual` records the
/// unresolved `R_O` descriptively; it does not expand, aggregate, or execute.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct EncapsulationCutDefinition {
    pub id: String,
    pub parent_referent_id: String,
    pub children: Vec<EncapsulationChildDefinition>,
    pub lens: String,
    #[serde(default)]
    pub query: Option<String>,
    #[serde(default)]
    pub resolution: Option<String>,
    #[serde(default)]
    pub residual: Option<String>,
    #[serde(default)]
    pub uncertainty: ClaimUncertainty,
    pub provenance: Vec<String>,
    #[serde(default)]
    pub authority: Option<ClaimAuthority>,
}

/// A semantic event may group existing executable processes or remain a static
/// description with no process bindings. Accepted world lineage supplies history; these semantic
/// fields declare its boundary, interval, state/observation support, and legacy
/// participant/substrate/region context annotations without adding execution
/// rules. `EventReferentBinding` is the authoritative typed referential link
/// store.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct MeaningEventDefinition {
    pub id: String,
    pub boundary: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default)]
    pub interval: Option<EventInterval>,
    #[serde(default)]
    pub process_ids: Vec<String>,
    #[serde(default)]
    pub observation_process_ids: Vec<String>,
    #[serde(default)]
    pub participants: BTreeMap<String, String>,
    #[serde(default)]
    pub substrate: Option<String>,
    #[serde(default)]
    pub region: Option<String>,
    pub provenance: Vec<String>,
    /// Levels of processes held over this event's interval: a mean, a total, or a value or state that holds
    /// throughout. Model data, not used by execution. Left out of the encoding when empty, so a model without levels
    /// keeps its hash.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub levels: Vec<EventLevel>,
}

/// How a level reads its event's interval.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LevelKind {
    /// A rate or a reading averaged over the interval.
    Mean,
    /// A count or an amount accrued over the interval.
    Total,
    /// A value or state that holds at every time in the interval.
    Throughout,
}

/// One holder's reading of one process over the interval of the event that carries it. Its value, state, band, tag
/// and note follow the rules of a value series point.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct EventLevel {
    pub process_id: String,
    pub holder: String,
    pub level: LevelKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lower: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub upper: Option<f64>,
    pub tag: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

/// The semantic direction of one authored event-to-event relation. `contains`
/// gives unweighted parent-to-child process topology; `about` is reference
/// without participation, state change or causation, as from a reading Event to
/// the record it reads; the other built-in kinds describe causal world
/// structure. None schedules either event or adds an executable law to the
/// physical process substrate.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EventRelationKind {
    Contains,
    Causes,
    Enables,
    Prevents,
    Constrains,
    /// The target event is the continuation a direction Cut on the source event
    /// realized; `forecast_answer` names the Cut and its answer slot.
    RealizesForecast,
    /// The source event is about the target: a reading, an assessment or a note-like Event that refers to the target
    /// without taking part in it. It carries no causal meaning and no context.
    About,
    Other,
}

/// The direction Cut answer slot a `realizes_forecast` relation realizes,
/// including the reserved remainder key when a new continuation was modeled.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct ForecastAnswerReference {
    pub cut_id: String,
    pub answer_key: String,
}

/// One uncertainty- and provenance-bearing claim about how two declared
/// semantic events are related. Multiple records may connect the same event
/// pair so distinct authored claims do not lose their authority or evidence
/// history. `description` is optional for the built-in kinds and names the
/// semantics of `other`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct EventRelationDefinition {
    pub id: String,
    pub source_event_id: String,
    pub target_event_id: String,
    pub kind: EventRelationKind,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub uncertainty: ClaimUncertainty,
    pub provenance: Vec<String>,
    #[serde(default)]
    pub authority: Option<ClaimAuthority>,
    /// Required for, and only valid with, `realizes_forecast`. Omitted from
    /// serialization when absent so existing model hashes are unchanged.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub forecast_answer: Option<ForecastAnswerReference>,
}

/// Selects the paper's `E`: either a semantic event-process grouping or one
/// executable state-bearing process directly.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum EventReferentBindingTarget {
    Event { event_id: String },
    Process { process_id: String },
}

/// The authoritative static `(E, eta, O, tau, I, p)` bridge between an event
/// or state-bearing process and a referent. `role` is `eta`; `binding_type` is
/// the independently typed `tau`. Neither field schedules or otherwise changes
/// event execution.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct EventReferentBinding {
    pub id: String,
    pub target: EventReferentBindingTarget,
    pub role: String,
    pub referent_id: String,
    pub binding_type: String,
    #[serde(default)]
    pub interval: Option<EventInterval>,
    #[serde(default)]
    pub uncertainty: ClaimUncertainty,
    pub provenance: Vec<String>,
    #[serde(default)]
    pub authority: Option<ClaimAuthority>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PhysicalCutKind {
    Parallel,
    Sequential,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct PhysicalCutDefinition {
    pub id: String,
    pub parent_event_id: String,
    /// Order is semantically significant for sequential cuts. Parallel child
    /// ids are canonicalized before hashing.
    pub child_event_ids: Vec<String>,
    pub kind: PhysicalCutKind,
    pub lens: String,
    #[serde(default)]
    pub query: Option<String>,
    pub provenance: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RealizationPurpose {
    Define,
    Describe,
}

/// A typed, uncertainty-bearing bridge from one abstract concept to a tuple of
/// physical events and/or referents. `roles` retains the original event-role
/// JSON contract; `referent_roles` adds the referential half of the physical
/// model without conflating the two namespaces.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct RealizationRecord {
    pub id: String,
    pub concept_id: String,
    pub purpose: RealizationPurpose,
    #[serde(default)]
    pub abstract_cut_id: Option<String>,
    #[serde(default)]
    pub physical_cut_id: Option<String>,
    #[serde(default)]
    pub roles: BTreeMap<String, String>,
    #[serde(default)]
    pub referent_roles: BTreeMap<String, String>,
    /// Roles that name processes (Event-processes in the grammar), such as each component process of a decomposition
    /// paired with its component Concept. Left out when empty, so a model without it keeps its hash.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub process_roles: BTreeMap<String, String>,
    #[serde(default)]
    pub parameters: BTreeMap<String, serde_json::Value>,
    pub degree: f64,
    #[serde(default)]
    pub uncertainty: ClaimUncertainty,
    pub provenance: Vec<String>,
    pub viewpoint: String,
    #[serde(default)]
    pub authority: Option<ClaimAuthority>,
}

/// Controls whether declared semantic events are merely audited or must be
/// accounted for by the abstract plane. Coverage is derived wherever possible:
/// authors declare unresolved exceptions, not redundant event-to-concept links.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SemanticCoverageMode {
    Report,
    Strict,
}

/// An explicit, provenance-bearing acknowledgement that the current semantic
/// articulation does not yet assign a concept to one declared event. A later
/// immutable revision may retain this record while adding a realization that
/// supersedes it in the derived coverage classification.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct UnresolvedSemanticEvent {
    pub event_id: String,
    pub reason: String,
    pub provenance: Vec<String>,
}

/// Optional audit/enforcement policy for declared semantic events. Direct
/// coverage comes from nonzero-degree realization roles. Inherited coverage
/// comes only from the parent and children of a physical cut explicitly named
/// by such a realization; unrelated and nested cuts are not traversed.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct SemanticCoverageDefinition {
    pub mode: SemanticCoverageMode,
    #[serde(default)]
    pub unresolved_events: Vec<UnresolvedSemanticEvent>,
}

/// One answer's share of a Cut's declared unit. Keys are stable within the Cut;
/// `remainder` is reserved and must be present even when its weight is zero.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct NormalizedCutAnswer {
    pub key: String,
    pub weight: f64,
    /// The answer definition in this revision, including what the remainder covers.
    /// Legacy records may lack it; absence does not imply a definition from the key.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub meaning: Option<String>,
    /// The record the answer stands for, when it is one: the Event a cause Cut names, the Thing a contribution Cut
    /// names, or a process. Omitted when absent, so existing model hashes are unchanged.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub refers_to: Option<CutAnswerReference>,
}

/// The record a Cut answer stands for. The remainder never refers to one, and no record is named by two answers of
/// one Cut, whose shares would then count it twice.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CutAnswerReference {
    Event { event_id: String },
    Referent { referent_id: String },
    Process { process_id: String },
}

/// An exact local component address within this immutable model revision.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct NormalizedCutCondition {
    pub cut_id: String,
    pub answer_key: String,
}

/// Static, question-relative allocation. Validation checks its accounting and
/// references; temporal mixtures require an explicit separate contract. Neither
/// check establishes answer exclusivity, calibration, or empirical validity.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct NormalizedCutDefinition {
    pub id: String,
    pub parent_event_id: String,
    pub question: String,
    pub unit: String,
    pub answers: Vec<NormalizedCutAnswer>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conditioning: Option<NormalizedCutCondition>,
    pub provenance: Vec<String>,
    /// A withdrawn Cut keeps its weights as history; it is not a current allocation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub withdrawn: Option<RecordWithdrawal>,
}

/// An explicitly declared projection from a child Cut's answers to its parent.
/// Mapping all child answers, including zero-weight answers, preserves support.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum TemporalCutProjection {
    Identity,
    AnswerMap { answers: BTreeMap<String, String> },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct TemporalCutRecompositionChild {
    pub cut_id: String,
    pub projection: TemporalCutProjection,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TemporalCutCoverage {
    Complete,
    Partial,
}

/// Bounded static duration mixture over disjoint child Event intervals. The
/// parent Cut supplies the committed vector; partial coverage only establishes
/// residual feasibility and never invents an unobserved composition.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct TemporalCutRecompositionDefinition {
    pub parent_cut_id: String,
    pub children: Vec<TemporalCutRecompositionChild>,
    pub coverage: TemporalCutCoverage,
    pub provenance: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MeaningContextRootKind {
    AcceptedWorld,
    Inner,
    Understanding,
    Document,
    Candidate,
}

/// Opt-in authority context on an existing Event. In a model declaring roots,
/// Contains edges alone carry context, and traversal stops at the nearest root.
/// This does not implement evidence disclosure or story-time access cutoffs.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct MeaningContextRootDefinition {
    pub event_id: String,
    pub kind: MeaningContextRootKind,
    pub provenance: Vec<String>,
}

/// One level of an importance scale: its key, and the anchor that says what an
/// Event must be, for the scale's audience, to stand at this level.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct ImportanceLevelDefinition {
    pub key: String,
    pub anchor: String,
}

/// How much Events matter to one audience, as levels ordered from the most
/// important down, each with its anchor. The audience is whoever the judgment
/// is for: the inhabitants of a world, or those of them who follow one
/// category, which `concept_id` may name. Importance is its own judgment: not
/// containment, not a Cut's shares and not a process value. It chooses what a
/// reader is shown, never what happens.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct ImportanceScaleDefinition {
    pub id: String,
    pub audience: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub concept_id: Option<String>,
    pub levels: Vec<ImportanceLevelDefinition>,
    pub provenance: Vec<String>,
}

/// One holder's judgment of how much one Event matters on one scale: a level of
/// that scale. A holder has one judgment per Event and scale; a reassessment
/// replaces it, and the revision history keeps the earlier one.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct EventImportanceDefinition {
    pub id: String,
    pub event_id: String,
    pub scale_id: String,
    pub level: String,
    pub holder: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub provenance: Vec<String>,
}

/// How a why-question reads its outcome, and so the difference each cause made to it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CauseMeasure {
    /// The probability that the outcome, rather than its contrast, comes about: from 0 to 1.
    Probability,
    /// An amount of the outcome in its own unit, such as years of life expectancy gained, pounds, or points on a
    /// process's declared scale; `process_id` names that process when there is one.
    Amount {
        unit: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        process_id: Option<String>,
    },
}

/// One holder's why-question about one outcome: why the outcome came about rather than its contrast, the
/// alternative it is set against. A different contrast picks out different causes, so each contrast is its own
/// question. `actual` reads the outcome on the measure as it was, given everything that led up to it; each cause's
/// assessment reads it on the same measure without that cause, so the differences can be compared and ranked. A
/// holder asks one question per outcome, contrast and measure.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct CauseQuestionDefinition {
    pub id: String,
    pub outcome_event_id: String,
    pub contrast: String,
    pub measure: CauseMeasure,
    pub actual: f64,
    pub holder: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evidence_cutoff: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub provenance: Vec<String>,
}

/// The part a cause played in its outcome.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum CauseRole {
    /// Made the outcome possible: a condition it needed.
    Enabling,
    /// Set the outcome off, or decided when it came.
    Trigger,
    /// Kept the outcome going once it had begun.
    Sustaining,
    /// Made an attempt work rather than fail.
    SuccessCondition,
    /// Stood in the outcome's way.
    Hindering,
}

impl CauseRole {
    fn name(self) -> &'static str {
        match self {
            CauseRole::Enabling => "enabling",
            CauseRole::Trigger => "trigger",
            CauseRole::Sustaining => "sustaining",
            CauseRole::SuccessCondition => "success_condition",
            CauseRole::Hindering => "hindering",
        }
    }
}

/// The least and the most a guessed reading could honestly be.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct CauseValueBand {
    pub lower: f64,
    pub upper: f64,
}

/// One cause of a why-question's outcome, read on the question's measure: the outcome as it would have been without
/// the cause, everything else as it actually was. The cause is a causal relation (causes, enables, prevents or
/// constrains) ending at the question's outcome. Without a cause that brings the outcome about (causes, enables),
/// the outcome reads no more than the actual one; without one that stands in its way (prevents, constrains), no
/// less. The difference is the gap between the two readings. Differences do not sum, because causes act together.
/// `removed_with` names other causal relations of the same outcome, of the same direction, removed together with
/// this one: for an outcome that several causes would each have brought about alone, where removing any one of them
/// changes nothing. One assessment per question, relation and set removed with it; a reassessment replaces it, and
/// the revision history keeps the earlier one.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct CauseAssessmentDefinition {
    pub id: String,
    pub question_id: String,
    pub relation_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<CauseRole>,
    pub without: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub without_band: Option<CauseValueBand>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub removed_with: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub provenance: Vec<String>,
}

/// Optional static semantic layer over the executable Life Simulation kernel.
/// Its collections default independently so producers can author either plane
/// incrementally while the entire layer remains an explicit opt-in.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct MeaningModelDefinition {
    pub schema: String,
    #[serde(default)]
    pub concepts: Vec<ConceptDefinition>,
    #[serde(default)]
    pub abstract_relations: Vec<AbstractRelationDefinition>,
    #[serde(default)]
    pub abstract_cuts: Vec<AbstractCutDefinition>,
    #[serde(default)]
    pub referents: Vec<ReferentDefinition>,
    #[serde(default)]
    pub encapsulation_cuts: Vec<EncapsulationCutDefinition>,
    #[serde(default)]
    pub events: Vec<MeaningEventDefinition>,
    /// Empty relations are omitted so a model authored before this optional
    /// collection was introduced retains its exact canonical JSON and hash.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub event_relations: Vec<EventRelationDefinition>,
    #[serde(default)]
    pub event_referent_bindings: Vec<EventReferentBinding>,
    #[serde(default)]
    pub physical_cuts: Vec<PhysicalCutDefinition>,
    #[serde(default)]
    pub realizations: Vec<RealizationRecord>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub semantic_coverage: Option<SemanticCoverageDefinition>,
    /// Omission preserves pre-extension canonical JSON and model hashes.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub normalized_cuts: Vec<NormalizedCutDefinition>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub temporal_cut_recompositions: Vec<TemporalCutRecompositionDefinition>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub context_roots: Vec<MeaningContextRootDefinition>,
    /// Omission preserves pre-extension canonical JSON and model hashes.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub importance_scales: Vec<ImportanceScaleDefinition>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub event_importance: Vec<EventImportanceDefinition>,
    /// Omission preserves pre-extension canonical JSON and model hashes.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cause_questions: Vec<CauseQuestionDefinition>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cause_assessments: Vec<CauseAssessmentDefinition>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SemanticCoverageSummary {
    pub mode: SemanticCoverageMode,
    pub event_count: usize,
    pub direct_count: usize,
    pub direct_event_ids: Vec<String>,
    pub inherited_count: usize,
    pub inherited_event_ids: Vec<String>,
    pub unresolved_count: usize,
    pub unresolved_event_ids: Vec<String>,
    pub orphaned_count: usize,
    pub orphaned_event_ids: Vec<String>,
    pub semantically_resolved_count: usize,
    pub semantically_accounted_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct MeaningModelSummary {
    pub schema: &'static str,
    pub concept_count: usize,
    pub concept_ids: Vec<String>,
    pub abstract_relation_count: usize,
    pub abstract_relation_ids: Vec<String>,
    pub abstract_cut_count: usize,
    pub abstract_cut_ids: Vec<String>,
    pub referent_count: usize,
    pub referent_ids: Vec<String>,
    pub encapsulation_cut_count: usize,
    pub encapsulation_cut_ids: Vec<String>,
    pub event_count: usize,
    pub event_ids: Vec<String>,
    pub event_relation_count: usize,
    pub event_relation_ids: Vec<String>,
    pub event_referent_binding_count: usize,
    pub event_referent_binding_ids: Vec<String>,
    pub physical_cut_count: usize,
    pub physical_cut_ids: Vec<String>,
    pub realization_count: usize,
    pub realization_ids: Vec<String>,
    pub normalized_cut_count: usize,
    pub normalized_cut_ids: Vec<String>,
    pub temporal_cut_recomposition_count: usize,
    pub temporal_cut_recomposition_parent_cut_ids: Vec<String>,
    pub context_root_count: usize,
    pub context_root_event_ids: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub semantic_coverage: Option<SemanticCoverageSummary>,
}

#[derive(Debug, Default)]
struct SemanticCoverageClassification {
    direct: BTreeSet<String>,
    inherited: BTreeSet<String>,
    unresolved: BTreeSet<String>,
    orphaned: BTreeSet<String>,
}

fn classify_semantic_coverage(
    meaning_model: &MeaningModelDefinition,
) -> SemanticCoverageClassification {
    let all_events = meaning_model
        .events
        .iter()
        .map(|event| event.id.clone())
        .collect::<BTreeSet<_>>();
    let physical_cuts = meaning_model
        .physical_cuts
        .iter()
        .map(|cut| (cut.id.as_str(), cut))
        .collect::<BTreeMap<_, _>>();
    let mut direct = BTreeSet::new();
    let mut cut_members = BTreeSet::new();
    // Coverage describes the current account: a realization of a withdrawn concept is history and covers nothing.
    let withdrawn_concepts = meaning_model
        .concepts
        .iter()
        .filter(|concept| concept.withdrawn.is_some())
        .map(|concept| concept.id.as_str())
        .collect::<BTreeSet<_>>();

    for realization in &meaning_model.realizations {
        if realization.degree <= 0.0 || withdrawn_concepts.contains(realization.concept_id.as_str())
        {
            continue;
        }
        direct.extend(realization.roles.values().cloned());
        if let Some(cut_id) = realization.physical_cut_id.as_deref() {
            if let Some(cut) = physical_cuts.get(cut_id) {
                cut_members.insert(cut.parent_event_id.clone());
                cut_members.extend(cut.child_event_ids.iter().cloned());
            }
        }
    }

    direct.retain(|event_id| all_events.contains(event_id));
    cut_members.retain(|event_id| all_events.contains(event_id));
    let inherited = cut_members
        .difference(&direct)
        .cloned()
        .collect::<BTreeSet<_>>();
    let declared_unresolved = meaning_model
        .semantic_coverage
        .as_ref()
        .into_iter()
        .flat_map(|coverage| coverage.unresolved_events.iter())
        .map(|record| record.event_id.clone())
        .collect::<BTreeSet<_>>();
    let unresolved = declared_unresolved
        .difference(&direct)
        .filter(|event_id| !inherited.contains(*event_id))
        .cloned()
        .collect::<BTreeSet<_>>();
    let accounted = direct
        .union(&inherited)
        .cloned()
        .collect::<BTreeSet<_>>()
        .union(&unresolved)
        .cloned()
        .collect::<BTreeSet<_>>();
    let orphaned = all_events
        .difference(&accounted)
        .cloned()
        .collect::<BTreeSet<_>>();

    SemanticCoverageClassification {
        direct,
        inherited,
        unresolved,
        orphaned,
    }
}

impl MeaningModelDefinition {
    pub fn summary(&self) -> MeaningModelSummary {
        let semantic_coverage = self.semantic_coverage.as_ref().map(|coverage| {
            let classification = classify_semantic_coverage(self);
            let semantically_resolved_count = classification
                .direct
                .len()
                .saturating_add(classification.inherited.len());
            let semantically_accounted_count =
                semantically_resolved_count.saturating_add(classification.unresolved.len());
            SemanticCoverageSummary {
                mode: coverage.mode,
                event_count: self.events.len(),
                direct_count: classification.direct.len(),
                direct_event_ids: classification.direct.into_iter().collect(),
                inherited_count: classification.inherited.len(),
                inherited_event_ids: classification.inherited.into_iter().collect(),
                unresolved_count: classification.unresolved.len(),
                unresolved_event_ids: classification.unresolved.into_iter().collect(),
                orphaned_count: classification.orphaned.len(),
                orphaned_event_ids: classification.orphaned.into_iter().collect(),
                semantically_resolved_count,
                semantically_accounted_count,
            }
        });
        MeaningModelSummary {
            schema: MEANING_MODEL_SCHEMA,
            concept_count: self.concepts.len(),
            concept_ids: self.concepts.iter().map(|item| item.id.clone()).collect(),
            abstract_relation_count: self.abstract_relations.len(),
            abstract_relation_ids: self
                .abstract_relations
                .iter()
                .map(|item| item.id.clone())
                .collect(),
            abstract_cut_count: self.abstract_cuts.len(),
            abstract_cut_ids: self
                .abstract_cuts
                .iter()
                .map(|item| item.id.clone())
                .collect(),
            referent_count: self.referents.len(),
            referent_ids: self.referents.iter().map(|item| item.id.clone()).collect(),
            encapsulation_cut_count: self.encapsulation_cuts.len(),
            encapsulation_cut_ids: self
                .encapsulation_cuts
                .iter()
                .map(|item| item.id.clone())
                .collect(),
            event_count: self.events.len(),
            event_ids: self.events.iter().map(|item| item.id.clone()).collect(),
            event_relation_count: self.event_relations.len(),
            event_relation_ids: self
                .event_relations
                .iter()
                .map(|item| item.id.clone())
                .collect(),
            event_referent_binding_count: self.event_referent_bindings.len(),
            event_referent_binding_ids: self
                .event_referent_bindings
                .iter()
                .map(|item| item.id.clone())
                .collect(),
            physical_cut_count: self.physical_cuts.len(),
            physical_cut_ids: self
                .physical_cuts
                .iter()
                .map(|item| item.id.clone())
                .collect(),
            realization_count: self.realizations.len(),
            realization_ids: self
                .realizations
                .iter()
                .map(|item| item.id.clone())
                .collect(),
            normalized_cut_count: self.normalized_cuts.len(),
            normalized_cut_ids: self
                .normalized_cuts
                .iter()
                .map(|item| item.id.clone())
                .collect(),
            temporal_cut_recomposition_count: self.temporal_cut_recompositions.len(),
            temporal_cut_recomposition_parent_cut_ids: self
                .temporal_cut_recompositions
                .iter()
                .map(|item| item.parent_cut_id.clone())
                .collect(),
            context_root_count: self.context_roots.len(),
            context_root_event_ids: self
                .context_roots
                .iter()
                .map(|item| item.event_id.clone())
                .collect(),
            semantic_coverage,
        }
    }
}

pub(super) fn normalize_meaning_model(meaning_model: &mut MeaningModelDefinition) {
    meaning_model.concepts.sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .abstract_relations
        .sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model.abstract_cuts.sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model.referents.sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .encapsulation_cuts
        .sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model.events.sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .event_relations
        .sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .event_referent_bindings
        .sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model.physical_cuts.sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model.realizations.sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .normalized_cuts
        .sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .temporal_cut_recompositions
        .sort_by(|a, b| a.parent_cut_id.cmp(&b.parent_cut_id));
    for contract in &mut meaning_model.temporal_cut_recompositions {
        contract.children.sort_by(|a, b| a.cut_id.cmp(&b.cut_id));
    }
    meaning_model
        .context_roots
        .sort_by(|a, b| a.event_id.cmp(&b.event_id));
    // A scale's levels keep their order: the most important comes first.
    meaning_model
        .importance_scales
        .sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .event_importance
        .sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .cause_questions
        .sort_by(|a, b| a.id.cmp(&b.id));
    meaning_model
        .cause_assessments
        .sort_by(|a, b| a.id.cmp(&b.id));
    for assessment in &mut meaning_model.cause_assessments {
        assessment.removed_with.sort();
    }
    for cut in &mut meaning_model.normalized_cuts {
        cut.answers.sort_by(|a, b| a.key.cmp(&b.key));
        for answer in &mut cut.answers {
            if answer.weight == 0.0 {
                answer.weight = 0.0; // Canonicalize signed zero without changing any allocation.
            }
        }
    }
    if let Some(coverage) = &mut meaning_model.semantic_coverage {
        coverage
            .unresolved_events
            .sort_by(|a, b| a.event_id.cmp(&b.event_id));
    }
    for cut in &mut meaning_model.abstract_cuts {
        cut.child_concept_ids.sort();
    }
    for cut in &mut meaning_model.encapsulation_cuts {
        cut.children.sort_by(|a, b| {
            a.referent_id
                .cmp(&b.referent_id)
                .then_with(|| a.relation.cmp(&b.relation))
                .then_with(|| match (&a.interval, &b.interval) {
                    (None, None) => std::cmp::Ordering::Equal,
                    (None, Some(_)) => std::cmp::Ordering::Less,
                    (Some(_), None) => std::cmp::Ordering::Greater,
                    (Some(left), Some(right)) => left
                        .start
                        .total_cmp(&right.start)
                        .then_with(|| left.end.total_cmp(&right.end)),
                })
        });
    }
    for event in &mut meaning_model.events {
        event.process_ids.sort();
        event.observation_process_ids.sort();
        // A process and holder have one level on an event, so this order is total and the hash ignores input order.
        event.levels.sort_by(|a, b| {
            a.process_id
                .cmp(&b.process_id)
                .then_with(|| a.holder.cmp(&b.holder))
        });
    }
    for cut in &mut meaning_model.physical_cuts {
        if cut.kind == PhysicalCutKind::Parallel {
            cut.child_event_ids.sort();
        }
    }
}

fn validate_identifier(value: &str, label: &str) -> EngineResult<()> {
    if value.trim().is_empty() || value.len() > MAX_MODEL_IDENTIFIER_BYTES {
        return Err(error(format!("{label} must be nonempty and bounded")));
    }
    Ok(())
}

fn validate_text(value: &str, label: &str) -> EngineResult<()> {
    if value.trim().is_empty() || value.len() > MAX_QUERY_STRING_BYTES {
        return Err(error(format!("{label} must be nonempty and bounded")));
    }
    Ok(())
}

fn validate_optional_text(value: Option<&str>, label: &str) -> EngineResult<()> {
    if let Some(value) = value {
        validate_text(value, label)?;
    }
    Ok(())
}

fn validate_text_set(values: &[String], label: &str) -> EngineResult<()> {
    let mut unique = BTreeSet::new();
    for value in values {
        validate_text(value, label)?;
        if !unique.insert(value.as_str()) {
            return Err(error(format!("{label} values must be unique")));
        }
    }
    Ok(())
}

fn validate_provenance(values: &[String], label: &str) -> EngineResult<()> {
    if values.is_empty() {
        return Err(error(format!("{label} requires nonempty provenance")));
    }
    for value in values {
        validate_text(value, &format!("{label} provenance"))?;
    }
    Ok(())
}

fn validate_interval(interval: &EventInterval, label: &str) -> EngineResult<()> {
    finite(interval.start, &format!("{label} start"))?;
    finite(interval.end, &format!("{label} end"))?;
    if interval.end < interval.start {
        return Err(error(format!("{label} end precedes start")));
    }
    Ok(())
}

/// An event's levels: it has an interval that ends after it starts, each level reads a process the model has, by
/// the rules of a value series point, a process with defined states holds its state throughout, and a process and
/// holder have at most one level on one event.
fn validate_event_levels(
    event: &MeaningEventDefinition,
    processes: &BTreeMap<String, ProcessDefinition>,
) -> EngineResult<()> {
    if event.levels.is_empty() {
        return Ok(());
    }
    if event.levels.len() > MAX_MEANING_EVENT_PROCESSES {
        return Err(error(format!(
            "event {} levels exceed {MAX_MEANING_EVENT_PROCESSES}",
            event.id
        )));
    }
    if !event
        .interval
        .as_ref()
        .is_some_and(|interval| interval.end > interval.start)
    {
        return Err(error(format!(
            "event {} has levels, so it needs an interval that ends after it starts",
            event.id
        )));
    }
    let mut owners = BTreeSet::new();
    for level in &event.levels {
        let at = format!(
            "event {} level of {} by {}",
            event.id, level.process_id, level.holder
        );
        validate_identifier(&level.process_id, &format!("{at}: process id"))?;
        validate_identifier(&level.holder, &format!("{at}: holder"))?;
        let process = processes
            .get(&level.process_id)
            .ok_or_else(|| error(format!("{at}: names unknown process")))?;
        if matches!(
            process.value_type,
            ProcessType::Category { .. } | ProcessType::Regime { .. }
        ) && level.level != LevelKind::Throughout
        {
            return Err(error(format!(
                "{at}: a process with defined states holds a state throughout; mean and total need a number"
            )));
        }
        super::compile::validate_point_reading(
            process,
            super::compile::PointReading {
                value: level.value,
                state: level.state.as_ref(),
                lower: level.lower,
                upper: level.upper,
                tag: &level.tag,
                note: level.note.as_ref(),
            },
            level.level != LevelKind::Total,
            &at,
        )?;
        if !owners.insert((level.process_id.as_str(), level.holder.as_str())) {
            return Err(error(format!(
                "{at}: one event holds at most one level for a process and holder"
            )));
        }
    }
    Ok(())
}

fn interval_contains(container: &EventInterval, scoped: &EventInterval) -> bool {
    container.start <= scoped.start && scoped.end <= container.end
}

fn intervals_overlap(left: &EventInterval, right: &EventInterval) -> bool {
    left.start <= right.end && right.start <= left.end
}

fn validate_authority(authority: Option<&ClaimAuthority>, label: &str) -> EngineResult<()> {
    if let Some(authority) = authority {
        validate_text(&authority.source, &format!("{label} source"))?;
        finite(authority.weight, &format!("{label} weight"))?;
        if !(0.0..=1.0).contains(&authority.weight) {
            return Err(error(format!("{label} weight must be in [0,1]")));
        }
    }
    Ok(())
}

fn validate_dag<'a>(
    nodes: &BTreeSet<&'a str>,
    edges: &[(&'a str, &'a str)],
    label: &str,
) -> EngineResult<()> {
    crate::ensure_acyclic(nodes.iter().copied(), edges.iter().copied(), label)
}

fn validate_event_contexts<'a>(
    meaning_model: &'a MeaningModelDefinition,
    events: &BTreeMap<&'a str, &'a MeaningEventDefinition>,
) -> EngineResult<BTreeMap<&'a str, &'a str>> {
    if meaning_model.context_roots.is_empty() {
        return Ok(BTreeMap::new());
    }
    let mut roots = BTreeSet::new();
    for root in &meaning_model.context_roots {
        validate_identifier(&root.event_id, "context root event id")?;
        if !events.contains_key(root.event_id.as_str()) {
            return Err(error(format!(
                "context root names unknown event {}",
                root.event_id
            )));
        }
        if !roots.insert(root.event_id.as_str()) {
            return Err(error(format!(
                "duplicate context root event {}",
                root.event_id
            )));
        }
        validate_provenance(&root.provenance, &format!("context root {}", root.event_id))?;
    }

    let mut parents: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    let mut children: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    let mut edges = Vec::new();
    let nodes: BTreeSet<&str> = events.keys().copied().collect();
    let mut indegree: BTreeMap<&str, usize> = nodes.iter().map(|node| (*node, 0)).collect();
    for relation in &meaning_model.event_relations {
        if relation.kind != EventRelationKind::Contains {
            continue;
        }
        let parent = relation.source_event_id.as_str();
        let child = relation.target_event_id.as_str();
        // Event-relation endpoint existence is checked before this function.
        if let (Some(parent_interval), Some(child_interval)) =
            (&events[parent].interval, &events[child].interval)
        {
            if !interval_contains(parent_interval, child_interval) {
                return Err(error(format!(
                    "contains relation {} child interval exceeds parent event interval",
                    relation.id
                )));
            }
        }
        parents.entry(child).or_default().push(parent);
        children.entry(parent).or_default().push(child);
        *indegree.get_mut(child).expect("validated event endpoint") += 1;
        edges.push((parent, child));
    }
    // Root declarations stop context lookup, but may not hide containment cycles.
    validate_dag(&nodes, &edges, "context containment graph")?;
    // Contexts propagate in Kahn order, lowest id first. The order decides which
    // event an ancestry error names, so it stays rather than a library sort.
    let mut ready: VecDeque<&str> = indegree
        .iter()
        .filter_map(|(node, degree)| (*degree == 0).then_some(*node))
        .collect();
    let mut contexts = BTreeMap::new();
    while let Some(event_id) = ready.pop_front() {
        let context = if roots.contains(event_id) {
            event_id
        } else {
            let event_parents = parents.get(event_id).ok_or_else(|| {
                error(format!(
                    "event {event_id} has an ancestry path without a declared context root"
                ))
            })?;
            let context = contexts[event_parents[0]];
            if event_parents
                .iter()
                .any(|parent| contexts[parent] != context)
            {
                return Err(error(format!(
                    "event {event_id} has conflicting nearest context roots"
                )));
            }
            context
        };
        contexts.insert(event_id, context);
        if let Some(event_children) = children.get(event_id) {
            for child in event_children {
                let degree = indegree.get_mut(child).expect("validated event endpoint");
                *degree -= 1;
                if *degree == 0 {
                    ready.push_back(child);
                }
            }
        }
    }
    Ok(contexts)
}

fn validate_normalized_cuts<'a>(
    meaning_model: &'a MeaningModelDefinition,
    event_ids: &BTreeSet<&'a str>,
    event_contexts: &BTreeMap<&'a str, &'a str>,
) -> EngineResult<()> {
    let mut cuts = BTreeMap::new();
    for cut in &meaning_model.normalized_cuts {
        validate_identifier(&cut.id, "normalized cut id")?;
        if cuts.insert(cut.id.as_str(), cut).is_some() {
            return Err(error(format!("duplicate normalized cut id {}", cut.id)));
        }
        validate_identifier(
            &cut.parent_event_id,
            &format!("normalized cut {} parent event id", cut.id),
        )?;
        if !event_ids.contains(cut.parent_event_id.as_str()) {
            return Err(error(format!(
                "normalized cut {} names unknown parent event {}",
                cut.id, cut.parent_event_id
            )));
        }
        validate_text(
            &cut.question,
            &format!("normalized cut {} question", cut.id),
        )?;
        validate_text(&cut.unit, &format!("normalized cut {} unit", cut.id))?;
        validate_provenance(&cut.provenance, &format!("normalized cut {}", cut.id))?;
        if cut.answers.is_empty() || cut.answers.len() > MAX_MEANING_CUT_CHILDREN {
            return Err(error(format!(
                "normalized cut {} requires 1..={MAX_MEANING_CUT_CHILDREN} answers including remainder", cut.id
            )));
        }
        let mut keys = BTreeSet::new();
        let mut total = 0.0;
        for answer in &cut.answers {
            validate_identifier(
                &answer.key,
                &format!("normalized cut {} answer key", cut.id),
            )?;
            if let Some(meaning) = &answer.meaning {
                if meaning.trim().is_empty()
                    || meaning.len() > MAX_NORMALIZED_CUT_ANSWER_MEANING_BYTES
                {
                    return Err(error(format!(
                        "normalized cut {} answer {} meaning must be nonempty and at most {MAX_NORMALIZED_CUT_ANSWER_MEANING_BYTES} bytes",
                        cut.id, answer.key
                    )));
                }
            }
            if !keys.insert(answer.key.as_str()) {
                return Err(error(format!(
                    "normalized cut {} has duplicate answer key {}",
                    cut.id, answer.key
                )));
            }
            finite(
                answer.weight,
                &format!("normalized cut {} answer {} weight", cut.id, answer.key),
            )?;
            if answer.weight < 0.0 {
                return Err(error(format!(
                    "normalized cut {} answer {} weight must be nonnegative",
                    cut.id, answer.key
                )));
            }
            total += answer.weight;
        }
        if !keys.contains(NORMALIZED_CUT_REMAINDER_KEY) {
            return Err(error(format!(
                "normalized cut {} requires explicit remainder answer",
                cut.id
            )));
        }
        if !total.is_finite() || (total - 1.0).abs() > NORMALIZED_CUT_SUM_TOLERANCE {
            return Err(error(format!(
                "normalized cut {} weights must sum to one within {NORMALIZED_CUT_SUM_TOLERANCE}; got {total}", cut.id
            )));
        }
    }
    let cut_ids: BTreeSet<&str> = cuts.keys().copied().collect();
    for cut in &meaning_model.normalized_cuts {
        if let Some(withdrawal) = &cut.withdrawn {
            withdrawal.validate(&format!("normalized cut {}", cut.id), &cut.id, &cut_ids)?;
        }
    }
    let mut edges = Vec::new();
    for cut in &meaning_model.normalized_cuts {
        if let Some(condition) = &cut.conditioning {
            validate_identifier(
                &condition.cut_id,
                &format!("normalized cut {} conditioning cut id", cut.id),
            )?;
            validate_identifier(
                &condition.answer_key,
                &format!("normalized cut {} conditioning answer key", cut.id),
            )?;
            let enclosing = cuts.get(condition.cut_id.as_str()).ok_or_else(|| {
                error(format!(
                    "normalized cut {} conditions on unknown cut {}",
                    cut.id, condition.cut_id
                ))
            })?;
            if !enclosing
                .answers
                .iter()
                .any(|answer| answer.key == condition.answer_key)
            {
                return Err(error(format!(
                    "normalized cut {} conditions on unknown answer {} in cut {}",
                    cut.id, condition.answer_key, condition.cut_id
                )));
            }
            if cut.withdrawn.is_none() && enclosing.withdrawn.is_some() {
                return Err(error(format!(
                    "normalized cut {} conditions on withdrawn cut {}; withdraw it too or condition it on a current Cut",
                    cut.id, condition.cut_id
                )));
            }
            if !event_contexts.is_empty()
                && event_contexts[cut.parent_event_id.as_str()]
                    != event_contexts[enclosing.parent_event_id.as_str()]
            {
                return Err(error(format!(
                    "normalized cut {} conditioning crosses context roots",
                    cut.id
                )));
            }
            edges.push((enclosing.id.as_str(), cut.id.as_str()));
        }
    }
    let nodes = cuts.keys().copied().collect();
    validate_dag(&nodes, &edges, "normalized cut conditioning graph")
}

fn validate_temporal_cut_recompositions<'a>(
    meaning_model: &'a MeaningModelDefinition,
    events: &BTreeMap<&'a str, &'a MeaningEventDefinition>,
    event_contexts: &BTreeMap<&'a str, &'a str>,
) -> EngineResult<()> {
    if meaning_model.temporal_cut_recompositions.is_empty() {
        return Ok(());
    }
    // Local Cut accounting and Event references were validated first.
    let cuts: BTreeMap<&str, &NormalizedCutDefinition> = meaning_model
        .normalized_cuts
        .iter()
        .map(|cut| (cut.id.as_str(), cut))
        .collect();
    let nodes = cuts.keys().copied().collect();
    let mut edges: Vec<(&str, &str)> = cuts
        .values()
        .filter_map(|cut| {
            cut.conditioning
                .as_ref()
                .map(|condition| (condition.cut_id.as_str(), cut.id.as_str()))
        })
        .collect();
    let mut parents = BTreeSet::new();
    for contract in &meaning_model.temporal_cut_recompositions {
        let label = format!("temporal Cut recomposition {}", contract.parent_cut_id);
        validate_identifier(&contract.parent_cut_id, &format!("{label} parent cut id"))?;
        if !cuts.contains_key(contract.parent_cut_id.as_str()) {
            return Err(error(format!("{label} names unknown parent cut")));
        }
        if !parents.insert(contract.parent_cut_id.as_str()) {
            return Err(error(format!("duplicate {label}")));
        }
        validate_provenance(&contract.provenance, &label)?;
        if contract.children.is_empty() || contract.children.len() > MAX_MEANING_CUT_CHILDREN {
            return Err(error(format!(
                "{label} requires 1..={MAX_MEANING_CUT_CHILDREN} children"
            )));
        }
        let mut children = BTreeSet::new();
        for child in &contract.children {
            validate_identifier(&child.cut_id, &format!("{label} child cut id"))?;
            if !cuts.contains_key(child.cut_id.as_str()) {
                return Err(error(format!(
                    "{label} names unknown child cut {}",
                    child.cut_id
                )));
            }
            if !children.insert(child.cut_id.as_str()) {
                return Err(error(format!(
                    "{label} has duplicate child cut {}",
                    child.cut_id
                )));
            }
            edges.push((contract.parent_cut_id.as_str(), child.cut_id.as_str()));
        }
    }
    validate_dag(
        &nodes,
        &edges,
        "normalized cut conditioning and temporal recomposition graph",
    )?;

    let positive_duration = |interval: &EventInterval, label: &str| -> EngineResult<f64> {
        let duration = interval.end - interval.start;
        finite(duration, &format!("{label} duration"))?;
        if duration <= 0.0 {
            return Err(error(format!("{label} requires positive duration")));
        }
        Ok(duration)
    };
    for contract in &meaning_model.temporal_cut_recompositions {
        let label = format!("temporal Cut recomposition {}", contract.parent_cut_id);
        let parent = cuts[contract.parent_cut_id.as_str()];
        let parent_interval = events[parent.parent_event_id.as_str()]
            .interval
            .as_ref()
            .ok_or_else(|| error(format!("{label} requires a bounded parent Event interval")))?;
        let parent_duration = positive_duration(parent_interval, &label)?;
        let parent_keys: BTreeSet<&str> = parent
            .answers
            .iter()
            .map(|answer| answer.key.as_str())
            .collect();
        let mut contribution: BTreeMap<&str, f64> =
            parent_keys.iter().map(|key| (*key, 0.0)).collect();
        let mut periods = Vec::new();
        for child in &contract.children {
            let child_cut = cuts[child.cut_id.as_str()];
            let child_label = format!("{label} child {}", child.cut_id);
            if child_cut.question != parent.question || child_cut.unit != parent.unit {
                return Err(error(format!(
                    "{child_label} requires the same question and unit as the parent"
                )));
            }
            if child_cut.conditioning != parent.conditioning {
                return Err(error(format!(
                    "{child_label} requires the same conditioning as the parent"
                )));
            }
            if !event_contexts.is_empty()
                && event_contexts[child_cut.parent_event_id.as_str()]
                    != event_contexts[parent.parent_event_id.as_str()]
            {
                return Err(error(format!("{child_label} crosses context roots")));
            }
            let child_interval = events[child_cut.parent_event_id.as_str()]
                .interval
                .as_ref()
                .ok_or_else(|| {
                    error(format!(
                        "{child_label} requires a bounded child Event interval"
                    ))
                })?;
            positive_duration(child_interval, &child_label)?;
            if !interval_contains(parent_interval, child_interval) {
                return Err(error(format!(
                    "{child_label} interval exceeds parent Event interval"
                )));
            }
            let child_keys: BTreeSet<&str> = child_cut
                .answers
                .iter()
                .map(|answer| answer.key.as_str())
                .collect();
            match &child.projection {
                TemporalCutProjection::Identity => {
                    if child_keys != parent_keys {
                        return Err(error(format!(
                            "{child_label} identity projection requires identical answer support"
                        )));
                    }
                }
                TemporalCutProjection::AnswerMap { answers } => {
                    if answers.len() != child_keys.len()
                        || !child_keys.iter().all(|key| answers.contains_key(*key))
                    {
                        return Err(error(format!("{child_label} answer projection must map every child answer exactly once")));
                    }
                    for (source, target) in answers {
                        if !parent_keys.contains(target.as_str()) {
                            return Err(error(format!("{child_label} answer {source} projects to unknown parent answer {target}")));
                        }
                    }
                    if answers[NORMALIZED_CUT_REMAINDER_KEY] != NORMALIZED_CUT_REMAINDER_KEY {
                        return Err(error(format!(
                            "{child_label} must project remainder to parent remainder"
                        )));
                    }
                }
            }
            periods.push((child_interval, child_cut, &child.projection));
        }
        periods.sort_by(|left, right| {
            left.0
                .start
                .total_cmp(&right.0.start)
                .then_with(|| left.0.end.total_cmp(&right.0.end))
        });
        let mut previous_end = parent_interval.start;
        let mut uncovered_duration = 0.0;
        for (interval, child, projection) in periods {
            if interval.start < previous_end {
                return Err(error(format!(
                    "{label} child {} overlaps another child interval",
                    child.id
                )));
            }
            if contract.coverage == TemporalCutCoverage::Complete && interval.start != previous_end
            {
                return Err(error(format!(
                    "{label} complete coverage requires an exact interval partition; gap before {}",
                    child.id
                )));
            }
            uncovered_duration += interval.start - previous_end;
            previous_end = interval.end;
            let share = (interval.end - interval.start) / parent_duration;
            finite(share, &format!("{label} child {} duration share", child.id))?;
            for answer in &child.answers {
                let target = match projection {
                    TemporalCutProjection::Identity => answer.key.as_str(),
                    TemporalCutProjection::AnswerMap { answers } => answers[&answer.key].as_str(),
                };
                let total = contribution
                    .get_mut(target)
                    .expect("validated answer projection");
                *total += share * answer.weight;
                finite(
                    *total,
                    &format!("{label} projected answer {target} contribution"),
                )?;
            }
        }
        if contract.coverage == TemporalCutCoverage::Complete && previous_end != parent_interval.end
        {
            return Err(error(format!(
                "{label} complete coverage requires an exact interval partition; trailing gap"
            )));
        }
        uncovered_duration += parent_interval.end - previous_end;
        finite(uncovered_duration, &format!("{label} uncovered duration"))?;
        let remaining_share = uncovered_duration / parent_duration;
        finite(
            remaining_share,
            &format!("{label} remaining duration share"),
        )?;
        let mut residual_mass = 0.0;
        for answer in &parent.answers {
            let residual = answer.weight - contribution[answer.key.as_str()];
            finite(residual, &format!("{label} answer {} residual", answer.key))?;
            if remaining_share == 0.0 && residual.abs() > NORMALIZED_CUT_SUM_TOLERANCE {
                return Err(error(format!(
                    "{label} projected duration mixture does not match committed parent answer {} within {NORMALIZED_CUT_SUM_TOLERANCE}; residual {residual}", answer.key
                )));
            }
            if residual < -NORMALIZED_CUT_SUM_TOLERANCE {
                return Err(error(format!(
                    "{label} has infeasible residual for parent answer {}; known child contribution exceeds committed weight by {}", answer.key, -residual
                )));
            }
            residual_mass += residual;
        }
        finite(residual_mass, &format!("{label} residual mass"))?;
        if (residual_mass - remaining_share).abs() > NORMALIZED_CUT_SUM_TOLERANCE {
            return Err(error(format!(
                "{label} residual mass {residual_mass} must equal remaining duration share {remaining_share} within {NORMALIZED_CUT_SUM_TOLERANCE}"
            )));
        }
    }
    Ok(())
}

fn importance_level_key(key: &str) -> bool {
    let mut chars = key.chars();
    key.len() <= 64
        && chars.next().is_some_and(|first| first.is_ascii_lowercase())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

/// Scales name their audience and 2 to 12 anchored levels, most important first;
/// a judgment names an existing Event, scale and level, once per holder.
fn validate_importance<'a>(
    meaning_model: &'a MeaningModelDefinition,
    event_ids: &BTreeSet<&'a str>,
    concept_ids: &BTreeSet<&'a str>,
) -> EngineResult<()> {
    let mut scales: BTreeMap<&str, &ImportanceScaleDefinition> = BTreeMap::new();
    for scale in &meaning_model.importance_scales {
        validate_identifier(&scale.id, "importance scale id")?;
        if scales.insert(scale.id.as_str(), scale).is_some() {
            return Err(error(format!("duplicate importance scale id {}", scale.id)));
        }
        validate_text(
            &scale.audience,
            &format!("importance scale {} audience", scale.id),
        )?;
        if let Some(concept_id) = &scale.concept_id {
            if !concept_ids.contains(concept_id.as_str()) {
                return Err(error(format!(
                    "importance scale {} names unknown concept {concept_id}",
                    scale.id
                )));
            }
        }
        if !(MIN_IMPORTANCE_LEVELS..=MAX_IMPORTANCE_LEVELS).contains(&scale.levels.len()) {
            return Err(error(format!(
                "importance scale {} needs {MIN_IMPORTANCE_LEVELS} to {MAX_IMPORTANCE_LEVELS} levels, the most important first",
                scale.id
            )));
        }
        let mut keys = BTreeSet::new();
        for level in &scale.levels {
            if !importance_level_key(&level.key) {
                return Err(error(format!(
                    "importance scale {} level key {:?} must start with a lowercase letter and hold only lowercase letters, digits and underscores",
                    scale.id, level.key
                )));
            }
            if !keys.insert(level.key.as_str()) {
                return Err(error(format!(
                    "importance scale {} names level {} twice",
                    scale.id, level.key
                )));
            }
            validate_text(
                &level.anchor,
                &format!("importance scale {} level {} anchor", scale.id, level.key),
            )?;
        }
        validate_provenance(&scale.provenance, &format!("importance scale {}", scale.id))?;
    }
    let mut ids = BTreeSet::new();
    let mut judged = BTreeSet::new();
    for judgment in &meaning_model.event_importance {
        validate_identifier(&judgment.id, "event importance id")?;
        if !ids.insert(judgment.id.as_str()) {
            return Err(error(format!(
                "duplicate event importance id {}",
                judgment.id
            )));
        }
        if !event_ids.contains(judgment.event_id.as_str()) {
            return Err(error(format!(
                "event importance {} names unknown event {}",
                judgment.id, judgment.event_id
            )));
        }
        let scale = scales.get(judgment.scale_id.as_str()).ok_or_else(|| {
            error(format!(
                "event importance {} names unknown importance scale {}",
                judgment.id, judgment.scale_id
            ))
        })?;
        if !scale.levels.iter().any(|level| level.key == judgment.level) {
            return Err(error(format!(
                "event importance {}: {} is not a level of importance scale {}",
                judgment.id, judgment.level, judgment.scale_id
            )));
        }
        validate_identifier(
            &judgment.holder,
            &format!("event importance {} holder", judgment.id),
        )?;
        if !judged.insert((
            judgment.event_id.as_str(),
            judgment.scale_id.as_str(),
            judgment.holder.as_str(),
        )) {
            return Err(error(format!(
                "event importance {}: {} already has a level on {} from {}; replace that judgment instead",
                judgment.id, judgment.event_id, judgment.scale_id, judgment.holder
            )));
        }
        validate_optional_text(
            judgment.reason.as_deref(),
            &format!("event importance {} reason", judgment.id),
        )?;
        validate_provenance(
            &judgment.provenance,
            &format!("event importance {}", judgment.id),
        )?;
    }
    Ok(())
}

// A Cut answer that stands for a record names one the model holds; the remainder stands for none, and no record is
// named by two answers of one Cut.
fn validate_cut_answer_references(
    meaning_model: &MeaningModelDefinition,
    event_ids: &BTreeSet<&str>,
    referent_ids: &BTreeSet<&str>,
    processes: &BTreeMap<String, ProcessDefinition>,
) -> EngineResult<()> {
    for cut in &meaning_model.normalized_cuts {
        let mut named = BTreeSet::new();
        for answer in &cut.answers {
            let Some(reference) = &answer.refers_to else {
                continue;
            };
            if answer.key == NORMALIZED_CUT_REMAINDER_KEY {
                return Err(error(format!(
                    "normalized cut {} remainder cannot refer to a record: it holds what the named answers miss",
                    cut.id
                )));
            }
            let (kind, id, known) = match reference {
                CutAnswerReference::Event { event_id } => {
                    ("event", event_id, event_ids.contains(event_id.as_str()))
                }
                CutAnswerReference::Referent { referent_id } => (
                    "referent",
                    referent_id,
                    referent_ids.contains(referent_id.as_str()),
                ),
                CutAnswerReference::Process { process_id } => {
                    ("process", process_id, processes.contains_key(process_id))
                }
            };
            if !known {
                return Err(error(format!(
                    "normalized cut {} answer {} refers to unknown {kind} {id}",
                    cut.id, answer.key
                )));
            }
            if !named.insert((kind, id.as_str())) {
                return Err(error(format!(
                    "normalized cut {} names {kind} {id} in two answers; give it one answer, or its share is counted twice",
                    cut.id
                )));
            }
        }
    }
    Ok(())
}

// Whether a relation kind names a cause: Some(true) for one that brings its target about (causes, enables),
// Some(false) for one that stands in its way (prevents, constrains), None for every other kind.
fn cause_direction(kind: &EventRelationKind) -> Option<bool> {
    match kind {
        EventRelationKind::Causes | EventRelationKind::Enables => Some(true),
        EventRelationKind::Prevents | EventRelationKind::Constrains => Some(false),
        _ => None,
    }
}

fn relation_kind_name(kind: &EventRelationKind) -> &'static str {
    match kind {
        EventRelationKind::Contains => "contains",
        EventRelationKind::Causes => "causes",
        EventRelationKind::Enables => "enables",
        EventRelationKind::Prevents => "prevents",
        EventRelationKind::Constrains => "constrains",
        EventRelationKind::RealizesForecast => "realizes_forecast",
        EventRelationKind::About => "about",
        EventRelationKind::Other => "other",
    }
}

// A reading on a why-question's measure: a probability lies between 0 and 1, an amount of the outcome is nonnegative.
fn validate_cause_reading(
    question: &CauseQuestionDefinition,
    value: f64,
    label: &str,
) -> EngineResult<()> {
    finite(value, label)?;
    match question.measure {
        CauseMeasure::Probability if !(0.0..=1.0).contains(&value) => Err(error(format!(
            "{label} is a probability on question {}'s measure and must lie between 0 and 1; got {value}",
            question.id
        ))),
        CauseMeasure::Amount { .. } if value < 0.0 => Err(error(format!(
            "{label} is an amount of question {}'s outcome and must be nonnegative; got {value}",
            question.id
        ))),
        _ => Ok(()),
    }
}

fn validate_causes(
    meaning_model: &MeaningModelDefinition,
    event_ids: &BTreeSet<&str>,
    processes: &BTreeMap<String, ProcessDefinition>,
) -> EngineResult<()> {
    let relations: BTreeMap<&str, &EventRelationDefinition> = meaning_model
        .event_relations
        .iter()
        .map(|relation| (relation.id.as_str(), relation))
        .collect();
    let mut questions = BTreeMap::new();
    let mut asked = BTreeSet::new();
    for question in &meaning_model.cause_questions {
        validate_identifier(&question.id, "cause question id")?;
        if questions.insert(question.id.as_str(), question).is_some() {
            return Err(error(format!(
                "duplicate cause question id {}",
                question.id
            )));
        }
        if !event_ids.contains(question.outcome_event_id.as_str()) {
            return Err(error(format!(
                "cause question {} names unknown outcome event {}",
                question.id, question.outcome_event_id
            )));
        }
        validate_text(
            &question.contrast,
            &format!("cause question {} contrast", question.id),
        )?;
        validate_text(
            &question.holder,
            &format!("cause question {} holder", question.id),
        )?;
        let (unit, measured_process) = match &question.measure {
            CauseMeasure::Probability => (None, None),
            CauseMeasure::Amount { unit, process_id } => {
                validate_text(unit, &format!("cause question {} unit", question.id))?;
                if let Some(process_id) = process_id {
                    if !processes.contains_key(process_id) {
                        return Err(error(format!(
                            "cause question {} names unknown process {process_id}",
                            question.id
                        )));
                    }
                }
                (Some(unit.as_str()), process_id.as_deref())
            }
        };
        validate_cause_reading(
            question,
            question.actual,
            &format!("cause question {} actual", question.id),
        )?;
        if let Some(cutoff) = question.evidence_cutoff {
            finite(
                cutoff,
                &format!("cause question {} evidence cutoff", question.id),
            )?;
        }
        validate_optional_text(
            question.reason.as_deref(),
            &format!("cause question {} reason", question.id),
        )?;
        validate_provenance(
            &question.provenance,
            &format!("cause question {}", question.id),
        )?;
        if !asked.insert((
            question.outcome_event_id.as_str(),
            question.contrast.as_str(),
            question.holder.as_str(),
            unit,
            measured_process,
        )) {
            return Err(error(format!(
                "cause question {}: {} already asks why {} came about rather than \"{}\" on this measure; add the causes to that question instead",
                question.id, question.holder, question.outcome_event_id, question.contrast
            )));
        }
    }

    let mut assessment_ids = BTreeSet::new();
    let mut judged = BTreeSet::new();
    for assessment in &meaning_model.cause_assessments {
        validate_identifier(&assessment.id, "cause assessment id")?;
        if !assessment_ids.insert(assessment.id.as_str()) {
            return Err(error(format!(
                "duplicate cause assessment id {}",
                assessment.id
            )));
        }
        let question = questions
            .get(assessment.question_id.as_str())
            .ok_or_else(|| {
                error(format!(
                    "cause assessment {} names unknown cause question {}",
                    assessment.id, assessment.question_id
                ))
            })?;
        let relation = relations
            .get(assessment.relation_id.as_str())
            .ok_or_else(|| {
                error(format!(
                    "cause assessment {} names unknown event relation {}",
                    assessment.id, assessment.relation_id
                ))
            })?;
        let brings_about = cause_direction(&relation.kind).ok_or_else(|| {
            error(format!(
                "cause assessment {} weighs relation {} of kind {}, which names no cause; only causes, enables, prevents and constrains relations do",
                assessment.id, relation.id, relation_kind_name(&relation.kind)
            ))
        })?;
        if relation.target_event_id != question.outcome_event_id {
            return Err(error(format!(
                "cause assessment {}: relation {} ends at {}, not at question {}'s outcome {}",
                assessment.id,
                relation.id,
                relation.target_event_id,
                question.id,
                question.outcome_event_id
            )));
        }
        if let Some(role) = assessment.role {
            if (role == CauseRole::Hindering) == brings_about {
                return Err(error(format!(
                    "cause assessment {}: role {} does not fit relation {} of kind {}; a hindering cause is a prevents or constrains relation, and every other role belongs to a causes or enables relation",
                    assessment.id, role.name(), relation.id, relation_kind_name(&relation.kind)
                )));
            }
        }
        let label = format!("cause assessment {} without", assessment.id);
        validate_cause_reading(question, assessment.without, &label)?;
        if brings_about && assessment.without > question.actual + CAUSE_DIRECTION_TOLERANCE {
            return Err(error(format!(
                "cause assessment {}: without the cause, question {}'s outcome reads {}, above the actual {}; a cause whose absence would make the outcome likelier or larger stands in its way, so give relation {} the kind prevents or constrains",
                assessment.id, question.id, assessment.without, question.actual, relation.id
            )));
        }
        if !brings_about && assessment.without + CAUSE_DIRECTION_TOLERANCE < question.actual {
            return Err(error(format!(
                "cause assessment {}: without what stands in its way, question {}'s outcome reads {}, below the actual {}; a cause whose absence would make the outcome less likely or smaller brings it about, so give relation {} the kind causes or enables",
                assessment.id, question.id, assessment.without, question.actual, relation.id
            )));
        }
        if let Some(band) = &assessment.without_band {
            validate_cause_reading(
                question,
                band.lower,
                &format!("cause assessment {} band lower", assessment.id),
            )?;
            validate_cause_reading(
                question,
                band.upper,
                &format!("cause assessment {} band upper", assessment.id),
            )?;
            if !(band.lower <= assessment.without && assessment.without <= band.upper) {
                return Err(error(format!(
                    "cause assessment {} band {}..{} must hold its reading {}",
                    assessment.id, band.lower, band.upper, assessment.without
                )));
            }
        }
        let mut together = BTreeSet::new();
        let mut removed_sources = BTreeSet::new();
        for other_id in &assessment.removed_with {
            if other_id == &assessment.relation_id {
                return Err(error(format!(
                    "cause assessment {} removes relation {} together with itself",
                    assessment.id, other_id
                )));
            }
            let other = relations.get(other_id.as_str()).ok_or_else(|| {
                error(format!(
                    "cause assessment {} removes unknown event relation {} with its cause",
                    assessment.id, other_id
                ))
            })?;
            if cause_direction(&other.kind) != Some(brings_about)
                || other.target_event_id != question.outcome_event_id
            {
                return Err(error(format!(
                    "cause assessment {} removes relation {} with its cause, but {} is not a cause of the same direction ending at the outcome {}",
                    assessment.id, other_id, other_id, question.outcome_event_id
                )));
            }
            if !together.insert(other_id.as_str()) {
                return Err(error(format!(
                    "cause assessment {} names relation {} twice in removed_with",
                    assessment.id, other_id
                )));
            }
            if other.source_event_id == relation.source_event_id {
                return Err(error(format!(
                    "cause assessment {} removes cause event {} together with itself through relation {}",
                    assessment.id, relation.source_event_id, other_id
                )));
            }
            if !removed_sources.insert(other.source_event_id.as_str()) {
                return Err(error(format!(
                    "cause assessment {} names cause event {} twice in removed_with through different relations",
                    assessment.id, other.source_event_id
                )));
            }
        }
        validate_optional_text(
            assessment.reason.as_deref(),
            &format!("cause assessment {} reason", assessment.id),
        )?;
        validate_provenance(
            &assessment.provenance,
            &format!("cause assessment {}", assessment.id),
        )?;
        let key = (
            assessment.question_id.as_str(),
            assessment.relation_id.as_str(),
            together.into_iter().collect::<Vec<_>>(),
        );
        if !judged.insert(key) {
            return Err(error(format!(
                "cause assessment {}: question {} already reads the outcome without relation {}, removed with the same causes; replace that assessment instead",
                assessment.id, assessment.question_id, assessment.relation_id
            )));
        }
    }
    Ok(())
}

pub(super) fn validate_meaning_model(
    meaning_model: &MeaningModelDefinition,
    processes: &BTreeMap<String, ProcessDefinition>,
) -> EngineResult<()> {
    if meaning_model.schema != MEANING_MODEL_SCHEMA {
        return Err(error(format!(
            "unsupported meaning model schema {}; expected {MEANING_MODEL_SCHEMA}",
            meaning_model.schema
        )));
    }
    if meaning_model.concepts.is_empty()
        && meaning_model.referents.is_empty()
        && meaning_model.events.is_empty()
    {
        return Err(error(
            "enabled meaning_model must contain at least one concept, referent, or event",
        ));
    }
    let record_count = [
        meaning_model.concepts.len(),
        meaning_model.abstract_relations.len(),
        meaning_model.abstract_cuts.len(),
        meaning_model.referents.len(),
        meaning_model.encapsulation_cuts.len(),
        meaning_model.events.len(),
        meaning_model.event_relations.len(),
        meaning_model.event_referent_bindings.len(),
        meaning_model.physical_cuts.len(),
        meaning_model.realizations.len(),
        meaning_model.normalized_cuts.len(),
        meaning_model.temporal_cut_recompositions.len(),
        meaning_model.context_roots.len(),
        meaning_model.importance_scales.len(),
        meaning_model.event_importance.len(),
        meaning_model.cause_questions.len(),
        meaning_model.cause_assessments.len(),
        meaning_model
            .semantic_coverage
            .as_ref()
            .map_or(0, |coverage| coverage.unresolved_events.len()),
    ]
    .into_iter()
    .try_fold(0usize, |total, count| total.checked_add(count))
    .ok_or_else(|| error("meaning model record count overflow"))?;
    if record_count > MAX_MEANING_MODEL_RECORDS {
        return Err(error(format!(
            "meaning model has {record_count} records; limit is {MAX_MEANING_MODEL_RECORDS}"
        )));
    }

    let mut concept_ids = BTreeSet::new();
    for concept in &meaning_model.concepts {
        validate_identifier(&concept.id, "concept id")?;
        if !concept_ids.insert(concept.id.as_str()) {
            return Err(error(format!("duplicate concept id {}", concept.id)));
        }
        validate_optional_text(
            concept.label.as_deref(),
            &format!("concept {} label", concept.id),
        )?;
        validate_optional_text(
            concept.boundary.as_deref(),
            &format!("concept {} boundary", concept.id),
        )?;
        validate_text_set(
            &concept.differentia,
            &format!("concept {} differentia", concept.id),
        )?;
        validate_text_set(
            &concept.direction_families,
            &format!("concept {} direction families", concept.id),
        )?;
        validate_text_set(
            &concept.observation_methods,
            &format!("concept {} observation methods", concept.id),
        )?;
        for (dimension, value_type) in &concept.state_schema {
            validate_identifier(
                dimension,
                &format!("concept {} state dimension", concept.id),
            )?;
            validate_text(value_type, &format!("concept {} state type", concept.id))?;
        }
        validate_provenance(&concept.provenance, &format!("concept {}", concept.id))?;
    }
    for concept in &meaning_model.concepts {
        if let Some(withdrawal) = &concept.withdrawn {
            withdrawal.validate(
                &format!("concept {}", concept.id),
                &concept.id,
                &concept_ids,
            )?;
        }
    }
    let withdrawn_concepts: BTreeSet<&str> = meaning_model
        .concepts
        .iter()
        .filter(|concept| concept.withdrawn.is_some())
        .map(|concept| concept.id.as_str())
        .collect();

    let mut referent_ids = BTreeSet::new();
    let mut referents = BTreeMap::new();
    for referent in &meaning_model.referents {
        validate_identifier(&referent.id, "referent id")?;
        if !referent_ids.insert(referent.id.as_str()) {
            return Err(error(format!("duplicate referent id {}", referent.id)));
        }
        validate_text(
            &referent.boundary,
            &format!("referent {} boundary", referent.id),
        )?;
        validate_text(
            &referent.continuity_criterion,
            &format!("referent {} continuity criterion", referent.id),
        )?;
        if let Some(interval) = &referent.interval {
            validate_interval(interval, &format!("referent {} interval", referent.id))?;
        }
        super::validate_uncertainty(
            &referent.uncertainty,
            &format!("referent {} uncertainty", referent.id),
        )?;
        validate_provenance(&referent.provenance, &format!("referent {}", referent.id))?;
        validate_authority(
            referent.authority.as_ref(),
            &format!("referent {} authority", referent.id),
        )?;
        referents.insert(referent.id.as_str(), referent);
    }

    let mut event_ids = BTreeSet::new();
    let mut events = BTreeMap::new();
    for event in &meaning_model.events {
        validate_identifier(&event.id, "event id")?;
        if !event_ids.insert(event.id.as_str()) {
            return Err(error(format!("duplicate event id {}", event.id)));
        }
        validate_text(&event.boundary, &format!("event {} boundary", event.id))?;
        if let Some(description) = &event.description {
            if description.trim().is_empty()
                || description.len() > MAX_MEANING_EVENT_DESCRIPTION_BYTES
            {
                return Err(error(format!(
                    "event {} description must be nonempty and at most {MAX_MEANING_EVENT_DESCRIPTION_BYTES} bytes",
                    event.id
                )));
            }
        }
        if event.process_ids.len() > MAX_MEANING_EVENT_PROCESSES
            || event.observation_process_ids.len() > MAX_MEANING_EVENT_PROCESSES
        {
            return Err(error(format!(
                "event {} process collection exceeds {MAX_MEANING_EVENT_PROCESSES}",
                event.id
            )));
        }
        if let Some(interval) = &event.interval {
            validate_interval(interval, &format!("event {} interval", event.id))?;
        }
        validate_event_levels(event, processes)?;
        let mut grouped_processes = BTreeSet::new();
        for process_id in &event.process_ids {
            validate_identifier(process_id, &format!("event {} process id", event.id))?;
            if !processes.contains_key(process_id) {
                return Err(error(format!(
                    "event {} names unknown process {process_id}",
                    event.id
                )));
            }
            if !grouped_processes.insert(process_id.as_str()) {
                return Err(error(format!(
                    "event {} process ids must be unique",
                    event.id
                )));
            }
        }
        let mut observation_processes = BTreeSet::new();
        for process_id in &event.observation_process_ids {
            validate_identifier(
                process_id,
                &format!("event {} observation process id", event.id),
            )?;
            if !processes.contains_key(process_id) {
                return Err(error(format!(
                    "event {} names unknown observation process {process_id}",
                    event.id
                )));
            }
            if !observation_processes.insert(process_id.as_str()) {
                return Err(error(format!(
                    "event {} observation process ids must be unique",
                    event.id
                )));
            }
        }
        for (role, participant) in &event.participants {
            validate_identifier(role, &format!("event {} participant role", event.id))?;
            validate_identifier(
                participant,
                &format!("event {} participant binding", event.id),
            )?;
        }
        validate_optional_text(
            event.substrate.as_deref(),
            &format!("event {} substrate", event.id),
        )?;
        validate_optional_text(
            event.region.as_deref(),
            &format!("event {} region", event.id),
        )?;
        validate_provenance(&event.provenance, &format!("event {}", event.id))?;
        events.insert(event.id.as_str(), event);
    }

    for referent in &meaning_model.referents {
        if let Some(event_id) = &referent.lifecycle_event_id {
            validate_identifier(
                event_id,
                &format!("referent {} lifecycle event id", referent.id),
            )?;
            let event = events.get(event_id.as_str()).ok_or_else(|| {
                error(format!(
                    "referent {} names unknown lifecycle event {event_id}",
                    referent.id
                ))
            })?;
            if let (Some(referent_interval), Some(event_interval)) =
                (&referent.interval, &event.interval)
            {
                if !intervals_overlap(referent_interval, event_interval) {
                    return Err(error(format!(
                        "referent {} lifecycle event interval does not overlap its identity interval",
                        referent.id
                    )));
                }
            }
        }
    }

    let mut event_relation_ids = BTreeSet::new();
    let mut realized_cuts = BTreeSet::new();
    for relation in &meaning_model.event_relations {
        validate_identifier(&relation.id, "event relation id")?;
        if !event_relation_ids.insert(relation.id.as_str()) {
            return Err(error(format!(
                "duplicate event relation id {}",
                relation.id
            )));
        }
        validate_identifier(
            &relation.source_event_id,
            &format!("event relation {} source event id", relation.id),
        )?;
        validate_identifier(
            &relation.target_event_id,
            &format!("event relation {} target event id", relation.id),
        )?;
        if relation.source_event_id == relation.target_event_id {
            return Err(error(format!(
                "event relation {} must connect distinct events",
                relation.id
            )));
        }
        if !event_ids.contains(relation.source_event_id.as_str()) {
            return Err(error(format!(
                "event relation {} names unknown source event {}",
                relation.id, relation.source_event_id
            )));
        }
        if !event_ids.contains(relation.target_event_id.as_str()) {
            return Err(error(format!(
                "event relation {} names unknown target event {}",
                relation.id, relation.target_event_id
            )));
        }
        validate_optional_text(
            relation.description.as_deref(),
            &format!("event relation {} description", relation.id),
        )?;
        if relation.kind == EventRelationKind::Other && relation.description.is_none() {
            return Err(error(format!(
                "event relation {} kind other requires a description",
                relation.id
            )));
        }
        match (&relation.kind, &relation.forecast_answer) {
            (EventRelationKind::RealizesForecast, None) => {
                return Err(error(format!(
                    "event relation {} kind realizes_forecast requires forecast_answer",
                    relation.id
                )));
            }
            (EventRelationKind::RealizesForecast, Some(answer)) => {
                let cut = meaning_model
                    .normalized_cuts
                    .iter()
                    .find(|cut| cut.id == answer.cut_id)
                    .ok_or_else(|| {
                        error(format!(
                            "event relation {} realizes unknown Cut {}",
                            relation.id, answer.cut_id
                        ))
                    })?;
                if cut.parent_event_id != relation.source_event_id {
                    return Err(error(format!(
                        "event relation {} must start at Cut {}'s parent event {}",
                        relation.id, cut.id, cut.parent_event_id
                    )));
                }
                if !cut.answers.iter().any(|item| item.key == answer.answer_key) {
                    return Err(error(format!(
                        "event relation {} names unknown answer {} of Cut {}",
                        relation.id, answer.answer_key, cut.id
                    )));
                }
                if !realized_cuts.insert(answer.cut_id.as_str()) {
                    return Err(error(format!(
                        "Cut {} has more than one realized continuation",
                        answer.cut_id
                    )));
                }
            }
            (_, Some(_)) => {
                return Err(error(format!(
                    "event relation {} forecast_answer is only valid for kind realizes_forecast",
                    relation.id
                )));
            }
            (_, None) => {}
        }
        super::validate_uncertainty(
            &relation.uncertainty,
            &format!("event relation {} uncertainty", relation.id),
        )?;
        validate_provenance(
            &relation.provenance,
            &format!("event relation {}", relation.id),
        )?;
        validate_authority(
            relation.authority.as_ref(),
            &format!("event relation {} authority", relation.id),
        )?;
    }

    let event_contexts = validate_event_contexts(meaning_model, &events)?;
    validate_normalized_cuts(meaning_model, &event_ids, &event_contexts)?;
    validate_temporal_cut_recompositions(meaning_model, &events, &event_contexts)?;
    validate_importance(meaning_model, &event_ids, &concept_ids)?;
    validate_cut_answer_references(meaning_model, &event_ids, &referent_ids, processes)?;
    validate_causes(meaning_model, &event_ids, processes)?;

    let mut relation_ids = BTreeSet::new();
    let mut abstract_edges = Vec::new();
    for relation in &meaning_model.abstract_relations {
        validate_identifier(&relation.id, "abstract relation id")?;
        if !relation_ids.insert(relation.id.as_str()) {
            return Err(error(format!(
                "duplicate abstract relation id {}",
                relation.id
            )));
        }
        if relation.source_concept_id == relation.target_concept_id
            || !concept_ids.contains(relation.source_concept_id.as_str())
            || !concept_ids.contains(relation.target_concept_id.as_str())
        {
            return Err(error(format!(
                "abstract relation {} has invalid concept references",
                relation.id
            )));
        }
        match (relation.kind, relation.label.as_deref()) {
            (AbstractRelationKind::Other, Some(label)) => {
                validate_text(label, &format!("abstract relation {} label", relation.id))?;
            }
            (AbstractRelationKind::Other, None) => {
                return Err(error(format!(
                    "abstract relation {} kind other requires a label",
                    relation.id
                )));
            }
            (_, Some(_)) => {
                return Err(error(format!(
                    "abstract relation {} label is only valid for kind other",
                    relation.id
                )));
            }
            (_, None) => {}
        }
        validate_provenance(
            &relation.provenance,
            &format!("abstract relation {}", relation.id),
        )?;
        // Like a withdrawn cut, a withdrawn specialization keeps its checks but leaves the current hierarchy.
        if relation.kind == AbstractRelationKind::Specialization && relation.withdrawn.is_none() {
            abstract_edges.push((
                relation.source_concept_id.as_str(),
                relation.target_concept_id.as_str(),
            ));
        }
    }
    for relation in &meaning_model.abstract_relations {
        if let Some(withdrawal) = &relation.withdrawn {
            withdrawal.validate(
                &format!("abstract relation {}", relation.id),
                &relation.id,
                &relation_ids,
            )?;
        }
    }

    let mut abstract_cut_ids = BTreeSet::new();
    let mut abstract_cuts = BTreeMap::new();
    for cut in &meaning_model.abstract_cuts {
        validate_identifier(&cut.id, "abstract cut id")?;
        if !abstract_cut_ids.insert(cut.id.as_str()) {
            return Err(error(format!("duplicate abstract cut id {}", cut.id)));
        }
        if !concept_ids.contains(cut.parent_concept_id.as_str()) {
            return Err(error(format!(
                "abstract cut {} names unknown parent concept {}",
                cut.id, cut.parent_concept_id
            )));
        }
        if !(2..=MAX_MEANING_CUT_CHILDREN).contains(&cut.child_concept_ids.len()) {
            return Err(error(format!(
                "abstract cut {} must contain 2..={MAX_MEANING_CUT_CHILDREN} child concepts",
                cut.id
            )));
        }
        let mut children = BTreeSet::new();
        for child in &cut.child_concept_ids {
            if child == &cut.parent_concept_id
                || !concept_ids.contains(child.as_str())
                || !children.insert(child.as_str())
            {
                return Err(error(format!(
                    "abstract cut {} has invalid child concepts",
                    cut.id
                )));
            }
            // A withdrawn cut stays as history and keeps its checks, but the current hierarchy is made of current cuts:
            // a withdrawn account must not stop its replacement from reversing it.
            if cut.withdrawn.is_none() {
                abstract_edges.push((cut.parent_concept_id.as_str(), child.as_str()));
            }
        }
        validate_text(&cut.lens, &format!("abstract cut {} lens", cut.id))?;
        validate_optional_text(
            cut.query.as_deref(),
            &format!("abstract cut {} query", cut.id),
        )?;
        validate_provenance(&cut.provenance, &format!("abstract cut {}", cut.id))?;
        if cut.withdrawn.is_none() {
            if let Some(concept) = std::iter::once(&cut.parent_concept_id)
                .chain(cut.child_concept_ids.iter())
                .find(|concept| withdrawn_concepts.contains(concept.as_str()))
            {
                return Err(error(format!(
                    "abstract cut {} names withdrawn concept {concept}; withdraw the cut too or use the concepts that replace it",
                    cut.id
                )));
            }
        }
        abstract_cuts.insert(cut.id.as_str(), cut);
    }
    for cut in &meaning_model.abstract_cuts {
        if let Some(withdrawal) = &cut.withdrawn {
            withdrawal.validate(
                &format!("abstract cut {}", cut.id),
                &cut.id,
                &abstract_cut_ids,
            )?;
        }
    }
    validate_dag(&concept_ids, &abstract_edges, "abstract structural graph")?;

    let mut encapsulation_cut_ids = BTreeSet::new();
    for cut in &meaning_model.encapsulation_cuts {
        validate_identifier(&cut.id, "encapsulation cut id")?;
        if !encapsulation_cut_ids.insert(cut.id.as_str()) {
            return Err(error(format!("duplicate encapsulation cut id {}", cut.id)));
        }
        let parent = referents
            .get(cut.parent_referent_id.as_str())
            .ok_or_else(|| {
                error(format!(
                    "encapsulation cut {} names unknown parent referent {}",
                    cut.id, cut.parent_referent_id
                ))
            })?;
        if cut.children.is_empty() || cut.children.len() > MAX_MEANING_CUT_CHILDREN {
            return Err(error(format!(
                "encapsulation cut {} must contain 1..={MAX_MEANING_CUT_CHILDREN} children",
                cut.id
            )));
        }
        let mut children = BTreeSet::new();
        for child in &cut.children {
            validate_text(
                &child.relation,
                &format!("encapsulation cut {} child relation", cut.id),
            )?;
            validate_identifier(
                &child.referent_id,
                &format!("encapsulation cut {} child referent id", cut.id),
            )?;
            let child_referent = referents.get(child.referent_id.as_str()).ok_or_else(|| {
                error(format!(
                    "encapsulation cut {} names unknown child referent {}",
                    cut.id, child.referent_id
                ))
            })?;
            if child.referent_id == cut.parent_referent_id {
                return Err(error(format!(
                    "encapsulation cut {} has a self-referential child",
                    cut.id
                )));
            }
            if let Some(interval) = &child.interval {
                validate_interval(
                    interval,
                    &format!(
                        "encapsulation cut {} child {} interval",
                        cut.id, child.referent_id
                    ),
                )?;
                if parent
                    .interval
                    .as_ref()
                    .is_some_and(|parent_interval| !interval_contains(parent_interval, interval))
                {
                    return Err(error(format!(
                        "encapsulation cut {} child {} interval exceeds the parent identity interval",
                        cut.id, child.referent_id
                    )));
                }
                if child_referent
                    .interval
                    .as_ref()
                    .is_some_and(|identity_interval| {
                        !interval_contains(identity_interval, interval)
                    })
                {
                    return Err(error(format!(
                        "encapsulation cut {} child {} interval exceeds the child identity interval",
                        cut.id, child.referent_id
                    )));
                }
            } else if let (Some(parent_interval), Some(child_interval)) =
                (&parent.interval, &child_referent.interval)
            {
                if !intervals_overlap(parent_interval, child_interval) {
                    return Err(error(format!(
                        "encapsulation cut {} child {} identity interval does not overlap the parent",
                        cut.id, child.referent_id
                    )));
                }
            }
            let interval_key = child.interval.as_ref().map(|interval| {
                let canonical_bits = |value: f64| {
                    if value == 0.0 {
                        0
                    } else {
                        value.to_bits()
                    }
                };
                (canonical_bits(interval.start), canonical_bits(interval.end))
            });
            if !children.insert((
                child.referent_id.as_str(),
                child.relation.as_str(),
                interval_key,
            )) {
                return Err(error(format!(
                    "encapsulation cut {} has duplicate child relation records",
                    cut.id
                )));
            }
            super::validate_uncertainty(
                &child.uncertainty,
                &format!(
                    "encapsulation cut {} child {} uncertainty",
                    cut.id, child.referent_id
                ),
            )?;
            validate_provenance(
                &child.provenance,
                &format!("encapsulation cut {} child {}", cut.id, child.referent_id),
            )?;
            validate_authority(
                child.authority.as_ref(),
                &format!(
                    "encapsulation cut {} child {} authority",
                    cut.id, child.referent_id
                ),
            )?;
        }
        validate_text(&cut.lens, &format!("encapsulation cut {} lens", cut.id))?;
        validate_optional_text(
            cut.query.as_deref(),
            &format!("encapsulation cut {} query", cut.id),
        )?;
        validate_optional_text(
            cut.resolution.as_deref(),
            &format!("encapsulation cut {} resolution", cut.id),
        )?;
        validate_optional_text(
            cut.residual.as_deref(),
            &format!("encapsulation cut {} residual", cut.id),
        )?;
        super::validate_uncertainty(
            &cut.uncertainty,
            &format!("encapsulation cut {} uncertainty", cut.id),
        )?;
        validate_provenance(&cut.provenance, &format!("encapsulation cut {}", cut.id))?;
        validate_authority(
            cut.authority.as_ref(),
            &format!("encapsulation cut {} authority", cut.id),
        )?;
    }
    let mut physical_cut_ids = BTreeSet::new();
    let mut physical_cuts = BTreeMap::new();
    let mut physical_edges = Vec::new();
    for cut in &meaning_model.physical_cuts {
        validate_identifier(&cut.id, "physical cut id")?;
        if !physical_cut_ids.insert(cut.id.as_str()) {
            return Err(error(format!("duplicate physical cut id {}", cut.id)));
        }
        let parent_event = events.get(cut.parent_event_id.as_str()).ok_or_else(|| {
            error(format!(
                "physical cut {} names unknown parent event {}",
                cut.id, cut.parent_event_id
            ))
        })?;
        if !(2..=MAX_MEANING_CUT_CHILDREN).contains(&cut.child_event_ids.len()) {
            return Err(error(format!(
                "physical cut {} must contain 2..={MAX_MEANING_CUT_CHILDREN} child events",
                cut.id
            )));
        }
        let mut children = BTreeSet::new();
        let mut previous_sequential_start = None;
        for child in &cut.child_event_ids {
            let Some(child_event) = events.get(child.as_str()) else {
                return Err(error(format!(
                    "physical cut {} has invalid child events",
                    cut.id
                )));
            };
            if child == &cut.parent_event_id || !children.insert(child.as_str()) {
                return Err(error(format!(
                    "physical cut {} has invalid child events",
                    cut.id
                )));
            }
            if let Some(child_interval) = &child_event.interval {
                if parent_event
                    .interval
                    .as_ref()
                    .is_some_and(|parent_interval| {
                        !interval_contains(parent_interval, child_interval)
                    })
                {
                    return Err(error(format!(
                        "physical cut {} child event {} interval exceeds the parent event interval",
                        cut.id, child
                    )));
                }
                if cut.kind == PhysicalCutKind::Sequential {
                    if previous_sequential_start
                        .is_some_and(|previous| child_interval.start < previous)
                    {
                        return Err(error(format!(
                            "physical cut {} sequential child event starts must be nondecreasing",
                            cut.id
                        )));
                    }
                    previous_sequential_start = Some(child_interval.start);
                }
            }
            physical_edges.push((cut.parent_event_id.as_str(), child.as_str()));
        }
        validate_text(&cut.lens, &format!("physical cut {} lens", cut.id))?;
        validate_optional_text(
            cut.query.as_deref(),
            &format!("physical cut {} query", cut.id),
        )?;
        validate_provenance(&cut.provenance, &format!("physical cut {}", cut.id))?;
        physical_cuts.insert(cut.id.as_str(), cut);
    }
    validate_dag(&event_ids, &physical_edges, "physical cut graph")?;

    if let Some(coverage) = &meaning_model.semantic_coverage {
        let mut unresolved_event_ids = BTreeSet::new();
        for unresolved in &coverage.unresolved_events {
            validate_identifier(
                &unresolved.event_id,
                "semantic coverage unresolved event id",
            )?;
            if !event_ids.contains(unresolved.event_id.as_str()) {
                return Err(error(format!(
                    "semantic coverage unresolved event {} names an unknown event",
                    unresolved.event_id
                )));
            }
            if !unresolved_event_ids.insert(unresolved.event_id.as_str()) {
                return Err(error(format!(
                    "duplicate semantic coverage unresolved event {}",
                    unresolved.event_id
                )));
            }
            validate_text(
                &unresolved.reason,
                &format!(
                    "semantic coverage unresolved event {} reason",
                    unresolved.event_id
                ),
            )?;
            validate_provenance(
                &unresolved.provenance,
                &format!("semantic coverage unresolved event {}", unresolved.event_id),
            )?;
        }
    }

    let mut event_referent_binding_ids = BTreeSet::new();
    for binding in &meaning_model.event_referent_bindings {
        validate_identifier(&binding.id, "event-referent binding id")?;
        if !event_referent_binding_ids.insert(binding.id.as_str()) {
            return Err(error(format!(
                "duplicate event-referent binding id {}",
                binding.id
            )));
        }
        let target_interval = match &binding.target {
            EventReferentBindingTarget::Event { event_id } => {
                validate_identifier(
                    event_id,
                    &format!("event-referent binding {} target event id", binding.id),
                )?;
                events
                    .get(event_id.as_str())
                    .ok_or_else(|| {
                        error(format!(
                            "event-referent binding {} names unknown event {event_id}",
                            binding.id
                        ))
                    })?
                    .interval
                    .as_ref()
            }
            EventReferentBindingTarget::Process { process_id } => {
                validate_identifier(
                    process_id,
                    &format!("event-referent binding {} target process id", binding.id),
                )?;
                if !processes.contains_key(process_id) {
                    return Err(error(format!(
                        "event-referent binding {} names unknown process {process_id}",
                        binding.id
                    )));
                }
                None
            }
        };
        let referent = referents.get(binding.referent_id.as_str()).ok_or_else(|| {
            error(format!(
                "event-referent binding {} names unknown referent {}",
                binding.id, binding.referent_id
            ))
        })?;
        validate_identifier(
            &binding.role,
            &format!("event-referent binding {} role", binding.id),
        )?;
        validate_text(
            &binding.binding_type,
            &format!("event-referent binding {} type", binding.id),
        )?;
        if let Some(interval) = &binding.interval {
            validate_interval(
                interval,
                &format!("event-referent binding {} interval", binding.id),
            )?;
            if target_interval
                .is_some_and(|event_interval| !interval_contains(event_interval, interval))
            {
                return Err(error(format!(
                    "event-referent binding {} interval exceeds the target event interval",
                    binding.id
                )));
            }
            if referent
                .interval
                .as_ref()
                .is_some_and(|identity_interval| !interval_contains(identity_interval, interval))
            {
                return Err(error(format!(
                    "event-referent binding {} interval exceeds the referent identity interval",
                    binding.id
                )));
            }
        } else if let (Some(event_interval), Some(referent_interval)) =
            (target_interval, &referent.interval)
        {
            if !intervals_overlap(event_interval, referent_interval) {
                return Err(error(format!(
                    "event-referent binding {} connects disjoint event and referent intervals",
                    binding.id
                )));
            }
        }
        super::validate_uncertainty(
            &binding.uncertainty,
            &format!("event-referent binding {} uncertainty", binding.id),
        )?;
        validate_provenance(
            &binding.provenance,
            &format!("event-referent binding {}", binding.id),
        )?;
        validate_authority(
            binding.authority.as_ref(),
            &format!("event-referent binding {} authority", binding.id),
        )?;
    }

    let normalized_cut_parents: BTreeSet<&str> = meaning_model
        .normalized_cuts
        .iter()
        .map(|cut| cut.parent_event_id.as_str())
        .collect();
    let mut realization_ids = BTreeSet::new();
    for realization in &meaning_model.realizations {
        validate_identifier(&realization.id, "realization id")?;
        if !realization_ids.insert(realization.id.as_str()) {
            return Err(error(format!(
                "duplicate realization id {}",
                realization.id
            )));
        }
        if !concept_ids.contains(realization.concept_id.as_str()) {
            return Err(error(format!(
                "realization {} names unknown concept {}",
                realization.id, realization.concept_id
            )));
        }
        if realization.roles.is_empty()
            && realization.referent_roles.is_empty()
            && realization.process_roles.is_empty()
        {
            return Err(error(format!(
                "realization {} requires at least one event, referent or process role",
                realization.id
            )));
        }
        let physical_role_count = realization
            .roles
            .len()
            .checked_add(realization.referent_roles.len())
            .and_then(|count| count.checked_add(realization.process_roles.len()))
            .ok_or_else(|| error("realization physical role count overflow"))?;
        if physical_role_count > MAX_MEANING_REALIZATION_BINDINGS
            || realization.parameters.len() > MAX_MEANING_REALIZATION_BINDINGS
        {
            return Err(error(format!(
                "realization {} role or parameter count exceeds {MAX_MEANING_REALIZATION_BINDINGS}",
                realization.id
            )));
        }
        for (role, event_id) in &realization.roles {
            validate_identifier(role, &format!("realization {} role", realization.id))?;
            if !event_ids.contains(event_id.as_str()) {
                return Err(error(format!(
                    "realization {} role {role} names unknown event {event_id}",
                    realization.id
                )));
            }
        }
        for (role, referent_id) in &realization.referent_roles {
            validate_identifier(
                role,
                &format!("realization {} referent role", realization.id),
            )?;
            if !referent_ids.contains(referent_id.as_str()) {
                return Err(error(format!(
                    "realization {} role {role} names unknown referent {referent_id}",
                    realization.id
                )));
            }
        }
        for (role, process_id) in &realization.process_roles {
            validate_identifier(
                role,
                &format!("realization {} process role", realization.id),
            )?;
            if !processes.contains_key(process_id) {
                return Err(error(format!(
                    "realization {} role {role} names unknown process {process_id}",
                    realization.id
                )));
            }
        }
        for parameter in realization.parameters.keys() {
            validate_identifier(
                parameter,
                &format!("realization {} parameter", realization.id),
            )?;
        }
        finite(
            realization.degree,
            &format!("realization {} degree", realization.id),
        )?;
        if !(0.0..=1.0).contains(&realization.degree) {
            return Err(error(format!(
                "realization {} degree must be in [0,1]",
                realization.id
            )));
        }
        super::validate_uncertainty(
            &realization.uncertainty,
            &format!("realization {} uncertainty", realization.id),
        )?;
        validate_provenance(
            &realization.provenance,
            &format!("realization {}", realization.id),
        )?;
        validate_text(
            &realization.viewpoint,
            &format!("realization {} viewpoint", realization.id),
        )?;
        validate_authority(
            realization.authority.as_ref(),
            &format!("realization {} authority", realization.id),
        )?;
        let abstract_cut = match &realization.abstract_cut_id {
            Some(cut_id) => Some(abstract_cuts.get(cut_id.as_str()).ok_or_else(|| {
                error(format!(
                    "realization {} names unknown abstract cut {cut_id}",
                    realization.id
                ))
            })?),
            None => None,
        };
        let normalized_definition = realization.degree == 1.0
            && realization
                .roles
                .values()
                .any(|event_id| normalized_cut_parents.contains(event_id.as_str()));
        if realization.purpose == RealizationPurpose::Define
            && abstract_cut.is_none()
            && !normalized_definition
        {
            return Err(error(format!(
                "define realization {} requires an abstract_cut_id or a role-bound canonical Event with a normalized Cut and degree 1",
                realization.id
            )));
        }
        if let Some(cut) = abstract_cut {
            let concept_is_in_cut = cut.parent_concept_id == realization.concept_id
                || (realization.purpose == RealizationPurpose::Describe
                    && cut.child_concept_ids.contains(&realization.concept_id));
            if !concept_is_in_cut {
                return Err(error(format!(
                    "realization {} concept is not compatible with abstract cut {}",
                    realization.id, cut.id
                )));
            }
        }
        if let Some(cut_id) = &realization.physical_cut_id {
            let cut = physical_cuts.get(cut_id.as_str()).ok_or_else(|| {
                error(format!(
                    "realization {} names unknown physical cut {cut_id}",
                    realization.id
                ))
            })?;
            if !realization.roles.values().any(|event_id| {
                event_id == &cut.parent_event_id || cut.child_event_ids.contains(event_id)
            }) {
                return Err(error(format!(
                    "realization {} has no role in physical cut {cut_id}",
                    realization.id
                )));
            }
        }
    }
    if meaning_model
        .semantic_coverage
        .as_ref()
        .is_some_and(|coverage| coverage.mode == SemanticCoverageMode::Strict)
    {
        let orphaned = classify_semantic_coverage(meaning_model).orphaned;
        if !orphaned.is_empty() {
            return Err(error(format!(
                "semantic coverage strict mode found {} orphaned events: {}; each declared Meaning Model event must be directly named by a nonzero-degree realization, inherited through a realization-bound physical cut, or explicitly listed in semantic_coverage.unresolved_events",
                orphaned.len(),
                orphaned.into_iter().collect::<Vec<_>>().join(", ")
            )));
        }
    }
    Ok(())
}

#[cfg(test)]
pub(crate) fn test_meaning_model_fixture() -> MeaningModelDefinition {
    fn concept(id: &str) -> ConceptDefinition {
        ConceptDefinition {
            id: id.to_owned(),
            label: Some(id.replace('-', " ")),
            differentia: vec![],
            boundary: None,
            state_schema: BTreeMap::new(),
            direction_families: vec![],
            observation_methods: vec![],
            provenance: vec!["unit-test".to_owned()],
            withdrawn: None,
        }
    }
    fn event(id: &str, boundary: &str, process_id: &str) -> MeaningEventDefinition {
        MeaningEventDefinition {
            levels: Vec::new(),
            id: id.to_owned(),
            boundary: boundary.to_owned(),
            description: None,
            interval: Some(EventInterval {
                start: 0.0,
                end: 10.0,
            }),
            process_ids: vec![process_id.to_owned()],
            observation_process_ids: vec![],
            participants: BTreeMap::new(),
            substrate: None,
            region: None,
            provenance: vec!["unit-test".to_owned()],
        }
    }
    fn referent(id: &str, boundary: &str) -> ReferentDefinition {
        ReferentDefinition {
            id: id.to_owned(),
            boundary: boundary.to_owned(),
            continuity_criterion: "stable authored identity over the fixture interval".to_owned(),
            interval: Some(EventInterval {
                start: 0.0,
                end: 10.0,
            }),
            lifecycle_event_id: None,
            uncertainty: ClaimUncertainty::Unknown,
            provenance: vec!["unit-test".to_owned()],
            authority: None,
        }
    }

    let mut social_process = concept("social-process");
    social_process.direction_families = vec!["interaction".to_owned()];
    let mut love = concept("love");
    love.differentia = vec!["other-directed valuation".to_owned()];
    love.boundary = Some("bounded relationship history".to_owned());
    love.state_schema
        .insert("intensity".to_owned(), "bounded_scalar".to_owned());
    love.observation_methods = vec!["reported and behavioral evidence".to_owned()];
    let mut relationship = event(
        "relationship-event",
        "one accepted relationship history",
        "family.pressure",
    );
    relationship.participants = BTreeMap::from([
        ("person_a".to_owned(), "alice".to_owned()),
        ("person_b".to_owned(), "bob".to_owned()),
    ]);
    relationship.substrate = Some("interpersonal interaction".to_owned());
    relationship.region = Some("shared social context".to_owned());
    let mut relationship_referent = referent(
        "relationship-referent",
        "the bounded relationship group in this fixture",
    );
    relationship_referent.lifecycle_event_id = Some("relationship-event".to_owned());
    MeaningModelDefinition {
        schema: MEANING_MODEL_SCHEMA.to_owned(),
        concepts: vec![concept("trust"), love, concept("care"), social_process],
        abstract_relations: vec![AbstractRelationDefinition {
            id: "social-process-specializes-to-love".to_owned(),
            source_concept_id: "social-process".to_owned(),
            target_concept_id: "love".to_owned(),
            kind: AbstractRelationKind::Specialization,
            label: None,
            provenance: vec!["unit-test".to_owned()],
            withdrawn: None,
        }],
        abstract_cuts: vec![AbstractCutDefinition {
            id: "love-components".to_owned(),
            parent_concept_id: "love".to_owned(),
            child_concept_ids: vec!["trust".to_owned(), "care".to_owned()],
            lens: "relationship dynamics".to_owned(),
            query: Some("what sustains this relationship?".to_owned()),
            provenance: vec!["unit-test".to_owned()],
            withdrawn: None,
        }],
        referents: vec![
            referent("bob", "the fixture person Bob"),
            relationship_referent,
            referent("alice", "the fixture person Alice"),
        ],
        encapsulation_cuts: vec![EncapsulationCutDefinition {
            id: "relationship-members".to_owned(),
            parent_referent_id: "relationship-referent".to_owned(),
            children: vec![
                EncapsulationChildDefinition {
                    relation: "member".to_owned(),
                    referent_id: "bob".to_owned(),
                    interval: Some(EventInterval {
                        start: 0.0,
                        end: 10.0,
                    }),
                    uncertainty: ClaimUncertainty::Unknown,
                    provenance: vec!["unit-test".to_owned()],
                    authority: None,
                },
                EncapsulationChildDefinition {
                    relation: "member".to_owned(),
                    referent_id: "alice".to_owned(),
                    interval: Some(EventInterval {
                        start: 0.0,
                        end: 10.0,
                    }),
                    uncertainty: ClaimUncertainty::Exact,
                    provenance: vec!["unit-test".to_owned()],
                    authority: None,
                },
            ],
            lens: "relationship membership".to_owned(),
            query: Some("who participates in this relationship?".to_owned()),
            resolution: Some("named people".to_owned()),
            residual: Some("other social context remains unresolved".to_owned()),
            uncertainty: ClaimUncertainty::Unknown,
            provenance: vec!["unit-test".to_owned()],
            authority: None,
        }],
        events: vec![
            event(
                "trust-event",
                "trust over the interval",
                "person.error_propensity",
            ),
            relationship,
            event("repair-event", "one repair phase", "person.regime"),
            event("care-event", "care over the interval", "person.stress"),
        ],
        event_relations: vec![EventRelationDefinition {
            id: "trust-enables-repair".to_owned(),
            source_event_id: "trust-event".to_owned(),
            target_event_id: "repair-event".to_owned(),
            kind: EventRelationKind::Enables,
            description: Some(
                "established trust makes the authored repair phase possible".to_owned(),
            ),
            uncertainty: ClaimUncertainty::StandardDeviation { value: 0.1 },
            provenance: vec!["unit-test".to_owned()],
            authority: Some(ClaimAuthority {
                source: "fixture-author".to_owned(),
                weight: 0.8,
            }),
            forecast_answer: None,
        }],
        event_referent_bindings: vec![
            EventReferentBinding {
                id: "relationship-person-b".to_owned(),
                target: EventReferentBindingTarget::Event {
                    event_id: "relationship-event".to_owned(),
                },
                role: "person_b".to_owned(),
                referent_id: "bob".to_owned(),
                binding_type: "participant".to_owned(),
                interval: Some(EventInterval {
                    start: 0.0,
                    end: 10.0,
                }),
                uncertainty: ClaimUncertainty::Exact,
                provenance: vec!["unit-test".to_owned()],
                authority: None,
            },
            EventReferentBinding {
                id: "relationship-person-a".to_owned(),
                target: EventReferentBindingTarget::Event {
                    event_id: "relationship-event".to_owned(),
                },
                role: "person_a".to_owned(),
                referent_id: "alice".to_owned(),
                binding_type: "participant".to_owned(),
                interval: Some(EventInterval {
                    start: 0.0,
                    end: 10.0,
                }),
                uncertainty: ClaimUncertainty::Exact,
                provenance: vec!["unit-test".to_owned()],
                authority: None,
            },
            EventReferentBinding {
                id: "relationship-state".to_owned(),
                target: EventReferentBindingTarget::Process {
                    process_id: "family.pressure".to_owned(),
                },
                role: "state".to_owned(),
                referent_id: "relationship-referent".to_owned(),
                binding_type: "coordinate".to_owned(),
                interval: Some(EventInterval {
                    start: 0.0,
                    end: 10.0,
                }),
                uncertainty: ClaimUncertainty::Unknown,
                provenance: vec!["unit-test".to_owned()],
                authority: None,
            },
        ],
        physical_cuts: vec![
            PhysicalCutDefinition {
                id: "relationship-sequence".to_owned(),
                parent_event_id: "care-event".to_owned(),
                child_event_ids: vec!["trust-event".to_owned(), "repair-event".to_owned()],
                kind: PhysicalCutKind::Sequential,
                lens: "repair sequence".to_owned(),
                query: None,
                provenance: vec!["unit-test".to_owned()],
            },
            PhysicalCutDefinition {
                id: "relationship-components".to_owned(),
                parent_event_id: "relationship-event".to_owned(),
                child_event_ids: vec!["trust-event".to_owned(), "care-event".to_owned()],
                kind: PhysicalCutKind::Parallel,
                lens: "coactive relationship processes".to_owned(),
                query: None,
                provenance: vec!["unit-test".to_owned()],
            },
        ],
        realizations: vec![
            RealizationRecord {
                id: "describe-trust".to_owned(),
                concept_id: "trust".to_owned(),
                purpose: RealizationPurpose::Describe,
                abstract_cut_id: Some("love-components".to_owned()),
                physical_cut_id: None,
                roles: BTreeMap::from([("observed".to_owned(), "trust-event".to_owned())]),
                referent_roles: BTreeMap::from([("subject".to_owned(), "alice".to_owned())]),
                process_roles: BTreeMap::new(),
                parameters: BTreeMap::new(),
                degree: 0.7,
                uncertainty: ClaimUncertainty::Interval {
                    lower: 0.6,
                    upper: 0.8,
                },
                provenance: vec!["unit-test".to_owned()],
                viewpoint: "relationship-observer".to_owned(),
                authority: None,
            },
            RealizationRecord {
                id: "define-love".to_owned(),
                concept_id: "love".to_owned(),
                purpose: RealizationPurpose::Define,
                abstract_cut_id: Some("love-components".to_owned()),
                physical_cut_id: Some("relationship-components".to_owned()),
                roles: BTreeMap::from([(
                    "canonical_model".to_owned(),
                    "relationship-event".to_owned(),
                )]),
                referent_roles: BTreeMap::from([
                    ("person_a".to_owned(), "alice".to_owned()),
                    ("person_b".to_owned(), "bob".to_owned()),
                ]),
                process_roles: BTreeMap::new(),
                parameters: BTreeMap::from([
                    ("culture".to_owned(), serde_json::json!("fixture")),
                    ("minimum_fit".to_owned(), serde_json::json!(0.5)),
                ]),
                degree: 0.9,
                uncertainty: ClaimUncertainty::StandardDeviation { value: 0.05 },
                provenance: vec!["unit-test".to_owned()],
                viewpoint: "canonical-author".to_owned(),
                authority: Some(ClaimAuthority {
                    source: "fixture-author".to_owned(),
                    weight: 0.8,
                }),
            },
        ],
        semantic_coverage: None,
        normalized_cuts: vec![],
        temporal_cut_recompositions: vec![],
        context_roots: vec![],
        importance_scales: vec![],
        event_importance: vec![],
        cause_questions: vec![],
        cause_assessments: vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{
        AxisDefinition, NumericBounds, ProcessType, ProcessUpdateMode, ProcessValue,
    };

    fn test_process(id: &str) -> ProcessDefinition {
        ProcessDefinition {
            interval: None,
            id: id.to_owned(),
            value_type: ProcessType::Scalar {
                bounds: NumericBounds {
                    minimum: -10.0,
                    maximum: 10.0,
                },
            },
            initial_value: ProcessValue::Scalar(0.0),
            uncertainty: ClaimUncertainty::Unknown,
            provenance: vec!["unit-test".to_owned()],
            axes: vec![AxisDefinition {
                id: "value".to_owned(),
                unit: None,
            }],
            unit: None,
            reference_frame: None,
            scale: BTreeMap::new(),
            support: vec!["meaning validation test".to_owned()],
            access_scopes: vec![],
            update_mode: ProcessUpdateMode::Static,
        }
    }

    fn test_processes() -> BTreeMap<String, ProcessDefinition> {
        [
            "family.pressure",
            "person.error_propensity",
            "person.regime",
            "person.stress",
        ]
        .into_iter()
        .map(|id| (id.to_owned(), test_process(id)))
        .collect()
    }

    fn failure(meaning_model: MeaningModelDefinition) -> String {
        validate_meaning_model(&meaning_model, &test_processes())
            .unwrap_err()
            .0
    }

    fn coverage(
        mode: SemanticCoverageMode,
        unresolved_events: Vec<UnresolvedSemanticEvent>,
    ) -> SemanticCoverageDefinition {
        SemanticCoverageDefinition {
            mode,
            unresolved_events,
        }
    }

    fn unresolved(event_id: &str) -> UnresolvedSemanticEvent {
        UnresolvedSemanticEvent {
            event_id: event_id.to_owned(),
            reason: "meaning remains deliberately unresolved at this fixture resolution".to_owned(),
            provenance: vec!["unit-test".to_owned()],
        }
    }

    #[test]
    fn normalization_preserves_sequential_order_and_canonicalizes_sets() {
        let mut meaning_model = test_meaning_model_fixture();
        normalize_meaning_model(&mut meaning_model);
        assert_eq!(
            meaning_model.abstract_cuts[0].child_concept_ids,
            ["care", "trust"]
        );
        assert_eq!(
            meaning_model
                .referents
                .iter()
                .map(|referent| referent.id.as_str())
                .collect::<Vec<_>>(),
            ["alice", "bob", "relationship-referent"]
        );
        assert_eq!(
            meaning_model.encapsulation_cuts[0]
                .children
                .iter()
                .map(|child| child.referent_id.as_str())
                .collect::<Vec<_>>(),
            ["alice", "bob"]
        );
        assert_eq!(
            meaning_model
                .event_referent_bindings
                .iter()
                .map(|binding| binding.id.as_str())
                .collect::<Vec<_>>(),
            [
                "relationship-person-a",
                "relationship-person-b",
                "relationship-state"
            ]
        );
        let parallel = meaning_model
            .physical_cuts
            .iter()
            .find(|cut| cut.kind == PhysicalCutKind::Parallel)
            .unwrap();
        assert_eq!(parallel.child_event_ids, ["care-event", "trust-event"]);
        let sequential = meaning_model
            .physical_cuts
            .iter()
            .find(|cut| cut.kind == PhysicalCutKind::Sequential)
            .unwrap();
        assert_eq!(sequential.child_event_ids, ["trust-event", "repair-event"]);
    }

    #[test]
    fn event_relations_are_validated_normalized_and_summarized_as_static_claims() {
        let mut meaning_model = test_meaning_model_fixture();
        meaning_model.event_relations.push(EventRelationDefinition {
            id: "care-constrains-repair".to_owned(),
            source_event_id: "care-event".to_owned(),
            target_event_id: "repair-event".to_owned(),
            kind: EventRelationKind::Constrains,
            description: None,
            uncertainty: ClaimUncertainty::Exact,
            provenance: vec!["unit-test".to_owned()],
            authority: None,
            forecast_answer: None,
        });
        meaning_model.event_relations.reverse();

        validate_meaning_model(&meaning_model, &test_processes()).unwrap();
        normalize_meaning_model(&mut meaning_model);
        assert_eq!(
            meaning_model
                .event_relations
                .iter()
                .map(|relation| relation.id.as_str())
                .collect::<Vec<_>>(),
            ["care-constrains-repair", "trust-enables-repair"]
        );
        let summary = meaning_model.summary();
        assert_eq!(summary.event_relation_count, 2);
        assert_eq!(
            summary.event_relation_ids,
            ["care-constrains-repair", "trust-enables-repair"]
        );
    }

    #[test]
    fn event_relations_reject_invalid_ids_references_text_and_claim_metadata() {
        let mut duplicate = test_meaning_model_fixture();
        let repeated = duplicate.event_relations[0].clone();
        duplicate.event_relations.push(repeated);
        assert!(failure(duplicate).contains("duplicate event relation id"));

        let mut self_relation = test_meaning_model_fixture();
        self_relation.event_relations[0].target_event_id = "trust-event".to_owned();
        assert!(failure(self_relation).contains("must connect distinct events"));

        let mut dangling_source = test_meaning_model_fixture();
        dangling_source.event_relations[0].source_event_id = "missing-event".to_owned();
        assert!(failure(dangling_source).contains("unknown source event missing-event"));

        let mut dangling_target = test_meaning_model_fixture();
        dangling_target.event_relations[0].target_event_id = "missing-event".to_owned();
        assert!(failure(dangling_target).contains("unknown target event missing-event"));

        let mut unlabeled_other = test_meaning_model_fixture();
        unlabeled_other.event_relations[0].kind = EventRelationKind::Other;
        unlabeled_other.event_relations[0].description = None;
        assert!(failure(unlabeled_other).contains("kind other requires a description"));

        let mut blank_description = test_meaning_model_fixture();
        blank_description.event_relations[0].description = Some(" ".to_owned());
        assert!(failure(blank_description).contains("description must be nonempty and bounded"));

        let mut invalid_uncertainty = test_meaning_model_fixture();
        invalid_uncertainty.event_relations[0].uncertainty =
            ClaimUncertainty::StandardDeviation { value: -0.1 };
        assert!(failure(invalid_uncertainty).contains("uncertainty is negative"));

        let mut missing_provenance = test_meaning_model_fixture();
        missing_provenance.event_relations[0].provenance.clear();
        assert!(failure(missing_provenance).contains("requires nonempty provenance"));

        let mut invalid_authority = test_meaning_model_fixture();
        invalid_authority.event_relations[0].authority = Some(ClaimAuthority {
            source: " ".to_owned(),
            weight: 0.5,
        });
        assert!(failure(invalid_authority).contains("source must be nonempty and bounded"));
    }

    fn with_direction_cut(mut meaning_model: MeaningModelDefinition) -> MeaningModelDefinition {
        meaning_model.normalized_cuts.push(NormalizedCutDefinition {
            id: "care-direction".to_owned(),
            parent_event_id: "care-event".to_owned(),
            question: "Where does care go next?".to_owned(),
            unit: "continuation".to_owned(),
            answers: vec![
                NormalizedCutAnswer {
                    key: "repair".to_owned(),
                    weight: 0.7,
                    meaning: None,
                    refers_to: None,
                },
                NormalizedCutAnswer {
                    key: NORMALIZED_CUT_REMAINDER_KEY.to_owned(),
                    weight: 0.3,
                    meaning: None,
                    refers_to: None,
                },
            ],
            conditioning: None,
            provenance: vec!["unit-test".to_owned()],
            withdrawn: None,
        });
        meaning_model
    }

    fn realized(answer_key: &str) -> EventRelationDefinition {
        EventRelationDefinition {
            id: format!("care-realizes-{answer_key}"),
            source_event_id: "care-event".to_owned(),
            target_event_id: "repair-event".to_owned(),
            kind: EventRelationKind::RealizesForecast,
            description: None,
            uncertainty: ClaimUncertainty::Exact,
            provenance: vec!["unit-test".to_owned()],
            authority: None,
            forecast_answer: Some(ForecastAnswerReference {
                cut_id: "care-direction".to_owned(),
                answer_key: answer_key.to_owned(),
            }),
        }
    }

    #[test]
    fn realizes_forecast_links_a_direction_cut_answer_to_its_continuation() {
        let mut named = with_direction_cut(test_meaning_model_fixture());
        named.event_relations.push(realized("repair"));
        validate_meaning_model(&named, &test_processes()).unwrap();

        let mut remainder = with_direction_cut(test_meaning_model_fixture());
        remainder
            .event_relations
            .push(realized(NORMALIZED_CUT_REMAINDER_KEY));
        validate_meaning_model(&remainder, &test_processes()).unwrap();

        let json = serde_json::to_value(&named.event_relations[1]).unwrap();
        assert_eq!(json["kind"], "realizes_forecast");
        assert_eq!(json["forecast_answer"]["cut_id"], "care-direction");
        let plain = serde_json::to_value(&named.event_relations[0]).unwrap();
        assert!(
            plain.get("forecast_answer").is_none(),
            "absent references stay out of existing model hashes"
        );
    }

    #[test]
    fn withdrawn_records_stay_as_history_and_current_records_cannot_depend_on_them() {
        let withdrawal = |replacements: &[&str]| {
            Some(RecordWithdrawal {
                reason: "The reviewer showed this question mixed a change with a level.".to_owned(),
                superseded_by: replacements.iter().map(|id| (*id).to_owned()).collect(),
            })
        };
        // A withdrawn Cut keeps its weights and may name its replacement.
        let mut model = with_direction_cut(test_meaning_model_fixture());
        let mut replacement = model.normalized_cuts[0].clone();
        replacement.id = "care-direction-v2".to_owned();
        model.normalized_cuts.push(replacement);
        model.normalized_cuts[0].withdrawn = withdrawal(&["care-direction-v2"]);
        validate_meaning_model(&model, &test_processes()).unwrap();
        let json = serde_json::to_value(&model.normalized_cuts[0]).unwrap();
        assert_eq!(json["withdrawn"]["superseded_by"][0], "care-direction-v2");
        let current = serde_json::to_value(&model.normalized_cuts[1]).unwrap();
        assert!(
            current.get("withdrawn").is_none(),
            "absent withdrawals stay out of existing model hashes"
        );

        let mut unknown = model.clone();
        unknown.normalized_cuts[0].withdrawn = withdrawal(&["nope"]);
        assert!(failure(unknown).contains("withdrawal names invalid replacement nope"));
        let mut own = model.clone();
        own.normalized_cuts[0].withdrawn = withdrawal(&["care-direction"]);
        assert!(failure(own).contains("invalid replacement care-direction"));
        let mut blank = model.clone();
        blank.normalized_cuts[0].withdrawn.as_mut().unwrap().reason = " ".to_owned();
        assert!(failure(blank).contains("withdrawal reason must be nonempty and bounded"));

        // A current Cut may not divide an answer of a withdrawn one.
        let mut conditioned = model.clone();
        conditioned.normalized_cuts[1].conditioning = Some(NormalizedCutCondition {
            cut_id: "care-direction".to_owned(),
            answer_key: "repair".to_owned(),
        });
        assert!(failure(conditioned).contains("conditions on withdrawn cut care-direction"));

        // A withdrawn concept stays; a current opening may not divide it or into it.
        let mut concepts = test_meaning_model_fixture();
        concepts.concepts.push(ConceptDefinition {
            id: "attentive-care".to_owned(),
            ..concepts.concepts[2].clone()
        });
        let care = concepts
            .concepts
            .iter_mut()
            .find(|concept| concept.id == "care")
            .unwrap();
        care.withdrawn = withdrawal(&["attentive-care"]);
        assert!(failure(concepts.clone())
            .contains("abstract cut love-components names withdrawn concept care"));
        concepts.abstract_cuts[0].withdrawn = withdrawal(&[]);
        validate_meaning_model(&concepts, &test_processes()).unwrap();
    }

    #[test]
    fn realizes_forecast_rejects_missing_misplaced_unknown_and_repeated_references() {
        let mut missing = with_direction_cut(test_meaning_model_fixture());
        let mut relation = realized("repair");
        relation.forecast_answer = None;
        missing.event_relations.push(relation);
        assert!(failure(missing).contains("realizes_forecast requires forecast_answer"));

        let mut wrong_kind = with_direction_cut(test_meaning_model_fixture());
        let mut relation = realized("repair");
        relation.kind = EventRelationKind::Causes;
        wrong_kind.event_relations.push(relation);
        assert!(failure(wrong_kind)
            .contains("forecast_answer is only valid for kind realizes_forecast"));

        let mut unknown_cut = with_direction_cut(test_meaning_model_fixture());
        let mut relation = realized("repair");
        relation.forecast_answer.as_mut().unwrap().cut_id = "missing-cut".to_owned();
        unknown_cut.event_relations.push(relation);
        assert!(failure(unknown_cut).contains("realizes unknown Cut missing-cut"));

        let mut wrong_source = with_direction_cut(test_meaning_model_fixture());
        let mut relation = realized("repair");
        relation.source_event_id = "trust-event".to_owned();
        wrong_source.event_relations.push(relation);
        assert!(failure(wrong_source)
            .contains("must start at Cut care-direction's parent event care-event"));

        let mut unknown_answer = with_direction_cut(test_meaning_model_fixture());
        unknown_answer.event_relations.push(realized("abandon"));
        assert!(
            failure(unknown_answer).contains("names unknown answer abandon of Cut care-direction")
        );

        let mut repeated = with_direction_cut(test_meaning_model_fixture());
        repeated.event_relations.push(realized("repair"));
        repeated
            .event_relations
            .push(realized(NORMALIZED_CUT_REMAINDER_KEY));
        assert!(failure(repeated)
            .contains("Cut care-direction has more than one realized continuation"));
    }

    fn causal(
        id: &str,
        source: &str,
        target: &str,
        kind: EventRelationKind,
    ) -> EventRelationDefinition {
        EventRelationDefinition {
            id: id.to_owned(),
            source_event_id: source.to_owned(),
            target_event_id: target.to_owned(),
            kind,
            description: None,
            uncertainty: ClaimUncertainty::Unknown,
            provenance: vec!["unit-test".to_owned()],
            authority: None,
            forecast_answer: None,
        }
    }

    fn cause(
        id: &str,
        relation_id: &str,
        role: Option<CauseRole>,
        without: f64,
    ) -> CauseAssessmentDefinition {
        CauseAssessmentDefinition {
            id: id.to_owned(),
            question_id: "why.repair".to_owned(),
            relation_id: relation_id.to_owned(),
            role,
            without,
            without_band: None,
            removed_with: vec![],
            reason: Some("unit test".to_owned()),
            provenance: vec!["unit-test".to_owned()],
        }
    }

    // Why did the repair come, rather than the relationship ending? Trust made it possible, care set it off and the
    // strain stood in its way; without trust and care together it would almost certainly not have come.
    fn with_causes(mut meaning_model: MeaningModelDefinition) -> MeaningModelDefinition {
        meaning_model.event_relations.push(causal(
            "care-causes-repair",
            "care-event",
            "repair-event",
            EventRelationKind::Causes,
        ));
        meaning_model.event_relations.push(causal(
            "strain-constrains-repair",
            "relationship-event",
            "repair-event",
            EventRelationKind::Constrains,
        ));
        meaning_model.cause_questions.push(CauseQuestionDefinition {
            id: "why.repair".to_owned(),
            outcome_event_id: "repair-event".to_owned(),
            contrast: "rather than the relationship ending".to_owned(),
            measure: CauseMeasure::Probability,
            actual: 0.8,
            holder: "modeler".to_owned(),
            evidence_cutoff: Some(2026.0),
            reason: Some("unit test".to_owned()),
            provenance: vec!["unit-test".to_owned()],
        });
        meaning_model.cause_assessments.push(cause(
            "cause.trust",
            "trust-enables-repair",
            Some(CauseRole::Enabling),
            0.1,
        ));
        meaning_model.cause_assessments.push(cause(
            "cause.care",
            "care-causes-repair",
            Some(CauseRole::Trigger),
            0.5,
        ));
        meaning_model.cause_assessments.push(cause(
            "cause.strain",
            "strain-constrains-repair",
            Some(CauseRole::Hindering),
            0.95,
        ));
        let mut joint = cause("cause.trust-and-care", "trust-enables-repair", None, 0.02);
        joint.removed_with = vec!["care-causes-repair".to_owned()];
        joint.without_band = Some(CauseValueBand {
            lower: 0.0,
            upper: 0.1,
        });
        meaning_model.cause_assessments.push(joint);
        meaning_model
    }

    #[test]
    fn causes_are_read_against_a_contrast_on_one_measure_without_each_cause() {
        let mut meaning_model = with_causes(test_meaning_model_fixture());
        validate_meaning_model(&meaning_model, &test_processes()).unwrap();
        normalize_meaning_model(&mut meaning_model);
        assert_eq!(
            meaning_model
                .cause_assessments
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            [
                "cause.care",
                "cause.strain",
                "cause.trust",
                "cause.trust-and-care"
            ]
        );
        let json = serde_json::to_value(&meaning_model).unwrap();
        assert_eq!(json["cause_questions"][0]["measure"]["kind"], "probability");
        assert_eq!(
            json["cause_questions"][0]["contrast"],
            "rather than the relationship ending"
        );
        assert_eq!(json["cause_assessments"][0]["role"], "trigger");
        assert_eq!(
            json["cause_assessments"][3]["removed_with"][0],
            "care-causes-repair"
        );
        assert!(
            json["cause_assessments"][0].get("removed_with").is_none(),
            "an assessment of one cause omits removed_with"
        );
        let round: MeaningModelDefinition = serde_json::from_value(json).unwrap();
        assert_eq!(round, meaning_model);
        // A model without causes serializes as before, so its hash is unchanged.
        let plain = serde_json::to_value(test_meaning_model_fixture()).unwrap();
        assert!(plain.get("cause_questions").is_none() && plain.get("cause_assessments").is_none());

        // An amount of the outcome, in a process's unit; the same holder may ask on another measure.
        let mut amount = with_causes(test_meaning_model_fixture());
        let mut points = amount.cause_questions[0].clone();
        points.id = "why.repair.points".to_owned();
        points.measure = CauseMeasure::Amount {
            unit: "points of family pressure".to_owned(),
            process_id: Some("family.pressure".to_owned()),
        };
        points.actual = 6.0;
        amount.cause_questions.push(points);
        let mut by_points = cause(
            "cause.care.points",
            "care-causes-repair",
            Some(CauseRole::Trigger),
            2.0,
        );
        by_points.question_id = "why.repair.points".to_owned();
        amount.cause_assessments.push(by_points);
        validate_meaning_model(&amount, &test_processes()).unwrap();
        let json = serde_json::to_value(&amount.cause_questions[1]).unwrap();
        assert_eq!(json["measure"]["kind"], "amount");
        assert_eq!(json["measure"]["process_id"], "family.pressure");
    }

    #[test]
    fn cause_measure_identity_includes_its_process() {
        let mut model = with_causes(test_meaning_model_fixture());
        model.cause_assessments.clear();
        model.cause_questions[0].measure = CauseMeasure::Amount {
            unit: "points".to_owned(),
            process_id: Some("family.pressure".to_owned()),
        };
        let mut second = model.cause_questions[0].clone();
        second.id = "why.repair.stress".to_owned();
        second.measure = CauseMeasure::Amount {
            unit: "points".to_owned(),
            process_id: Some("person.stress".to_owned()),
        };
        model.cause_questions.push(second.clone());
        validate_meaning_model(&model, &test_processes()).unwrap();
        let mut unbound = second.clone();
        unbound.id = "why.repair.points".to_owned();
        unbound.measure = CauseMeasure::Amount {
            unit: "points".to_owned(),
            process_id: None,
        };
        model.cause_questions.push(unbound);
        validate_meaning_model(&model, &test_processes()).unwrap();
        second.id = "why.repair.stress.twice".to_owned();
        model.cause_questions.push(second);
        assert!(failure(model).contains("already asks why repair-event"));
    }

    #[test]
    fn causes_removed_together_name_each_event_once() {
        let mut model = with_causes(test_meaning_model_fixture());
        model.event_relations.push(causal(
            "trust-causes-repair",
            "trust-event",
            "repair-event",
            EventRelationKind::Causes,
        ));
        model.event_relations.push(causal(
            "care-enables-repair",
            "care-event",
            "repair-event",
            EventRelationKind::Enables,
        ));
        model.cause_assessments[3].removed_with = vec!["trust-causes-repair".to_owned()];
        assert!(
            failure(model.clone()).contains("removes cause event trust-event together with itself")
        );
        model.cause_assessments[3].removed_with = vec![
            "care-causes-repair".to_owned(),
            "care-enables-repair".to_owned(),
        ];
        assert!(
            failure(model.clone()).contains("names cause event care-event twice in removed_with")
        );
        model.cause_assessments[3].removed_with = vec!["care-enables-repair".to_owned()];
        validate_meaning_model(&model, &test_processes()).unwrap();
    }

    #[test]
    fn causes_reject_wrong_directions_unknown_records_and_second_readings() {
        let mut unknown_outcome = with_causes(test_meaning_model_fixture());
        unknown_outcome.cause_questions[0].outcome_event_id = "nothing".to_owned();
        assert!(failure(unknown_outcome).contains("names unknown outcome event nothing"));

        let mut not_probability = with_causes(test_meaning_model_fixture());
        not_probability.cause_questions[0].actual = 1.5;
        assert!(failure(not_probability).contains("must lie between 0 and 1; got 1.5"));

        let mut negative_amount = with_causes(test_meaning_model_fixture());
        negative_amount.cause_assessments.clear();
        negative_amount.cause_questions[0].measure = CauseMeasure::Amount {
            unit: "years".to_owned(),
            process_id: None,
        };
        negative_amount.cause_questions[0].actual = -2.0;
        assert!(failure(negative_amount).contains("must be nonnegative; got -2"));

        let mut unknown_process = with_causes(test_meaning_model_fixture());
        unknown_process.cause_questions[0].measure = CauseMeasure::Amount {
            unit: "years".to_owned(),
            process_id: Some("person.age".to_owned()),
        };
        assert!(failure(unknown_process).contains("names unknown process person.age"));

        let mut asked_twice = with_causes(test_meaning_model_fixture());
        let mut again = asked_twice.cause_questions[0].clone();
        again.id = "why.repair.again".to_owned();
        asked_twice.cause_questions.push(again);
        assert!(failure(asked_twice).contains("already asks why repair-event came about rather than \"rather than the relationship ending\""));

        let mut unknown_question = with_causes(test_meaning_model_fixture());
        unknown_question.cause_assessments[0].question_id = "why.nothing".to_owned();
        assert!(failure(unknown_question).contains("names unknown cause question why.nothing"));

        let mut unknown_relation = with_causes(test_meaning_model_fixture());
        unknown_relation.cause_assessments[0].relation_id = "nothing-causes-repair".to_owned();
        assert!(failure(unknown_relation)
            .contains("names unknown event relation nothing-causes-repair"));

        let mut not_a_cause = with_causes(test_meaning_model_fixture());
        not_a_cause.event_relations.push(causal(
            "care-about-repair",
            "care-event",
            "repair-event",
            EventRelationKind::About,
        ));
        not_a_cause
            .cause_assessments
            .push(cause("cause.about", "care-about-repair", None, 0.5));
        assert!(failure(not_a_cause).contains("of kind about, which names no cause"));

        let mut elsewhere = with_causes(test_meaning_model_fixture());
        elsewhere.event_relations.push(causal(
            "repair-causes-care",
            "repair-event",
            "care-event",
            EventRelationKind::Causes,
        ));
        elsewhere
            .cause_assessments
            .push(cause("cause.elsewhere", "repair-causes-care", None, 0.5));
        assert!(failure(elsewhere)
            .contains("ends at care-event, not at question why.repair's outcome repair-event"));

        let mut hindering_cause = with_causes(test_meaning_model_fixture());
        hindering_cause.cause_assessments[1].role = Some(CauseRole::Hindering);
        assert!(failure(hindering_cause)
            .contains("role hindering does not fit relation care-causes-repair of kind causes"));

        let mut enabling_obstacle = with_causes(test_meaning_model_fixture());
        enabling_obstacle.cause_assessments[2].role = Some(CauseRole::Enabling);
        assert!(failure(enabling_obstacle).contains(
            "role enabling does not fit relation strain-constrains-repair of kind constrains"
        ));

        let mut raises = with_causes(test_meaning_model_fixture());
        raises.cause_assessments[1].without = 0.9;
        assert!(failure(raises).contains("above the actual 0.8; a cause whose absence would make the outcome likelier or larger stands in its way"));

        let mut lowers = with_causes(test_meaning_model_fixture());
        lowers.cause_assessments[2].without = 0.5;
        assert!(failure(lowers).contains("below the actual 0.8; a cause whose absence would make the outcome less likely or smaller brings it about"));

        let mut out_of_band = with_causes(test_meaning_model_fixture());
        out_of_band.cause_assessments[3].without_band = Some(CauseValueBand {
            lower: 0.05,
            upper: 0.1,
        });
        assert!(failure(out_of_band).contains("band 0.05..0.1 must hold its reading 0.02"));

        let mut with_itself = with_causes(test_meaning_model_fixture());
        with_itself.cause_assessments[3].removed_with = vec!["trust-enables-repair".to_owned()];
        assert!(failure(with_itself)
            .contains("removes relation trust-enables-repair together with itself"));

        let mut opposite = with_causes(test_meaning_model_fixture());
        opposite.cause_assessments[3].removed_with = vec!["strain-constrains-repair".to_owned()];
        assert!(failure(opposite)
            .contains("is not a cause of the same direction ending at the outcome repair-event"));

        let mut twice_removed = with_causes(test_meaning_model_fixture());
        twice_removed.cause_assessments[3].removed_with = vec![
            "care-causes-repair".to_owned(),
            "care-causes-repair".to_owned(),
        ];
        assert!(failure(twice_removed)
            .contains("names relation care-causes-repair twice in removed_with"));

        let mut read_twice = with_causes(test_meaning_model_fixture());
        let mut second = read_twice.cause_assessments[1].clone();
        second.id = "cause.care.again".to_owned();
        read_twice.cause_assessments.push(second);
        assert!(failure(read_twice)
            .contains("already reads the outcome without relation care-causes-repair"));

        let mut same_id = with_causes(test_meaning_model_fixture());
        same_id.cause_assessments[1].id = "cause.trust".to_owned();
        assert!(failure(same_id).contains("duplicate cause assessment id cause.trust"));
    }

    fn with_cause_shares(mut meaning_model: MeaningModelDefinition) -> MeaningModelDefinition {
        let answer =
            |key: &str, weight: f64, refers_to: Option<CutAnswerReference>| NormalizedCutAnswer {
                key: key.to_owned(),
                weight,
                meaning: Some(format!("{key} in the repair")),
                refers_to,
            };
        meaning_model.normalized_cuts.push(NormalizedCutDefinition {
            id: "repair-causes".to_owned(),
            parent_event_id: "repair-event".to_owned(),
            question: "Of the pressure the repair took off, how much came from each change?"
                .to_owned(),
            unit: "the 6 points of family pressure the repair removed".to_owned(),
            answers: vec![
                answer(
                    "trust",
                    0.5,
                    Some(CutAnswerReference::Event {
                        event_id: "trust-event".to_owned(),
                    }),
                ),
                answer(
                    "care",
                    0.3,
                    Some(CutAnswerReference::Event {
                        event_id: "care-event".to_owned(),
                    }),
                ),
                answer(
                    "bob",
                    0.1,
                    Some(CutAnswerReference::Referent {
                        referent_id: "bob".to_owned(),
                    }),
                ),
                answer(
                    "pressure",
                    0.05,
                    Some(CutAnswerReference::Process {
                        process_id: "family.pressure".to_owned(),
                    }),
                ),
                answer(NORMALIZED_CUT_REMAINDER_KEY, 0.05, None),
            ],
            conditioning: None,
            provenance: vec!["unit-test".to_owned()],
            withdrawn: None,
        });
        meaning_model
    }

    #[test]
    fn cut_answers_refer_to_records_once_and_never_from_the_remainder() {
        let meaning_model = with_cause_shares(test_meaning_model_fixture());
        validate_meaning_model(&meaning_model, &test_processes()).unwrap();
        let json = serde_json::to_value(&meaning_model.normalized_cuts[0]).unwrap();
        assert_eq!(
            json["answers"][0]["refers_to"],
            serde_json::json!({ "kind": "event", "event_id": "trust-event" })
        );
        assert_eq!(json["answers"][2]["refers_to"]["kind"], "referent");
        assert!(
            json["answers"][4].get("refers_to").is_none(),
            "an answer without a record omits refers_to"
        );
        let round: NormalizedCutDefinition = serde_json::from_value(json).unwrap();
        assert_eq!(round, meaning_model.normalized_cuts[0]);

        let mut unknown = with_cause_shares(test_meaning_model_fixture());
        unknown.normalized_cuts[0].answers[1].refers_to = Some(CutAnswerReference::Event {
            event_id: "nothing".to_owned(),
        });
        assert!(failure(unknown).contains("answer care refers to unknown event nothing"));

        let mut unknown_process = with_cause_shares(test_meaning_model_fixture());
        unknown_process.normalized_cuts[0].answers[3].refers_to =
            Some(CutAnswerReference::Process {
                process_id: "person.age".to_owned(),
            });
        assert!(failure(unknown_process)
            .contains("answer pressure refers to unknown process person.age"));

        let mut remainder = with_cause_shares(test_meaning_model_fixture());
        remainder.normalized_cuts[0].answers[4].refers_to = Some(CutAnswerReference::Event {
            event_id: "relationship-event".to_owned(),
        });
        assert!(failure(remainder).contains("remainder cannot refer to a record"));

        let mut twice = with_cause_shares(test_meaning_model_fixture());
        twice.normalized_cuts[0].answers[1].refers_to = Some(CutAnswerReference::Event {
            event_id: "trust-event".to_owned(),
        });
        assert!(failure(twice).contains("names event trust-event in two answers"));
    }

    fn with_importance(mut meaning_model: MeaningModelDefinition) -> MeaningModelDefinition {
        let level = |key: &str, anchor: &str| ImportanceLevelDefinition {
            key: key.to_owned(),
            anchor: anchor.to_owned(),
        };
        meaning_model
            .importance_scales
            .push(ImportanceScaleDefinition {
                id: "importance.world".to_owned(),
                audience: "Everyone who lives in this world".to_owned(),
                concept_id: Some("love".to_owned()),
                levels: vec![
                    level("epochal", "Changes how most people live for generations"),
                    level("major", "Changes life across a region for years"),
                    level("notable", "Remembered by those near it"),
                ],
                provenance: vec!["unit-test".to_owned()],
            });
        let judgment =
            |id: &str, event_id: &str, level: &str, holder: &str| EventImportanceDefinition {
                id: id.to_owned(),
                event_id: event_id.to_owned(),
                scale_id: "importance.world".to_owned(),
                level: level.to_owned(),
                holder: holder.to_owned(),
                reason: Some("unit test".to_owned()),
                provenance: vec!["unit-test".to_owned()],
            };
        meaning_model.event_importance.push(judgment(
            "importance.world.repair-event.modeler",
            "repair-event",
            "major",
            "modeler",
        ));
        meaning_model.event_importance.push(judgment(
            "importance.world.care-event.modeler",
            "care-event",
            "epochal",
            "modeler",
        ));
        // Another holder judges the same Event on the same scale differently; both are kept.
        meaning_model.event_importance.push(judgment(
            "importance.world.care-event.reader",
            "care-event",
            "notable",
            "reader",
        ));
        meaning_model
    }

    #[test]
    fn importance_is_judged_per_event_scale_and_holder_on_ordered_anchored_levels() {
        let mut meaning_model = with_importance(test_meaning_model_fixture());
        validate_meaning_model(&meaning_model, &test_processes()).unwrap();
        normalize_meaning_model(&mut meaning_model);
        assert_eq!(
            meaning_model
                .event_importance
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            [
                "importance.world.care-event.modeler",
                "importance.world.care-event.reader",
                "importance.world.repair-event.modeler"
            ]
        );
        // Levels keep their authored order: the most important first.
        assert_eq!(
            meaning_model.importance_scales[0]
                .levels
                .iter()
                .map(|level| level.key.as_str())
                .collect::<Vec<_>>(),
            ["epochal", "major", "notable"]
        );
        // A model without importance serializes as before, so its hash is unchanged.
        let plain = serde_json::to_value(test_meaning_model_fixture()).unwrap();
        assert!(
            plain.get("importance_scales").is_none() && plain.get("event_importance").is_none()
        );
        let json = serde_json::to_value(&meaning_model).unwrap();
        assert_eq!(json["importance_scales"][0]["levels"][0]["key"], "epochal");
        let round: MeaningModelDefinition = serde_json::from_value(json).unwrap();
        assert_eq!(round, meaning_model);
    }

    #[test]
    fn importance_rejects_unknown_records_unordered_levels_and_second_judgments() {
        let mut twice = with_importance(test_meaning_model_fixture());
        twice.event_importance[1].id = "importance.second".to_owned();
        twice.event_importance[1].event_id = "repair-event".to_owned();
        assert!(failure(twice).contains("already has a level on importance.world from modeler"));

        let mut unknown_event = with_importance(test_meaning_model_fixture());
        unknown_event.event_importance[0].event_id = "nothing".to_owned();
        assert!(failure(unknown_event).contains("names unknown event nothing"));

        let mut unknown_scale = with_importance(test_meaning_model_fixture());
        unknown_scale.event_importance[0].scale_id = "importance.none".to_owned();
        assert!(failure(unknown_scale).contains("unknown importance scale importance.none"));

        let mut unknown_level = with_importance(test_meaning_model_fixture());
        unknown_level.event_importance[0].level = "huge".to_owned();
        assert!(failure(unknown_level)
            .contains("huge is not a level of importance scale importance.world"));

        let mut one_level = with_importance(test_meaning_model_fixture());
        one_level.importance_scales[0].levels.truncate(1);
        one_level.event_importance.clear();
        assert!(failure(one_level).contains("needs 2 to 12 levels"));

        let mut repeated_level = with_importance(test_meaning_model_fixture());
        repeated_level.importance_scales[0].levels[2].key = "major".to_owned();
        assert!(failure(repeated_level).contains("names level major twice"));

        let mut bad_key = with_importance(test_meaning_model_fixture());
        bad_key.importance_scales[0].levels[0].key = "Epochal".to_owned();
        assert!(failure(bad_key).contains("must start with a lowercase letter"));

        let mut blank_anchor = with_importance(test_meaning_model_fixture());
        blank_anchor.importance_scales[0].levels[0].anchor = " ".to_owned();
        assert!(failure(blank_anchor).contains("anchor must be nonempty"));

        let mut unknown_concept = with_importance(test_meaning_model_fixture());
        unknown_concept.importance_scales[0].concept_id = Some("football".to_owned());
        assert!(failure(unknown_concept).contains("names unknown concept football"));

        let mut blank_audience = with_importance(test_meaning_model_fixture());
        blank_audience.importance_scales[0].audience = String::new();
        assert!(failure(blank_audience).contains("audience must be nonempty"));
    }

    #[test]
    fn referent_only_meaning_model_is_a_valid_optional_profile() {
        let fixture = test_meaning_model_fixture();
        let referent_only = MeaningModelDefinition {
            schema: MEANING_MODEL_SCHEMA.to_owned(),
            concepts: vec![],
            abstract_relations: vec![],
            abstract_cuts: vec![],
            referents: vec![ReferentDefinition {
                lifecycle_event_id: None,
                ..fixture.referents[0].clone()
            }],
            encapsulation_cuts: vec![],
            events: vec![],
            event_relations: vec![],
            event_referent_bindings: vec![],
            physical_cuts: vec![],
            realizations: vec![],
            semantic_coverage: None,
            normalized_cuts: vec![],
            temporal_cut_recompositions: vec![],
            context_roots: vec![],
            importance_scales: vec![],
            event_importance: vec![],
            cause_questions: vec![],
            cause_assessments: vec![],
        };
        validate_meaning_model(&referent_only, &test_processes()).unwrap();
    }

    #[test]
    fn encapsulation_allows_recurrent_time_scoped_membership() {
        let mut meaning_model = test_meaning_model_fixture();
        let cut = &mut meaning_model.encapsulation_cuts[0];
        let alice_index = cut
            .children
            .iter()
            .position(|child| child.referent_id == "alice")
            .unwrap();
        cut.children[alice_index].interval = Some(EventInterval {
            start: 0.0,
            end: 3.0,
        });
        let mut reentry = cut.children[alice_index].clone();
        reentry.interval = Some(EventInterval {
            start: 7.0,
            end: 10.0,
        });
        cut.children.push(reentry);
        validate_meaning_model(&meaning_model, &test_processes()).unwrap();
        normalize_meaning_model(&mut meaning_model);
        let alice_intervals = meaning_model.encapsulation_cuts[0]
            .children
            .iter()
            .filter(|child| child.referent_id == "alice")
            .map(|child| child.interval.as_ref().unwrap().start)
            .collect::<Vec<_>>();
        assert_eq!(alice_intervals, [0.0, 7.0]);
    }

    #[test]
    fn realization_role_can_bind_both_event_and_referent_namespaces() {
        let mut meaning_model = test_meaning_model_fixture();
        meaning_model.realizations[0]
            .referent_roles
            .insert("observed".to_owned(), "alice".to_owned());
        validate_meaning_model(&meaning_model, &test_processes()).unwrap();
    }

    fn level(process_id: &str, kind: LevelKind, value: Option<f64>) -> EventLevel {
        EventLevel {
            process_id: process_id.to_owned(),
            holder: "modeler".to_owned(),
            level: kind,
            value,
            state: None,
            lower: None,
            upper: None,
            tag: "sketch".to_owned(),
            note: None,
        }
    }

    #[test]
    fn an_event_holds_levels_of_processes_over_its_interval() {
        // Without levels nothing is written, so an existing model keeps its hash.
        let plain = test_meaning_model_fixture();
        let encoded = serde_json::to_value(&plain.events[0]).unwrap();
        assert!(encoded.get("levels").is_none());

        let mut processes = test_processes();
        let mut mood = test_process("person.mood");
        mood.value_type = ProcessType::Category {
            variants: vec!["calm".to_owned(), "tense".to_owned()],
        };
        processes.insert(mood.id.clone(), mood);
        let with = |levels: Vec<EventLevel>| {
            let mut model = test_meaning_model_fixture();
            model.events[0].levels = levels;
            model
        };
        let mut throughout = level("person.mood", LevelKind::Throughout, None);
        throughout.state = Some("tense".to_owned());
        let mut banded = level("person.stress", LevelKind::Mean, Some(4.0));
        banded.lower = Some(3.0);
        banded.upper = Some(5.0);
        let good = with(vec![
            banded,
            level("family.pressure", LevelKind::Total, Some(7.0)),
            throughout.clone(),
        ]);
        validate_meaning_model(&good, &processes).unwrap();
        let encoded = serde_json::to_value(&good.events[0]).unwrap();
        assert_eq!(encoded["levels"][0]["level"], "mean");
        assert_eq!(encoded["levels"][2]["state"], "tense");

        let refused = |model: MeaningModelDefinition, why: &str| {
            let message = validate_meaning_model(&model, &processes).unwrap_err().0;
            assert!(message.contains(why), "{why}: {message}");
        };
        // The event needs an interval that ends after it starts.
        let mut no_interval = with(vec![level("person.stress", LevelKind::Mean, Some(1.0))]);
        no_interval.events[0].interval = None;
        refused(no_interval, "needs an interval that ends after it starts");
        let mut instant = with(vec![level("person.stress", LevelKind::Mean, Some(1.0))]);
        instant.events[0].interval = Some(EventInterval {
            start: 2.0,
            end: 2.0,
        });
        refused(instant, "needs an interval that ends after it starts");
        // The process exists, and the value fits its type and bounds, as on a value series point.
        refused(
            with(vec![level("person.unknown", LevelKind::Mean, Some(1.0))]),
            "names unknown process",
        );
        refused(
            with(vec![level("person.stress", LevelKind::Mean, Some(11.0))]),
            "person.stress by modeler",
        );
        refused(
            with(vec![level("person.stress", LevelKind::Mean, None)]),
            "a scalar process needs a value",
        );
        // A total accrues over the interval, so it is not held to what the process can be at one time.
        validate_meaning_model(
            &with(vec![level("person.stress", LevelKind::Total, Some(1000.0))]),
            &processes,
        )
        .unwrap();
        refused(
            with(vec![level(
                "person.stress",
                LevelKind::Total,
                Some(f64::INFINITY),
            )]),
            "person.stress by modeler",
        );
        let mut half_band = level("person.stress", LevelKind::Mean, Some(1.0));
        half_band.lower = Some(0.0);
        refused(with(vec![half_band]), "both lower and upper");
        let mut bad_tag = level("person.stress", LevelKind::Mean, Some(1.0));
        bad_tag.tag = "guess".to_owned();
        refused(with(vec![bad_tag]), "tag guess is not one of");
        // A process with defined states takes a state, and only throughout.
        let mut wrong_state = throughout.clone();
        wrong_state.state = Some("angry".to_owned());
        refused(
            with(vec![wrong_state]),
            "is not one of the process's states",
        );
        let mut mean_state = throughout.clone();
        mean_state.level = LevelKind::Mean;
        refused(with(vec![mean_state]), "holds a state throughout");
        // One level per process and holder on one event; another holder may read the same process.
        refused(
            with(vec![
                level("person.stress", LevelKind::Mean, Some(1.0)),
                level("person.stress", LevelKind::Total, Some(2.0)),
            ]),
            "at most one level for a process and holder",
        );
        let mut other_holder = level("person.stress", LevelKind::Mean, Some(2.0));
        other_holder.holder = "reader".to_owned();
        validate_meaning_model(
            &with(vec![
                level("person.stress", LevelKind::Mean, Some(1.0)),
                other_holder,
            ]),
            &processes,
        )
        .unwrap();
        // The list is bounded like the event's other lists.
        let many = (0..=MAX_MEANING_EVENT_PROCESSES)
            .map(|i| {
                let mut item = level("person.stress", LevelKind::Mean, Some(1.0));
                item.holder = format!("holder-{i}");
                item
            })
            .collect();
        refused(with(many), "levels exceed");
    }

    #[test]
    fn realization_role_can_name_a_process() {
        let mut meaning_model = test_meaning_model_fixture();
        let realization = &mut meaning_model.realizations[0];
        realization.roles.clear();
        realization.referent_roles.clear();
        realization
            .process_roles
            .insert("whole".to_owned(), "person.stress".to_owned());
        validate_meaning_model(&meaning_model, &test_processes()).unwrap();
        let encoded = serde_json::to_value(&meaning_model.realizations[0]).unwrap();
        assert_eq!(encoded["process_roles"]["whole"], "person.stress");
        // Without process roles the field is not written, so the hash of an existing model does not change.
        let plain = serde_json::to_value(&test_meaning_model_fixture().realizations[0]).unwrap();
        assert!(plain.get("process_roles").is_none());

        meaning_model.realizations[0]
            .process_roles
            .insert("part".to_owned(), "person.unknown".to_owned());
        assert!(failure(meaning_model).contains("names unknown process person.unknown"));
    }

    #[test]
    fn semantic_coverage_reports_direct_inherited_and_orphaned_events() {
        let mut meaning_model = test_meaning_model_fixture();
        meaning_model.semantic_coverage = Some(coverage(SemanticCoverageMode::Report, vec![]));
        validate_meaning_model(&meaning_model, &test_processes()).unwrap();

        let summary = meaning_model.summary().semantic_coverage.unwrap();
        assert_eq!(
            summary.direct_event_ids,
            ["relationship-event", "trust-event"]
        );
        assert_eq!(summary.inherited_event_ids, ["care-event"]);
        assert_eq!(summary.unresolved_event_ids, Vec::<String>::new());
        assert_eq!(summary.orphaned_event_ids, ["repair-event"]);
        assert_eq!(summary.semantically_resolved_count, 3);
        assert_eq!(summary.semantically_accounted_count, 3);
    }

    #[test]
    fn strict_semantic_coverage_requires_every_declared_event_to_be_accounted_for() {
        let mut orphaned = test_meaning_model_fixture();
        orphaned.semantic_coverage = Some(coverage(SemanticCoverageMode::Strict, vec![]));
        let message = failure(orphaned);
        assert!(message.contains("strict mode found 1 orphaned events: repair-event"));
        assert!(message.contains("directly named by a nonzero-degree realization"));

        let mut explicitly_unresolved = test_meaning_model_fixture();
        explicitly_unresolved.semantic_coverage = Some(coverage(
            SemanticCoverageMode::Strict,
            vec![unresolved("repair-event")],
        ));
        validate_meaning_model(&explicitly_unresolved, &test_processes()).unwrap();
        let summary = explicitly_unresolved.summary().semantic_coverage.unwrap();
        assert_eq!(summary.unresolved_event_ids, ["repair-event"]);
        assert_eq!(summary.orphaned_count, 0);
        assert_eq!(summary.semantically_resolved_count, 3);
        assert_eq!(summary.semantically_accounted_count, 4);
    }

    #[test]
    fn semantic_coverage_inherits_only_through_explicitly_realized_cuts() {
        let mut meaning_model = test_meaning_model_fixture();
        meaning_model.realizations[0].physical_cut_id = Some("relationship-sequence".to_owned());
        meaning_model.semantic_coverage = Some(coverage(SemanticCoverageMode::Strict, vec![]));
        validate_meaning_model(&meaning_model, &test_processes()).unwrap();
        let summary = meaning_model.summary().semantic_coverage.unwrap();
        assert_eq!(summary.direct_count, 2);
        assert_eq!(summary.inherited_event_ids, ["care-event", "repair-event"]);
        assert_eq!(summary.orphaned_count, 0);

        let mut zero_degree = test_meaning_model_fixture();
        zero_degree.realizations[1].degree = 0.0;
        zero_degree.semantic_coverage = Some(coverage(SemanticCoverageMode::Report, vec![]));
        validate_meaning_model(&zero_degree, &test_processes()).unwrap();
        let zero_summary = zero_degree.summary().semantic_coverage.unwrap();
        assert_eq!(zero_summary.direct_event_ids, ["trust-event"]);
        assert_eq!(
            zero_summary.orphaned_event_ids,
            ["care-event", "relationship-event", "repair-event"]
        );
    }

    #[test]
    fn semantic_coverage_validates_unresolved_declarations_and_normalizes_them() {
        let mut unknown = test_meaning_model_fixture();
        unknown.semantic_coverage = Some(coverage(
            SemanticCoverageMode::Report,
            vec![unresolved("missing-event")],
        ));
        assert!(failure(unknown).contains("names an unknown event"));

        let mut duplicate = test_meaning_model_fixture();
        duplicate.semantic_coverage = Some(coverage(
            SemanticCoverageMode::Report,
            vec![unresolved("repair-event"), unresolved("repair-event")],
        ));
        assert!(failure(duplicate).contains("duplicate semantic coverage unresolved event"));

        let mut blank_reason = test_meaning_model_fixture();
        let mut blank = unresolved("repair-event");
        blank.reason = " ".to_owned();
        blank_reason.semantic_coverage = Some(coverage(SemanticCoverageMode::Report, vec![blank]));
        assert!(failure(blank_reason).contains("reason must be nonempty and bounded"));

        let mut no_provenance = test_meaning_model_fixture();
        let mut unprovenanced = unresolved("repair-event");
        unprovenanced.provenance.clear();
        no_provenance.semantic_coverage =
            Some(coverage(SemanticCoverageMode::Report, vec![unprovenanced]));
        assert!(failure(no_provenance).contains("requires nonempty provenance"));

        let mut reordered = test_meaning_model_fixture();
        let mut later_unresolved = reordered.events[0].clone();
        later_unresolved.id = "later-unresolved".to_owned();
        later_unresolved.boundary = "another deliberately unresolved event".to_owned();
        reordered.events.push(later_unresolved);
        reordered.semantic_coverage = Some(coverage(
            SemanticCoverageMode::Report,
            vec![unresolved("repair-event"), unresolved("later-unresolved")],
        ));
        normalize_meaning_model(&mut reordered);
        assert_eq!(
            reordered
                .semantic_coverage
                .unwrap()
                .unresolved_events
                .into_iter()
                .map(|record| record.event_id)
                .collect::<Vec<_>>(),
            ["later-unresolved", "repair-event"]
        );
    }

    #[test]
    fn physical_cut_intervals_stay_within_the_parent_and_preserve_sequential_order() {
        let set_interval =
            |meaning_model: &mut MeaningModelDefinition, event_id: &str, start: f64, end: f64| {
                meaning_model
                    .events
                    .iter_mut()
                    .find(|event| event.id == event_id)
                    .unwrap()
                    .interval = Some(EventInterval { start, end });
            };

        let mut outside_parent = test_meaning_model_fixture();
        set_interval(&mut outside_parent, "trust-event", 1.0, 10.5);
        assert!(failure(outside_parent).contains(
            "physical cut relationship-sequence child event trust-event interval exceeds the parent event interval"
        ));

        let mut reversed_sequence = test_meaning_model_fixture();
        set_interval(&mut reversed_sequence, "trust-event", 4.0, 9.0);
        set_interval(&mut reversed_sequence, "repair-event", 3.0, 8.0);
        assert!(failure(reversed_sequence).contains(
            "physical cut relationship-sequence sequential child event starts must be nondecreasing"
        ));

        let mut overlapping_sequence = test_meaning_model_fixture();
        set_interval(&mut overlapping_sequence, "trust-event", 1.0, 8.0);
        set_interval(&mut overlapping_sequence, "repair-event", 2.0, 9.0);
        validate_meaning_model(&overlapping_sequence, &test_processes()).unwrap();
    }

    #[test]
    fn validation_rejects_dangling_references_cycles_and_invalid_links() {
        let mut dangling = test_meaning_model_fixture();
        dangling.events[0].process_ids = vec!["missing.process".to_owned()];
        assert!(failure(dangling).contains("unknown process"));

        let mut abstract_cycle = test_meaning_model_fixture();
        abstract_cycle
            .abstract_relations
            .push(AbstractRelationDefinition {
                id: "care-specializes-to-social-process".to_owned(),
                source_concept_id: "care".to_owned(),
                target_concept_id: "social-process".to_owned(),
                kind: AbstractRelationKind::Specialization,
                label: None,
                provenance: vec!["unit-test".to_owned()],
                withdrawn: None,
            });
        assert!(
            failure(abstract_cycle.clone()).contains("abstract structural graph must be acyclic")
        );
        // A withdrawn specialization stays as history but leaves the current hierarchy, so the climb it closed is open
        // again; it serializes its withdrawal, and an absent one stays out of the record.
        let mut reversed = abstract_cycle;
        reversed.abstract_relations[0].withdrawn = Some(RecordWithdrawal {
            reason: "The climb was re-carved: social process is not a kind of love.".to_owned(),
            superseded_by: vec!["care-specializes-to-social-process".to_owned()],
        });
        validate_meaning_model(&reversed, &test_processes())
            .expect("a withdrawn specialization does not close a cycle");
        let json = serde_json::to_value(&reversed.abstract_relations).unwrap();
        assert_eq!(
            json[0]["withdrawn"]["superseded_by"][0],
            "care-specializes-to-social-process"
        );
        assert!(
            json[1].get("withdrawn").is_none(),
            "absent withdrawals stay out of existing model hashes"
        );
        let mut unknown = reversed.clone();
        unknown.abstract_relations[0]
            .withdrawn
            .as_mut()
            .unwrap()
            .superseded_by = vec!["nope".to_owned()];
        assert!(failure(unknown).contains("abstract relation social-process-specializes-to-love withdrawal names invalid replacement nope"));

        let mut physical_cycle = test_meaning_model_fixture();
        physical_cycle.physical_cuts.push(PhysicalCutDefinition {
            id: "trust-to-relationship".to_owned(),
            parent_event_id: "trust-event".to_owned(),
            child_event_ids: vec!["relationship-event".to_owned(), "repair-event".to_owned()],
            kind: PhysicalCutKind::Sequential,
            lens: "invalid recursive decomposition".to_owned(),
            query: None,
            provenance: vec!["unit-test".to_owned()],
        });
        assert!(failure(physical_cycle).contains("physical cut graph must be acyclic"));

        let mut unindexed_definition = test_meaning_model_fixture();
        unindexed_definition
            .realizations
            .iter_mut()
            .find(|record| record.purpose == RealizationPurpose::Define)
            .unwrap()
            .abstract_cut_id = None;
        assert!(failure(unindexed_definition).contains("requires an abstract_cut_id"));

        let mut invalid_degree = test_meaning_model_fixture();
        invalid_degree.realizations[0].degree = 1.01;
        assert!(failure(invalid_degree).contains("degree must be in [0,1]"));

        let mut unlabeled_other = test_meaning_model_fixture();
        unlabeled_other.abstract_relations[0].kind = AbstractRelationKind::Other;
        assert!(failure(unlabeled_other).contains("kind other requires a label"));

        let mut duplicate_child = test_meaning_model_fixture();
        duplicate_child.abstract_cuts[0].child_concept_ids =
            vec!["care".to_owned(), "care".to_owned()];
        assert!(failure(duplicate_child).contains("invalid child concepts"));

        let mut reversed_interval = test_meaning_model_fixture();
        reversed_interval.events[0].interval = Some(EventInterval {
            start: 2.0,
            end: 1.0,
        });
        assert!(failure(reversed_interval).contains("interval end precedes start"));

        let mut dangling_lifecycle = test_meaning_model_fixture();
        dangling_lifecycle.referents[0].lifecycle_event_id = Some("missing-event".to_owned());
        assert!(failure(dangling_lifecycle).contains("unknown lifecycle event"));

        let mut self_encapsulation = test_meaning_model_fixture();
        self_encapsulation.encapsulation_cuts[0].children[0].referent_id =
            "relationship-referent".to_owned();
        assert!(failure(self_encapsulation).contains("self-referential"));

        let mut duplicate_encapsulation_child = test_meaning_model_fixture();
        duplicate_encapsulation_child.encapsulation_cuts[0].children[1].referent_id =
            duplicate_encapsulation_child.encapsulation_cuts[0].children[0]
                .referent_id
                .clone();
        assert!(failure(duplicate_encapsulation_child).contains("duplicate child relation records"));

        let mut dangling_binding = test_meaning_model_fixture();
        dangling_binding.event_referent_bindings[0].referent_id = "missing".to_owned();
        assert!(failure(dangling_binding).contains("unknown referent"));

        let mut dangling_process_binding = test_meaning_model_fixture();
        dangling_process_binding.event_referent_bindings[0].target =
            EventReferentBindingTarget::Process {
                process_id: "missing.process".to_owned(),
            };
        assert!(failure(dangling_process_binding).contains("unknown process"));

        let mut out_of_scope_binding = test_meaning_model_fixture();
        out_of_scope_binding.event_referent_bindings[0].interval = Some(EventInterval {
            start: 0.0,
            end: 11.0,
        });
        assert!(failure(out_of_scope_binding).contains("exceeds the target event interval"));

        let mut dangling_realization_referent = test_meaning_model_fixture();
        dangling_realization_referent.realizations[0]
            .referent_roles
            .insert("other".to_owned(), "missing".to_owned());
        assert!(failure(dangling_realization_referent).contains("unknown referent"));
    }
}
