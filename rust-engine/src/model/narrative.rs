//! Narrative understanding graphs: story passages, character interiors, externalized reflections, reader responses
//! and metadata, joined by structural, grounding, semantic, provenance and revision edges, some anchored to exact
//! records of a model, world or candidate.
//!
//! A graph is compiled and hashed as a whole revision; stored, each revision is an append-only delta from its
//! predecessor, materialized by sharing the records it does not change. Its anchors are checked against the model and
//! the frozen snapshot it was written against, by one function for a stored graph and an imported checkpoint alike
//! (`validate_narrative_anchor_references`); which nodes and edges a caller sees follows the one rule of access.rs.

use super::access::visible_to;
use super::{
    validate_uncertainty, Claim, ClaimAuthority, ClaimUncertainty, CompiledModel, EventInterval,
    EvidenceType, OccurrenceMark, ProcessValue,
};
use crate::limits::MAX_MODEL_IDENTIFIER_BYTES;
use crate::{error, hash_serializable, EngineResult};
use rpds::{RedBlackTreeMap, RedBlackTreeMapSync};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::sync::Arc;

pub const NARRATIVE_GRAPH_SCHEMA: &str = "life-sim-rust-narrative-graph/v1";
pub const NARRATIVE_BATCH_SCHEMA: &str = "life-sim-rust-narrative-batch/v1";
pub const NARRATIVE_CHANGE_SCHEMA: &str = "life-sim-rust-narrative-change/v1";
pub const NARRATIVE_GRAPH_VIEW_SCHEMA: &str = "life-sim-rust-narrative-graph-view/v1";
pub const NARRATIVE_RENDER_SCHEMA: &str = "life-sim-rust-narrative-render/v1";
pub const NARRATIVE_TRAINING_SCHEMA: &str = "life-sim-rust-narrative-training/v1";
pub const NARRATIVE_HISTORY_SCHEMA: &str = "life-sim-rust-narrative-history/v1";
pub const NARRATIVE_REVISION_STORE_SCHEMA: &str = "life-sim-rust-narrative-revision-store/v2";
pub const MAX_NARRATIVE_NODES: usize = 50_000;
pub const MAX_NARRATIVE_EDGES: usize = 200_000;
pub const MAX_NARRATIVE_ROOTS: usize = 1_024;
pub const MAX_NARRATIVE_TEXT_BYTES: usize = 1_048_576;
pub const MAX_NARRATIVE_STRING_BYTES: usize = 8_192;
pub const MAX_NARRATIVE_SCOPES: usize = 64;
pub const MAX_NARRATIVE_NEIGHBORHOOD_DEPTH: usize = 16;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeGraphRevision {
    pub number: u64,
    #[serde(default)]
    pub previous_graph_hash: Option<String>,
    pub reason: String,
    pub provenance: Vec<String>,
}

/// Binds canonical artifact text to one exact state of the Rust authority.
/// A world binding includes the expected hash to prevent a stale authoring
/// request from silently attaching prose to a newer accepted history.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum NarrativeGraphSource {
    Model {
        model_hash: String,
    },
    World {
        world_id: String,
        world_hash: String,
    },
    Candidate {
        candidate_hash: String,
    },
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum NarrativeNodeRole {
    DocumentRoot,
    StoryPassage,
    CharacterInterior,
    ExternalizedReflection,
    ReaderResponse,
    Metadata,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum NarrativeInclusionPolicy {
    Include,
    #[default]
    Exclude,
}

/// `node_type` and `epistemic_status` deliberately remain open vocabularies.
/// `role` supplies the small interoperable contract; domains may add finer
/// node kinds without revising the universal schema.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeNode {
    pub id: String,
    pub node_type: String,
    pub role: NarrativeNodeRole,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub summary: Option<String>,
    pub epistemic_status: String,
    pub evidence_type: EvidenceType,
    #[serde(default)]
    pub holder: Option<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub estimator: Option<String>,
    #[serde(default)]
    pub uncertainty: ClaimUncertainty,
    #[serde(default)]
    pub authority: Option<ClaimAuthority>,
    #[serde(default)]
    pub value_time: Option<f64>,
    #[serde(default)]
    pub evidence_cutoff: Option<f64>,
    #[serde(default)]
    pub interval: Option<EventInterval>,
    #[serde(default)]
    pub access_scopes: Vec<String>,
    #[serde(default)]
    pub render: NarrativeInclusionPolicy,
    #[serde(default)]
    pub training: NarrativeInclusionPolicy,
    pub provenance: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum NarrativeAnchorKind {
    Model,
    Process,
    Decomposition,
    Dependency,
    Law,
    Claim,
    /// A dated value series by its stable id; a path such as `/points/0` addresses one dated point.
    ValueSeries,
    Concept,
    AbstractRelation,
    AbstractCut,
    Referent,
    EncapsulationCut,
    Event,
    EventRelation,
    EventReferentBinding,
    PhysicalCut,
    Realization,
    /// A normalized Cut by its stable id; a path such as `/answers/0` addresses one answer.
    NormalizedCut,
    World,
    Candidate,
    Occurrence,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum NarrativeEndpoint {
    Node {
        node_id: String,
    },
    Anchor {
        anchor_kind: NarrativeAnchorKind,
        anchor_id: String,
        /// Optional RFC 6901 JSON Pointer relative to the stable anchored
        /// object, validated against the exact bound model/source snapshot.
        #[serde(default)]
        path: Option<String>,
    },
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum NarrativeEdgeFamily {
    Structural,
    Grounding,
    Semantic,
    Provenance,
    Revision,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeEdge {
    pub id: String,
    pub source: NarrativeEndpoint,
    pub target: NarrativeEndpoint,
    pub family: NarrativeEdgeFamily,
    /// Open relation vocabulary. `contains` and `next` have structural
    /// validation; relations such as `expresses`, `evidenced_by`, or
    /// `inspired_by` remain domain-extensible.
    pub relation: String,
    #[serde(default)]
    pub order: Option<u64>,
    #[serde(default)]
    pub explanation: Option<String>,
    #[serde(default)]
    pub access_scopes: Vec<String>,
    pub provenance: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeGraphDefinition {
    pub schema: String,
    pub id: String,
    pub revision: NarrativeGraphRevision,
    pub source: NarrativeGraphSource,
    #[serde(default)]
    pub roots: Vec<String>,
    pub nodes: Vec<NarrativeNode>,
    #[serde(default)]
    pub edges: Vec<NarrativeEdge>,
}

/// An additive transaction over one immutable narrative graph revision. The
/// Rust session constructs and stores a complete successor; callers need send
/// only the new roots, nodes, and edges.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeGraphBatch {
    pub schema: String,
    pub previous_graph_hash: String,
    pub reason: String,
    pub provenance: Vec<String>,
    #[serde(default)]
    pub add_roots: Vec<String>,
    #[serde(default)]
    pub add_nodes: Vec<NarrativeNode>,
    #[serde(default)]
    pub add_edges: Vec<NarrativeEdge>,
}

/// A complete revision written as its change from the predecessor. The Rust
/// session applies it to the stored predecessor, so a caller sends only what
/// changes; the successor passes the same validation as a complete revision.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeGraphChange {
    pub schema: String,
    pub previous_graph_hash: String,
    pub revision: NarrativeGraphRevision,
    #[serde(default)]
    pub source: Option<NarrativeGraphSource>,
    #[serde(default)]
    pub roots: Option<Vec<String>>,
    #[serde(default)]
    pub upsert_nodes: Vec<NarrativeNode>,
    #[serde(default)]
    pub remove_node_ids: Vec<String>,
    #[serde(default)]
    pub upsert_edges: Vec<NarrativeEdge>,
    #[serde(default)]
    pub remove_edge_ids: Vec<String>,
    /// A change may be written only by a caller whose scopes reveal the whole
    /// predecessor, so no hidden record is changed or dropped unseen.
    #[serde(default)]
    pub access_scopes: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct CompiledNarrativeGraph {
    pub graph_hash: String,
    pub definition: NarrativeGraphDefinition,
    pub nodes: BTreeMap<String, NarrativeNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeSourceSnapshot {
    pub model_hash: String,
    pub model_revision: u64,
    pub source_kind: String,
    pub source_hash: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_version: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub candidate_status: Option<String>,
    /// The captured values make the text/state alignment durable even after a
    /// mutable world handle advances. Access is still checked at export time.
    pub state: BTreeMap<String, ProcessValue>,
    #[serde(default)]
    pub claims: BTreeMap<String, Claim>,
    #[serde(default)]
    pub occurrences: Vec<OccurrenceMark>,
    /// Exact candidate objects available to candidate anchors when this
    /// snapshot was captured. Candidate retention can later be enriched under
    /// the same canonical candidate hash, so anchor paths must resolve against
    /// this frozen material rather than the live candidate store.
    #[serde(default)]
    pub candidate_anchors: BTreeMap<String, serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct StoredNarrativeGraph {
    pub graph_hash: String,
    pub snapshot_hash: String,
    pub definition: NarrativeGraphDefinition,
    pub snapshot: NarrativeSourceSnapshot,
}

/// One source snapshot stored once and referenced by every narrative revision
/// that is grounded in the same frozen model, world, or candidate state.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct StoredNarrativeSourceSnapshot {
    pub snapshot_hash: String,
    pub snapshot: NarrativeSourceSnapshot,
}

/// Ordered patch operations are deliberately separate from semantic edge
/// order and event time. They reconstruct the exact vectors that participate
/// in a graph hash without assigning insertion chronology semantic meaning.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
pub enum NarrativeRootPatchOperation {
    Insert { index: usize, node_id: String },
    Remove { node_id: String },
    Move { node_id: String, index: usize },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
pub enum NarrativeNodePatchOperation {
    Insert { index: usize, node: NarrativeNode },
    Replace { node: NarrativeNode },
    Remove { node_id: String },
    Move { node_id: String, index: usize },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
pub enum NarrativeEdgePatchOperation {
    Insert { index: usize, edge: NarrativeEdge },
    Replace { edge: NarrativeEdge },
    Remove { edge_id: String },
    Move { edge_id: String, index: usize },
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeGraphDelta {
    #[serde(default)]
    pub root_operations: Vec<NarrativeRootPatchOperation>,
    #[serde(default)]
    pub node_operations: Vec<NarrativeNodePatchOperation>,
    #[serde(default)]
    pub edge_operations: Vec<NarrativeEdgePatchOperation>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum NarrativeRevisionPayload {
    Root {
        roots: Vec<String>,
        nodes: Vec<NarrativeNode>,
        edges: Vec<NarrativeEdge>,
    },
    Delta {
        delta: NarrativeGraphDelta,
    },
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum NarrativeInsertionScope {
    #[default]
    FullDefinition,
    AdditiveBatch,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct NarrativeInsertionOrder {
    /// Raw caller order for a full graph request, or raw additive order for a
    /// batch or a revision by change. These identifiers are provenance only:
    /// compilation, hashing, semantic traversal, and rendering never consult
    /// them.
    pub scope: NarrativeInsertionScope,
    pub root_ids: Vec<String>,
    pub node_ids: Vec<String>,
    pub edge_ids: Vec<String>,
}

/// Append-only storage record for one immutable narrative revision. The
/// operation sequence captures commit/insertion provenance across roots and
/// branches; it is intentionally absent from `NarrativeGraphDefinition`, so
/// graph hashes and all domain-level ordering remain unchanged.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct StoredNarrativeRevision {
    pub schema: String,
    pub operation_sequence: u64,
    pub record_hash: String,
    pub graph_hash: String,
    pub snapshot_hash: String,
    pub graph_schema: String,
    pub graph_id: String,
    pub revision: NarrativeGraphRevision,
    pub source: NarrativeGraphSource,
    pub insertion_order: NarrativeInsertionOrder,
    pub payload: NarrativeRevisionPayload,
}

pub(crate) fn seal_narrative_revision_record(
    mut record: StoredNarrativeRevision,
) -> EngineResult<StoredNarrativeRevision> {
    record.record_hash.clear();
    record.record_hash = hash_serializable(&record)?;
    Ok(record)
}

pub(crate) fn validate_narrative_revision_record_hash(
    record: &StoredNarrativeRevision,
) -> EngineResult<()> {
    let mut unhashed = record.clone();
    unhashed.record_hash.clear();
    if hash_serializable(&unhashed)? != record.record_hash {
        return Err(error("narrative revision record hash is invalid"));
    }
    Ok(())
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum NarrativeTraversalDirection {
    Ancestors,
    Descendants,
    #[default]
    Both,
}

fn default_narrative_depth() -> usize {
    1
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case", deny_unknown_fields)]
pub enum NarrativeGraphQuery {
    Full {
        #[serde(default)]
        include_content: bool,
        /// With content, request the complete, scoped changes for the local viewer.
        #[serde(default)]
        include_viewer_history: bool,
        #[serde(default)]
        access_scopes: Vec<String>,
        #[serde(default)]
        expected_graph_hash: Option<String>,
    },
    Skeleton {
        #[serde(default)]
        access_scopes: Vec<String>,
        #[serde(default)]
        expected_graph_hash: Option<String>,
    },
    Neighborhood {
        center_node_id: String,
        #[serde(default = "default_narrative_depth")]
        depth: usize,
        #[serde(default)]
        direction: NarrativeTraversalDirection,
        #[serde(default)]
        include_content: bool,
        #[serde(default)]
        access_scopes: Vec<String>,
        #[serde(default)]
        expected_graph_hash: Option<String>,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NarrativeRenderSpec {
    #[serde(default)]
    pub root_ids: Vec<String>,
    #[serde(default)]
    pub access_scopes: Vec<String>,
    #[serde(default)]
    pub expected_graph_hash: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NarrativeTrainingSpec {
    #[serde(default)]
    pub node_ids: Vec<String>,
    #[serde(default)]
    pub access_scopes: Vec<String>,
    #[serde(default = "default_true")]
    pub include_linked_values: bool,
    /// When true, model-initial, pending, rejected, and superseded sources are
    /// refused rather than exported as if they were accepted world history.
    #[serde(default)]
    pub require_accepted_history: bool,
    #[serde(default)]
    pub expected_graph_hash: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NarrativeHistorySpec {
    /// Omit to enumerate every graph history in the session.
    #[serde(default)]
    pub graph_id: Option<String>,
}

fn default_true() -> bool {
    true
}

fn nonempty_bounded(value: &str, label: &str, maximum: usize) -> EngineResult<()> {
    if value.trim().is_empty() || value.len() > maximum {
        return Err(error(format!(
            "{label} must be nonempty and at most {maximum} bytes"
        )));
    }
    Ok(())
}

fn validate_scopes(scopes: &mut Vec<String>, label: &str) -> EngineResult<()> {
    if scopes.len() > MAX_NARRATIVE_SCOPES {
        return Err(error(format!(
            "{label} exceeds {MAX_NARRATIVE_SCOPES} access scopes"
        )));
    }
    for scope in scopes.iter() {
        nonempty_bounded(scope, label, MAX_MODEL_IDENTIFIER_BYTES)?;
    }
    scopes.sort();
    scopes.dedup();
    Ok(())
}

fn endpoint_node_id(endpoint: &NarrativeEndpoint) -> Option<&str> {
    match endpoint {
        NarrativeEndpoint::Node { node_id } => Some(node_id),
        NarrativeEndpoint::Anchor { .. } => None,
    }
}

pub fn compile_narrative_graph(
    mut definition: NarrativeGraphDefinition,
) -> EngineResult<CompiledNarrativeGraph> {
    if definition.schema != NARRATIVE_GRAPH_SCHEMA {
        return Err(error(format!(
            "unsupported narrative graph schema {}; expected {NARRATIVE_GRAPH_SCHEMA}",
            definition.schema
        )));
    }
    nonempty_bounded(
        &definition.id,
        "narrative graph id",
        MAX_MODEL_IDENTIFIER_BYTES,
    )?;
    nonempty_bounded(
        &definition.revision.reason,
        "narrative graph revision reason",
        MAX_NARRATIVE_STRING_BYTES,
    )?;
    if definition.revision.number == 0 && definition.revision.previous_graph_hash.is_some() {
        return Err(error(
            "narrative graph revision 0 cannot name a previous graph hash",
        ));
    }
    if definition.revision.number > 0 && definition.revision.previous_graph_hash.is_none() {
        return Err(error(
            "nonzero narrative graph revision requires previous_graph_hash",
        ));
    }
    if definition.nodes.len() > MAX_NARRATIVE_NODES
        || definition.edges.len() > MAX_NARRATIVE_EDGES
        || definition.roots.len() > MAX_NARRATIVE_ROOTS
    {
        return Err(error("narrative graph exceeds a node, edge, or root limit"));
    }
    definition.nodes.sort_by(|a, b| a.id.cmp(&b.id));
    definition.edges.sort_by(|a, b| a.id.cmp(&b.id));
    let mut nodes = BTreeMap::new();
    for mut node in definition.nodes.drain(..) {
        nonempty_bounded(&node.id, "narrative node id", MAX_MODEL_IDENTIFIER_BYTES)?;
        nonempty_bounded(
            &node.node_type,
            "narrative node type",
            MAX_MODEL_IDENTIFIER_BYTES,
        )?;
        nonempty_bounded(
            &node.epistemic_status,
            "narrative epistemic status",
            MAX_MODEL_IDENTIFIER_BYTES,
        )?;
        if node.text.len() > MAX_NARRATIVE_TEXT_BYTES {
            return Err(error(format!(
                "narrative node {} text exceeds {MAX_NARRATIVE_TEXT_BYTES} bytes",
                node.id
            )));
        }
        if !node.text.is_empty() && (node.provenance.is_empty() || node.authority.is_none()) {
            return Err(error(format!(
                "content-bearing narrative node {} requires provenance and authority",
                node.id
            )));
        }
        if let Some(title) = &node.title {
            if title.len() > MAX_NARRATIVE_STRING_BYTES {
                return Err(error(format!(
                    "narrative node {} title is too long",
                    node.id
                )));
            }
        }
        if let Some(summary) = &node.summary {
            if summary.len() > MAX_NARRATIVE_STRING_BYTES {
                return Err(error(format!(
                    "narrative node {} summary is too long",
                    node.id
                )));
            }
        }
        if let Some(holder) = &node.holder {
            nonempty_bounded(holder, "narrative node holder", MAX_MODEL_IDENTIFIER_BYTES)?;
        }
        for (label, value) in [
            ("narrative node subject", node.subject.as_deref()),
            ("narrative node estimator", node.estimator.as_deref()),
        ] {
            if let Some(value) = value {
                nonempty_bounded(value, label, MAX_MODEL_IDENTIFIER_BYTES)?;
            }
        }
        if node.value_time.is_some_and(|value| !value.is_finite())
            || node.evidence_cutoff.is_some_and(|value| !value.is_finite())
        {
            return Err(error(format!(
                "narrative node {} has non-finite time metadata",
                node.id
            )));
        }
        validate_uncertainty(
            &node.uncertainty,
            &format!("narrative node {} uncertainty", node.id),
        )?;
        if let Some(authority) = &node.authority {
            nonempty_bounded(
                &authority.source,
                "narrative node authority source",
                MAX_MODEL_IDENTIFIER_BYTES,
            )?;
            if !authority.weight.is_finite() || !(0.0..=1.0).contains(&authority.weight) {
                return Err(error(format!(
                    "narrative node {} authority weight must be in [0,1]",
                    node.id
                )));
            }
        }
        if matches!(node.role, NarrativeNodeRole::ExternalizedReflection) && node.holder.is_none() {
            return Err(error(format!(
                "externalized reflection node {} requires an explicit holder",
                node.id
            )));
        }
        if matches!(node.role, NarrativeNodeRole::ExternalizedReflection)
            && node.access_scopes.is_empty()
        {
            return Err(error(format!(
                "externalized reflection node {} requires an explicit access scope",
                node.id
            )));
        }
        if matches!(node.role, NarrativeNodeRole::ExternalizedReflection)
            && node.render == NarrativeInclusionPolicy::Include
        {
            return Err(error(format!(
                "externalized reflection node {} cannot render into the story projection",
                node.id
            )));
        }
        if let Some(interval) = &node.interval {
            if !interval.start.is_finite()
                || !interval.end.is_finite()
                || interval.end < interval.start
            {
                return Err(error(format!(
                    "narrative node {} has an invalid interval",
                    node.id
                )));
            }
        }
        validate_scopes(&mut node.access_scopes, "narrative node access scope")?;
        if nodes.insert(node.id.clone(), node).is_some() {
            return Err(error("narrative graph contains a duplicate node id"));
        }
    }
    definition.nodes = nodes.values().cloned().collect();
    let mut roots = BTreeSet::new();
    for root in &definition.roots {
        if !nodes.contains_key(root) {
            return Err(error(format!("narrative root names unknown node {root}")));
        }
        if !roots.insert(root.clone()) {
            return Err(error(format!("narrative root {root} is duplicated")));
        }
    }
    let mut edge_ids = BTreeSet::new();
    let mut contains_orders = BTreeSet::new();
    let mut structural_edges = Vec::new();
    for edge in &mut definition.edges {
        nonempty_bounded(&edge.id, "narrative edge id", MAX_MODEL_IDENTIFIER_BYTES)?;
        nonempty_bounded(
            &edge.relation,
            "narrative edge relation",
            MAX_MODEL_IDENTIFIER_BYTES,
        )?;
        if !edge_ids.insert(edge.id.clone()) {
            return Err(error("narrative graph contains a duplicate edge id"));
        }
        if edge.relation == "relates" {
            return Err(error(format!(
                "narrative edge {} must use a specific relation instead of relates",
                edge.id
            )));
        }
        if matches!(edge.family, NarrativeEdgeFamily::Structural)
            != matches!(edge.relation.as_str(), "contains" | "next")
        {
            return Err(error(format!(
                "narrative edge {} must pair the structural family exactly with contains or next",
                edge.id
            )));
        }
        for endpoint in [&edge.source, &edge.target] {
            match endpoint {
                NarrativeEndpoint::Node { node_id } => {
                    if !nodes.contains_key(node_id) {
                        return Err(error(format!(
                            "narrative edge {} names unknown node {node_id}",
                            edge.id
                        )));
                    }
                }
                NarrativeEndpoint::Anchor {
                    anchor_id, path, ..
                } => {
                    nonempty_bounded(anchor_id, "narrative anchor id", MAX_MODEL_IDENTIFIER_BYTES)?;
                    if let Some(path) = path {
                        if !path.starts_with('/') || path.len() > MAX_NARRATIVE_STRING_BYTES {
                            return Err(error(format!(
                                "narrative edge {} anchor path must be a bounded RFC 6901 JSON Pointer",
                                edge.id
                            )));
                        }
                    }
                }
            }
        }
        if edge.relation == "contains" || edge.relation == "next" {
            let Some(source) = endpoint_node_id(&edge.source) else {
                return Err(error(format!(
                    "structural narrative edge {} must connect nodes",
                    edge.id
                )));
            };
            let Some(target) = endpoint_node_id(&edge.target) else {
                return Err(error(format!(
                    "structural narrative edge {} must connect nodes",
                    edge.id
                )));
            };
            structural_edges.push((source.to_owned(), target.to_owned(), edge.relation.clone()));
            if edge.relation == "contains" {
                let order = edge
                    .order
                    .ok_or_else(|| error(format!("contains edge {} requires an order", edge.id)))?;
                if !contains_orders.insert((source.to_owned(), order)) {
                    return Err(error(format!(
                        "contains siblings under {source} reuse order {order}"
                    )));
                }
            }
        }
        if let Some(explanation) = &edge.explanation {
            if explanation.len() > MAX_NARRATIVE_STRING_BYTES {
                return Err(error(format!(
                    "narrative edge {} explanation is too long",
                    edge.id
                )));
            }
        }
        validate_scopes(&mut edge.access_scopes, "narrative edge access scope")?;
        if edge.provenance.is_empty() {
            return Err(error(format!(
                "narrative edge {} requires provenance",
                edge.id
            )));
        }
    }
    validate_structural_acyclicity(nodes.keys(), &structural_edges)?;
    validate_component_grounding(&definition, nodes.keys())?;
    let graph_hash = hash_serializable(&definition)?;
    Ok(CompiledNarrativeGraph {
        graph_hash,
        definition,
        nodes,
    })
}

/// A node or an edge, identified by its id.
trait KeyedRecord: Clone + PartialEq {
    fn key(&self) -> &str;
    /// Whether two records are written identically, and so hash identically.
    /// `==` is not enough for a record with decimal numbers: it holds between
    /// 0.0 and -0.0, which are written, and hashed, differently.
    fn same(&self, other: &Self) -> bool;
}

impl KeyedRecord for NarrativeNode {
    fn key(&self) -> &str {
        &self.id
    }
    fn same(&self, other: &Self) -> bool {
        self == other && self.number_bits() == other.number_bits()
    }
}

impl NarrativeNode {
    /// The bits of every decimal number a node can hold.
    fn number_bits(&self) -> [Option<u64>; 7] {
        let (first, second) = match &self.uncertainty {
            ClaimUncertainty::StandardDeviation { value } => (Some(*value), None),
            ClaimUncertainty::Interval { lower, upper } => (Some(*lower), Some(*upper)),
            ClaimUncertainty::Exact | ClaimUncertainty::Unknown => (None, None),
        };
        [
            self.value_time,
            self.evidence_cutoff,
            self.interval.as_ref().map(|interval| interval.start),
            self.interval.as_ref().map(|interval| interval.end),
            self.authority.as_ref().map(|authority| authority.weight),
            first,
            second,
        ]
        .map(|number| number.map(f64::to_bits))
    }
}

impl KeyedRecord for NarrativeEdge {
    fn key(&self) -> &str {
        &self.id
    }
    fn same(&self, other: &Self) -> bool {
        self == other
    }
}

fn strictly_sorted<T: KeyedRecord>(records: &[T]) -> bool {
    records.windows(2).all(|pair| pair[0].key() < pair[1].key())
}

/// The positional change from one definition to its successor. Compiled
/// definitions keep nodes and edges sorted by id; for those a linear merge
/// gives exactly the operations of the general construction (removals, then
/// insertions and replacements in successor order, never a move).
pub(crate) fn build_narrative_graph_delta(
    previous: &NarrativeGraphDefinition,
    successor: &NarrativeGraphDefinition,
) -> NarrativeGraphDelta {
    if !(strictly_sorted(&previous.nodes)
        && strictly_sorted(&successor.nodes)
        && strictly_sorted(&previous.edges)
        && strictly_sorted(&successor.edges))
    {
        return build_narrative_graph_delta_general(previous, successor);
    }
    NarrativeGraphDelta {
        root_operations: root_patch_operations(&previous.roots, &successor.roots),
        node_operations: sorted_patch_operations(
            &previous.nodes,
            &successor.nodes,
            |node| NarrativeNodePatchOperation::Remove {
                node_id: node.id.clone(),
            },
            |index, node| NarrativeNodePatchOperation::Insert {
                index,
                node: node.clone(),
            },
            |node| NarrativeNodePatchOperation::Replace { node: node.clone() },
        ),
        edge_operations: sorted_patch_operations(
            &previous.edges,
            &successor.edges,
            |edge| NarrativeEdgePatchOperation::Remove {
                edge_id: edge.id.clone(),
            },
            |index, edge| NarrativeEdgePatchOperation::Insert {
                index,
                edge: edge.clone(),
            },
            |edge| NarrativeEdgePatchOperation::Replace { edge: edge.clone() },
        ),
    }
}

fn sorted_patch_operations<T: KeyedRecord, Operation>(
    previous: &[T],
    successor: &[T],
    remove: impl Fn(&T) -> Operation,
    insert: impl Fn(usize, &T) -> Operation,
    replace: impl Fn(&T) -> Operation,
) -> Vec<Operation> {
    let mut operations = Vec::new();
    let mut cursor = 0;
    for record in previous {
        while cursor < successor.len() && successor[cursor].key() < record.key() {
            cursor += 1;
        }
        if cursor < successor.len() && successor[cursor].key() == record.key() {
            cursor += 1;
        } else {
            operations.push(remove(record));
        }
    }
    let mut cursor = 0;
    for (index, target) in successor.iter().enumerate() {
        while cursor < previous.len() && previous[cursor].key() < target.key() {
            cursor += 1;
        }
        if cursor < previous.len() && previous[cursor].key() == target.key() {
            if !previous[cursor].same(target) {
                operations.push(replace(target));
            }
            cursor += 1;
        } else {
            operations.push(insert(index, target));
        }
    }
    operations
}

fn root_patch_operations(
    previous: &[String],
    successor: &[String],
) -> Vec<NarrativeRootPatchOperation> {
    let mut root_operations = Vec::new();
    let mut roots = previous.to_vec();
    for node_id in previous
        .iter()
        .filter(|node_id| !successor.contains(node_id))
    {
        root_operations.push(NarrativeRootPatchOperation::Remove {
            node_id: node_id.clone(),
        });
        roots.retain(|existing| existing != node_id);
    }
    for (index, node_id) in successor.iter().enumerate() {
        match roots.iter().position(|existing| existing == node_id) {
            None => {
                root_operations.push(NarrativeRootPatchOperation::Insert {
                    index,
                    node_id: node_id.clone(),
                });
                roots.insert(index, node_id.clone());
            }
            Some(current) if current != index => {
                root_operations.push(NarrativeRootPatchOperation::Move {
                    node_id: node_id.clone(),
                    index,
                });
                let moved = roots.remove(current);
                roots.insert(index, moved);
            }
            Some(_) => {}
        }
    }
    debug_assert_eq!(roots, successor);
    root_operations
}

/// The general construction, for definitions whose records are not sorted.
pub(crate) fn build_narrative_graph_delta_general(
    previous: &NarrativeGraphDefinition,
    successor: &NarrativeGraphDefinition,
) -> NarrativeGraphDelta {
    let root_operations = root_patch_operations(&previous.roots, &successor.roots);

    let mut node_operations = Vec::new();
    let successor_node_ids: BTreeSet<&str> = successor
        .nodes
        .iter()
        .map(|node| node.id.as_str())
        .collect();
    let mut nodes = previous.nodes.clone();
    for node_id in previous
        .nodes
        .iter()
        .map(|node| node.id.as_str())
        .filter(|node_id| !successor_node_ids.contains(node_id))
    {
        node_operations.push(NarrativeNodePatchOperation::Remove {
            node_id: node_id.to_owned(),
        });
        nodes.retain(|node| node.id != node_id);
    }
    for (index, target) in successor.nodes.iter().enumerate() {
        match nodes.iter().position(|node| node.id == target.id) {
            None => {
                node_operations.push(NarrativeNodePatchOperation::Insert {
                    index,
                    node: target.clone(),
                });
                nodes.insert(index, target.clone());
            }
            Some(current) => {
                if current != index {
                    node_operations.push(NarrativeNodePatchOperation::Move {
                        node_id: target.id.clone(),
                        index,
                    });
                    let moved = nodes.remove(current);
                    nodes.insert(index, moved);
                }
                if !nodes[index].same(target) {
                    node_operations.push(NarrativeNodePatchOperation::Replace {
                        node: target.clone(),
                    });
                    nodes[index] = target.clone();
                }
            }
        }
    }

    let mut edge_operations = Vec::new();
    let successor_edge_ids: BTreeSet<&str> = successor
        .edges
        .iter()
        .map(|edge| edge.id.as_str())
        .collect();
    let mut edges = previous.edges.clone();
    for edge_id in previous
        .edges
        .iter()
        .map(|edge| edge.id.as_str())
        .filter(|edge_id| !successor_edge_ids.contains(edge_id))
    {
        edge_operations.push(NarrativeEdgePatchOperation::Remove {
            edge_id: edge_id.to_owned(),
        });
        edges.retain(|edge| edge.id != edge_id);
    }
    for (index, target) in successor.edges.iter().enumerate() {
        match edges.iter().position(|edge| edge.id == target.id) {
            None => {
                edge_operations.push(NarrativeEdgePatchOperation::Insert {
                    index,
                    edge: target.clone(),
                });
                edges.insert(index, target.clone());
            }
            Some(current) => {
                if current != index {
                    edge_operations.push(NarrativeEdgePatchOperation::Move {
                        edge_id: target.id.clone(),
                        index,
                    });
                    let moved = edges.remove(current);
                    edges.insert(index, moved);
                }
                if !edges[index].same(target) {
                    edge_operations.push(NarrativeEdgePatchOperation::Replace {
                        edge: target.clone(),
                    });
                    edges[index] = target.clone();
                }
            }
        }
    }

    debug_assert_eq!(nodes, successor.nodes);
    debug_assert_eq!(edges, successor.edges);
    NarrativeGraphDelta {
        root_operations,
        node_operations,
        edge_operations,
    }
}

fn checked_insert_index(index: usize, len: usize, label: &str) -> EngineResult<()> {
    if index > len {
        return Err(error(format!(
            "narrative {label} patch insertion index {index} exceeds length {len}"
        )));
    }
    Ok(())
}

fn apply_root_operations(
    roots: &mut Vec<String>,
    operations: &[NarrativeRootPatchOperation],
) -> EngineResult<()> {
    for operation in operations {
        match operation {
            NarrativeRootPatchOperation::Insert { index, node_id } => {
                checked_insert_index(*index, roots.len(), "root")?;
                if roots.contains(node_id) {
                    return Err(error("narrative root patch inserts an existing root"));
                }
                roots.insert(*index, node_id.clone());
            }
            NarrativeRootPatchOperation::Remove { node_id } => {
                let index = roots
                    .iter()
                    .position(|existing| existing == node_id)
                    .ok_or_else(|| error("narrative root patch removes an unknown root"))?;
                roots.remove(index);
            }
            NarrativeRootPatchOperation::Move { node_id, index } => {
                let current = roots
                    .iter()
                    .position(|existing| existing == node_id)
                    .ok_or_else(|| error("narrative root patch moves an unknown root"))?;
                let moved = roots.remove(current);
                checked_insert_index(*index, roots.len(), "root move")?;
                roots.insert(*index, moved);
            }
        }
    }
    Ok(())
}

/// The positional reference applier. The session keeps revisions as
/// [`MaterializedNarrative`] instead; tests check that both agree.
#[cfg(test)]
pub(crate) fn apply_narrative_revision_record(
    previous: Option<&NarrativeGraphDefinition>,
    record: &StoredNarrativeRevision,
) -> EngineResult<NarrativeGraphDefinition> {
    if record.schema != NARRATIVE_REVISION_STORE_SCHEMA {
        return Err(error(format!(
            "unsupported narrative revision record schema {}; expected {NARRATIVE_REVISION_STORE_SCHEMA}",
            record.schema
        )));
    }
    let (mut roots, mut nodes, mut edges) = match (&record.payload, previous) {
        (
            NarrativeRevisionPayload::Root {
                roots,
                nodes,
                edges,
            },
            None,
        ) => {
            if record.revision.number != 0 || record.revision.previous_graph_hash.is_some() {
                return Err(error("narrative root record has invalid revision metadata"));
            }
            (roots.clone(), nodes.clone(), edges.clone())
        }
        (NarrativeRevisionPayload::Delta { delta }, Some(previous)) => {
            if record.revision.number == 0 || record.revision.previous_graph_hash.is_none() {
                return Err(error(
                    "narrative delta record has invalid revision metadata",
                ));
            }
            let mut roots = previous.roots.clone();
            let mut nodes = previous.nodes.clone();
            let mut edges = previous.edges.clone();
            apply_root_operations(&mut roots, &delta.root_operations)?;
            for operation in &delta.node_operations {
                match operation {
                    NarrativeNodePatchOperation::Insert { index, node } => {
                        checked_insert_index(*index, nodes.len(), "node")?;
                        if nodes.iter().any(|existing| existing.id == node.id) {
                            return Err(error("narrative node patch inserts an existing node"));
                        }
                        nodes.insert(*index, node.clone());
                    }
                    NarrativeNodePatchOperation::Replace { node } => {
                        let current = nodes
                            .iter()
                            .position(|existing| existing.id == node.id)
                            .ok_or_else(|| {
                                error("narrative node patch replaces an unknown node")
                            })?;
                        nodes[current] = node.clone();
                    }
                    NarrativeNodePatchOperation::Remove { node_id } => {
                        let current = nodes
                            .iter()
                            .position(|existing| existing.id == *node_id)
                            .ok_or_else(|| error("narrative node patch removes an unknown node"))?;
                        nodes.remove(current);
                    }
                    NarrativeNodePatchOperation::Move { node_id, index } => {
                        let current = nodes
                            .iter()
                            .position(|existing| existing.id == *node_id)
                            .ok_or_else(|| error("narrative node patch moves an unknown node"))?;
                        let moved = nodes.remove(current);
                        checked_insert_index(*index, nodes.len(), "node move")?;
                        nodes.insert(*index, moved);
                    }
                }
            }
            for operation in &delta.edge_operations {
                match operation {
                    NarrativeEdgePatchOperation::Insert { index, edge } => {
                        checked_insert_index(*index, edges.len(), "edge")?;
                        if edges.iter().any(|existing| existing.id == edge.id) {
                            return Err(error("narrative edge patch inserts an existing edge"));
                        }
                        edges.insert(*index, edge.clone());
                    }
                    NarrativeEdgePatchOperation::Replace { edge } => {
                        let current = edges
                            .iter()
                            .position(|existing| existing.id == edge.id)
                            .ok_or_else(|| {
                                error("narrative edge patch replaces an unknown edge")
                            })?;
                        edges[current] = edge.clone();
                    }
                    NarrativeEdgePatchOperation::Remove { edge_id } => {
                        let current = edges
                            .iter()
                            .position(|existing| existing.id == *edge_id)
                            .ok_or_else(|| error("narrative edge patch removes an unknown edge"))?;
                        edges.remove(current);
                    }
                    NarrativeEdgePatchOperation::Move { edge_id, index } => {
                        let current = edges
                            .iter()
                            .position(|existing| existing.id == *edge_id)
                            .ok_or_else(|| error("narrative edge patch moves an unknown edge"))?;
                        let moved = edges.remove(current);
                        checked_insert_index(*index, edges.len(), "edge move")?;
                        edges.insert(*index, moved);
                    }
                }
            }
            (roots, nodes, edges)
        }
        (NarrativeRevisionPayload::Root { .. }, Some(_)) => {
            return Err(error("non-root narrative revision stores a root payload"));
        }
        (NarrativeRevisionPayload::Delta { .. }, None) => {
            return Err(error("narrative root revision stores a delta payload"));
        }
    };
    Ok(NarrativeGraphDefinition {
        schema: record.graph_schema.clone(),
        id: record.graph_id.clone(),
        revision: record.revision.clone(),
        source: record.source.clone(),
        roots: std::mem::take(&mut roots),
        nodes: std::mem::take(&mut nodes),
        edges: std::mem::take(&mut edges),
    })
}

/// What a revision's definition takes from its stored record besides its roots, nodes and edges.
pub(crate) trait RevisionFields {
    fn graph_schema(&self) -> &str;
    fn graph_id(&self) -> &str;
    fn revision(&self) -> &NarrativeGraphRevision;
    fn source(&self) -> &NarrativeGraphSource;
}

impl RevisionFields for StoredNarrativeRevision {
    fn graph_schema(&self) -> &str {
        &self.graph_schema
    }
    fn graph_id(&self) -> &str {
        &self.graph_id
    }
    fn revision(&self) -> &NarrativeGraphRevision {
        &self.revision
    }
    fn source(&self) -> &NarrativeGraphSource {
        &self.source
    }
}

/// One stored revision's roots, nodes and edges. Nodes and edges are persistent
/// maps keyed by id: a revision shares every unchanged record with its parent.
/// The session caches heads and recently read revisions; another revision is rebuilt
/// from the nearest cached ancestor. Iteration
/// is in id order, the order a compiled definition keeps.
#[derive(Debug, Clone)]
pub(crate) struct MaterializedNarrative {
    roots: Vec<String>,
    nodes: RedBlackTreeMapSync<String, Arc<NarrativeNode>>,
    edges: RedBlackTreeMapSync<String, Arc<NarrativeEdge>>,
}

impl MaterializedNarrative {
    /// A conservative cache charge: serialized payload bytes for every record, even when records are shared.
    /// Counting avoids allocating a second serialized graph. An unrepresentable charge keeps at most this entry.
    pub(crate) fn cache_bytes(&self) -> usize {
        let roots = crate::limits::serialized_size(&self.roots).unwrap_or(usize::MAX);
        self.nodes
            .iter()
            .map(|(_, node)| crate::limits::serialized_size(node.as_ref()).unwrap_or(usize::MAX))
            .chain(self.edges.iter().map(|(_, edge)| {
                crate::limits::serialized_size(edge.as_ref()).unwrap_or(usize::MAX)
            }))
            .fold(roots, usize::saturating_add)
    }

    /// Applies one stored revision to its parent's materialization; a root
    /// record has no parent. Rejects exactly what the positional applier rejects.
    pub(crate) fn apply(
        previous: Option<&Self>,
        record: &StoredNarrativeRevision,
    ) -> EngineResult<Self> {
        if record.schema != NARRATIVE_REVISION_STORE_SCHEMA {
            return Err(error(format!(
                "unsupported narrative revision record schema {}; expected {NARRATIVE_REVISION_STORE_SCHEMA}",
                record.schema
            )));
        }
        match (&record.payload, previous) {
            (
                NarrativeRevisionPayload::Root {
                    roots,
                    nodes,
                    edges,
                },
                None,
            ) => {
                if record.revision.number != 0 || record.revision.previous_graph_hash.is_some() {
                    return Err(error("narrative root record has invalid revision metadata"));
                }
                let mut materialized = Self {
                    roots: roots.clone(),
                    nodes: RedBlackTreeMap::new_sync(),
                    edges: RedBlackTreeMap::new_sync(),
                };
                for node in nodes {
                    if materialized.nodes.contains_key(&node.id) {
                        return Err(error(format!(
                            "narrative root record repeats node {}",
                            node.id
                        )));
                    }
                    materialized
                        .nodes
                        .insert_mut(node.id.clone(), Arc::new(node.clone()));
                }
                for edge in edges {
                    if materialized.edges.contains_key(&edge.id) {
                        return Err(error(format!(
                            "narrative root record repeats edge {}",
                            edge.id
                        )));
                    }
                    materialized
                        .edges
                        .insert_mut(edge.id.clone(), Arc::new(edge.clone()));
                }
                Ok(materialized)
            }
            (NarrativeRevisionPayload::Delta { delta }, Some(previous)) => {
                if record.revision.number == 0 || record.revision.previous_graph_hash.is_none() {
                    return Err(error(
                        "narrative delta record has invalid revision metadata",
                    ));
                }
                let mut next = previous.clone();
                apply_root_operations(&mut next.roots, &delta.root_operations)?;
                // Ids fix the order of nodes and edges, so a move changes
                // nothing here; its target must still exist and fit.
                for operation in &delta.node_operations {
                    match operation {
                        NarrativeNodePatchOperation::Insert { index, node } => {
                            checked_insert_index(*index, next.nodes.size(), "node")?;
                            if next.nodes.contains_key(&node.id) {
                                return Err(error("narrative node patch inserts an existing node"));
                            }
                            next.nodes
                                .insert_mut(node.id.clone(), Arc::new(node.clone()));
                        }
                        NarrativeNodePatchOperation::Replace { node } => {
                            if !next.nodes.contains_key(&node.id) {
                                return Err(error("narrative node patch replaces an unknown node"));
                            }
                            next.nodes
                                .insert_mut(node.id.clone(), Arc::new(node.clone()));
                        }
                        NarrativeNodePatchOperation::Remove { node_id } => {
                            if !next.nodes.remove_mut(node_id) {
                                return Err(error("narrative node patch removes an unknown node"));
                            }
                        }
                        NarrativeNodePatchOperation::Move { node_id, index } => {
                            if !next.nodes.contains_key(node_id) {
                                return Err(error("narrative node patch moves an unknown node"));
                            }
                            checked_insert_index(*index, next.nodes.size() - 1, "node move")?;
                        }
                    }
                }
                for operation in &delta.edge_operations {
                    match operation {
                        NarrativeEdgePatchOperation::Insert { index, edge } => {
                            checked_insert_index(*index, next.edges.size(), "edge")?;
                            if next.edges.contains_key(&edge.id) {
                                return Err(error("narrative edge patch inserts an existing edge"));
                            }
                            next.edges
                                .insert_mut(edge.id.clone(), Arc::new(edge.clone()));
                        }
                        NarrativeEdgePatchOperation::Replace { edge } => {
                            if !next.edges.contains_key(&edge.id) {
                                return Err(error("narrative edge patch replaces an unknown edge"));
                            }
                            next.edges
                                .insert_mut(edge.id.clone(), Arc::new(edge.clone()));
                        }
                        NarrativeEdgePatchOperation::Remove { edge_id } => {
                            if !next.edges.remove_mut(edge_id) {
                                return Err(error("narrative edge patch removes an unknown edge"));
                            }
                        }
                        NarrativeEdgePatchOperation::Move { edge_id, index } => {
                            if !next.edges.contains_key(edge_id) {
                                return Err(error("narrative edge patch moves an unknown edge"));
                            }
                            checked_insert_index(*index, next.edges.size() - 1, "edge move")?;
                        }
                    }
                }
                Ok(next)
            }
            (NarrativeRevisionPayload::Root { .. }, Some(_)) => {
                Err(error("non-root narrative revision stores a root payload"))
            }
            (NarrativeRevisionPayload::Delta { .. }, None) => {
                Err(error("narrative root revision stores a delta payload"))
            }
        }
    }

    /// The definition this revision holds, with nodes and edges in id order.
    pub(crate) fn definition(&self, record: &impl RevisionFields) -> NarrativeGraphDefinition {
        NarrativeGraphDefinition {
            schema: record.graph_schema().to_owned(),
            id: record.graph_id().to_owned(),
            revision: record.revision().clone(),
            source: record.source().clone(),
            roots: self.roots.clone(),
            nodes: self
                .nodes
                .values()
                .map(|node| node.as_ref().clone())
                .collect(),
            edges: self
                .edges
                .values()
                .map(|edge| edge.as_ref().clone())
                .collect(),
        }
    }

    /// Whether this holds exactly the records of a compiled definition.
    pub(crate) fn matches(&self, definition: &NarrativeGraphDefinition) -> bool {
        self.roots == definition.roots
            && self.nodes.size() == definition.nodes.len()
            && self.edges.size() == definition.edges.len()
            && self
                .nodes
                .values()
                .zip(&definition.nodes)
                .all(|(held, node)| held.same(node))
            && self
                .edges
                .values()
                .zip(&definition.edges)
                .all(|(held, edge)| held.same(edge))
    }
}

/// The compiled view of a stored revision. It was validated and hashed when it
/// was stored, so a read builds the view without validating or hashing again.
pub(crate) fn compiled_stored_narrative(
    graph_hash: &str,
    definition: NarrativeGraphDefinition,
) -> CompiledNarrativeGraph {
    let nodes = definition
        .nodes
        .iter()
        .map(|node| (node.id.clone(), node.clone()))
        .collect();
    CompiledNarrativeGraph {
        graph_hash: graph_hash.to_owned(),
        definition,
        nodes,
    }
}

/// The successor of a revision by change: the predecessor with the upserts
/// and removals applied strictly. A removal must name a record the
/// predecessor has, and no record may be named twice or both removed and
/// replaced. Replacements keep their place and new records follow.
pub(crate) fn apply_narrative_change(
    previous: &NarrativeGraphDefinition,
    change: &NarrativeGraphChange,
) -> EngineResult<NarrativeGraphDefinition> {
    if change.schema != NARRATIVE_CHANGE_SCHEMA {
        return Err(error(format!(
            "unsupported narrative change schema {}; expected {NARRATIVE_CHANGE_SCHEMA}",
            change.schema
        )));
    }
    if change.revision.previous_graph_hash.as_deref() != Some(change.previous_graph_hash.as_str()) {
        return Err(error(
            "A revision by change must link revision.previous_graph_hash to previous_graph_hash.",
        ));
    }
    Ok(NarrativeGraphDefinition {
        schema: previous.schema.clone(),
        id: previous.id.clone(),
        revision: change.revision.clone(),
        source: change
            .source
            .clone()
            .unwrap_or_else(|| previous.source.clone()),
        roots: change
            .roots
            .clone()
            .unwrap_or_else(|| previous.roots.clone()),
        nodes: apply_record_change(
            &previous.nodes,
            &change.upsert_nodes,
            &change.remove_node_ids,
            "node",
        )?,
        edges: apply_record_change(
            &previous.edges,
            &change.upsert_edges,
            &change.remove_edge_ids,
            "edge",
        )?,
    })
}

fn apply_record_change<T: KeyedRecord>(
    previous: &[T],
    upserts: &[T],
    removals: &[String],
    label: &str,
) -> EngineResult<Vec<T>> {
    let mut named = BTreeSet::new();
    for record in upserts {
        if !named.insert(record.key()) {
            return Err(error(format!(
                "The change names {label} {} twice.",
                record.key()
            )));
        }
    }
    let existing: BTreeSet<&str> = previous.iter().map(KeyedRecord::key).collect();
    let mut removed = BTreeSet::new();
    for record_id in removals {
        if named.contains(record_id.as_str()) || !removed.insert(record_id.as_str()) {
            return Err(error(format!(
                "The change both removes and replaces {label} {record_id}, or removes it twice."
            )));
        }
        if !existing.contains(record_id.as_str()) {
            return Err(error(format!(
                "The change removes {label} {record_id}, which the predecessor does not have."
            )));
        }
    }
    let replacements: BTreeMap<&str, &T> = upserts
        .iter()
        .map(|record| (record.key(), record))
        .collect();
    let mut records: Vec<T> = previous
        .iter()
        .filter(|record| !removed.contains(record.key()))
        .map(|record| {
            replacements
                .get(record.key())
                .map_or_else(|| record.clone(), |replacement| (*replacement).clone())
        })
        .collect();
    records.extend(
        upserts
            .iter()
            .filter(|record| !existing.contains(record.key()))
            .cloned(),
    );
    Ok(records)
}

/// The insertion provenance of a revision by change: the records the change
/// adds, in the change's own order, as a batch records them. The rest of the
/// successor's order is its predecessor's, which the store already holds, so a
/// change that adds nothing, such as a rebind to a successor model, names no
/// identifiers instead of every record in the graph.
pub(crate) fn narrative_change_insertion_order(
    previous: &NarrativeGraphDefinition,
    change: &NarrativeGraphChange,
) -> NarrativeInsertionOrder {
    fn added<'a>(
        previous: impl Iterator<Item = &'a str>,
        named: impl Iterator<Item = &'a str>,
    ) -> Vec<String> {
        let mut seen: BTreeSet<&str> = previous.collect();
        named
            .filter(|id| seen.insert(id))
            .map(str::to_owned)
            .collect()
    }
    NarrativeInsertionOrder {
        scope: NarrativeInsertionScope::AdditiveBatch,
        root_ids: added(
            previous.roots.iter().map(String::as_str),
            change.roots.iter().flatten().map(String::as_str),
        ),
        node_ids: added(
            previous.nodes.iter().map(KeyedRecord::key),
            change.upsert_nodes.iter().map(KeyedRecord::key),
        ),
        edge_ids: added(
            previous.edges.iter().map(KeyedRecord::key),
            change.upsert_edges.iter().map(KeyedRecord::key),
        ),
    }
}

pub(crate) fn validate_narrative_insertion_order(
    record: &StoredNarrativeRevision,
    materialized: &NarrativeGraphDefinition,
) -> EngineResult<()> {
    fn unique(values: &[String]) -> bool {
        values.iter().collect::<BTreeSet<_>>().len() == values.len()
    }
    let order = &record.insertion_order;
    if !unique(&order.root_ids) || !unique(&order.node_ids) || !unique(&order.edge_ids) {
        return Err(error(
            "narrative insertion-order provenance contains duplicate identifiers",
        ));
    }
    match order.scope {
        NarrativeInsertionScope::FullDefinition => {
            let materialized_roots: BTreeSet<&str> =
                materialized.roots.iter().map(String::as_str).collect();
            let materialized_nodes: BTreeSet<&str> = materialized
                .nodes
                .iter()
                .map(|node| node.id.as_str())
                .collect();
            let materialized_edges: BTreeSet<&str> = materialized
                .edges
                .iter()
                .map(|edge| edge.id.as_str())
                .collect();
            if order
                .root_ids
                .iter()
                .map(String::as_str)
                .collect::<BTreeSet<_>>()
                != materialized_roots
                || order
                    .node_ids
                    .iter()
                    .map(String::as_str)
                    .collect::<BTreeSet<_>>()
                    != materialized_nodes
                || order
                    .edge_ids
                    .iter()
                    .map(String::as_str)
                    .collect::<BTreeSet<_>>()
                    != materialized_edges
            {
                return Err(error(
                    "full-definition insertion provenance does not name exactly the materialized graph records",
                ));
            }
        }
        NarrativeInsertionScope::AdditiveBatch => {
            let NarrativeRevisionPayload::Delta { delta } = &record.payload else {
                return Err(error(
                    "additive insertion provenance requires a narrative delta payload",
                ));
            };
            let added_roots: Vec<&str> = delta
                .root_operations
                .iter()
                .filter_map(|operation| match operation {
                    NarrativeRootPatchOperation::Insert { node_id, .. } => Some(node_id.as_str()),
                    _ => None,
                })
                .collect();
            let added_nodes: Vec<&str> = delta
                .node_operations
                .iter()
                .filter_map(|operation| match operation {
                    NarrativeNodePatchOperation::Insert { node, .. } => Some(node.id.as_str()),
                    _ => None,
                })
                .collect();
            let added_edges: Vec<&str> = delta
                .edge_operations
                .iter()
                .filter_map(|operation| match operation {
                    NarrativeEdgePatchOperation::Insert { edge, .. } => Some(edge.id.as_str()),
                    _ => None,
                })
                .collect();
            if order
                .root_ids
                .iter()
                .map(String::as_str)
                .collect::<BTreeSet<_>>()
                != added_roots.into_iter().collect()
                || order
                    .node_ids
                    .iter()
                    .map(String::as_str)
                    .collect::<BTreeSet<_>>()
                    != added_nodes.into_iter().collect()
                || order
                    .edge_ids
                    .iter()
                    .map(String::as_str)
                    .collect::<BTreeSet<_>>()
                    != added_edges.into_iter().collect()
            {
                return Err(error(
                    "additive insertion provenance does not name exactly the inserted delta records",
                ));
            }
        }
    }
    Ok(())
}

pub fn validate_narrative_batch(
    batch: &mut NarrativeGraphBatch,
    previous: &NarrativeGraphDefinition,
) -> EngineResult<()> {
    if batch.schema != NARRATIVE_BATCH_SCHEMA {
        return Err(error(format!(
            "unsupported narrative batch schema {}; expected {NARRATIVE_BATCH_SCHEMA}",
            batch.schema
        )));
    }
    nonempty_bounded(
        &batch.previous_graph_hash,
        "narrative batch previous graph hash",
        MAX_MODEL_IDENTIFIER_BYTES,
    )?;
    nonempty_bounded(
        &batch.reason,
        "narrative batch reason",
        MAX_NARRATIVE_STRING_BYTES,
    )?;
    if batch.provenance.is_empty() {
        return Err(error("narrative batch requires provenance"));
    }
    for item in &batch.provenance {
        nonempty_bounded(
            item,
            "narrative batch provenance",
            MAX_NARRATIVE_STRING_BYTES,
        )?;
    }
    if batch.add_roots.is_empty() && batch.add_nodes.is_empty() && batch.add_edges.is_empty() {
        return Err(error("narrative batch must add a root, node, or edge"));
    }
    if batch.add_roots.len() > MAX_NARRATIVE_ROOTS
        || batch.add_nodes.len() > MAX_NARRATIVE_NODES
        || batch.add_edges.len() > MAX_NARRATIVE_EDGES
    {
        return Err(error("narrative batch exceeds a root, node, or edge limit"));
    }
    let mut added_roots = BTreeSet::new();
    for root in &batch.add_roots {
        if !added_roots.insert(root.clone()) {
            return Err(error(format!("narrative batch root {root} is duplicated")));
        }
    }

    let existing: BTreeSet<String> = previous.nodes.iter().map(|node| node.id.clone()).collect();
    let mut added = BTreeSet::new();
    for node in &batch.add_nodes {
        if existing.contains(&node.id) || !added.insert(node.id.clone()) {
            return Err(error(format!(
                "narrative batch node {} collides with an existing or added node",
                node.id
            )));
        }
    }
    let existing_edges: BTreeSet<String> =
        previous.edges.iter().map(|edge| edge.id.clone()).collect();
    let mut added_edges = BTreeSet::new();
    for edge in &batch.add_edges {
        if existing_edges.contains(&edge.id) || !added_edges.insert(edge.id.clone()) {
            return Err(error(format!(
                "narrative batch edge {} collides with an existing or added edge",
                edge.id
            )));
        }
    }
    for root in &batch.add_roots {
        if !existing.contains(root) && !added.contains(root) {
            return Err(error(format!(
                "narrative batch root names unknown node {root}"
            )));
        }
        if !existing.is_empty() && !added.contains(root) {
            return Err(error(format!(
                "narrative batch can only add a newly added node as root; {root} already exists"
            )));
        }
    }
    if added.is_empty() {
        return Ok(());
    }

    let mut adjacency = BTreeMap::<String, Vec<String>>::new();
    let mut bridged = BTreeSet::new();
    for edge in &batch.add_edges {
        let source = endpoint_node_id(&edge.source);
        let target = endpoint_node_id(&edge.target);
        match (source, target) {
            (Some(source), Some(target)) if added.contains(source) && added.contains(target) => {
                adjacency
                    .entry(source.to_owned())
                    .or_default()
                    .push(target.to_owned());
                adjacency
                    .entry(target.to_owned())
                    .or_default()
                    .push(source.to_owned());
            }
            (Some(source), Some(target)) => {
                if added.contains(source) && existing.contains(target) {
                    bridged.insert(source.to_owned());
                }
                if added.contains(target) && existing.contains(source) {
                    bridged.insert(target.to_owned());
                }
            }
            (Some(node), None) | (None, Some(node)) if added.contains(node) => {
                bridged.insert(node.to_owned());
            }
            _ => {}
        }
    }
    let initial_roots: BTreeSet<String> = if existing.is_empty() {
        batch.add_roots.iter().cloned().collect()
    } else {
        BTreeSet::new()
    };
    let mut visited = BTreeSet::new();
    for start in &added {
        if visited.contains(start) {
            continue;
        }
        let mut component = BTreeSet::new();
        let mut queue = VecDeque::from([start.clone()]);
        visited.insert(start.clone());
        while let Some(node) = queue.pop_front() {
            component.insert(node.clone());
            for neighbor in adjacency.get(&node).into_iter().flatten() {
                if visited.insert(neighbor.clone()) {
                    queue.push_back(neighbor.clone());
                }
            }
        }
        if !component
            .iter()
            .any(|node| bridged.contains(node) || initial_roots.contains(node))
        {
            return Err(error(format!(
                "narrative batch would create an unconnected new-node component beginning at {}; connect it to an existing node or stable anchor in the same batch{}",
                start,
                if existing.is_empty() {
                    ", or declare its first node as a root"
                } else {
                    ""
                }
            )));
        }
    }
    Ok(())
}

fn validate_component_grounding<'a>(
    definition: &NarrativeGraphDefinition,
    node_ids: impl Iterator<Item = &'a String>,
) -> EngineResult<()> {
    let nodes: BTreeSet<String> = node_ids.cloned().collect();
    let roots: BTreeSet<&str> = definition.roots.iter().map(String::as_str).collect();
    let mut adjacency = BTreeMap::<String, Vec<String>>::new();
    let mut externally_anchored = BTreeSet::new();
    for edge in &definition.edges {
        let source = endpoint_node_id(&edge.source);
        let target = endpoint_node_id(&edge.target);
        match (source, target) {
            (Some(source), Some(target)) => {
                adjacency
                    .entry(source.to_owned())
                    .or_default()
                    .push(target.to_owned());
                adjacency
                    .entry(target.to_owned())
                    .or_default()
                    .push(source.to_owned());
            }
            (Some(node), None) | (None, Some(node)) => {
                externally_anchored.insert(node.to_owned());
            }
            (None, None) => {}
        }
    }
    let mut visited = BTreeSet::new();
    for start in &nodes {
        if !visited.insert(start.clone()) {
            continue;
        }
        let mut grounded = roots.contains(start.as_str()) || externally_anchored.contains(start);
        let mut queue = VecDeque::from([start.clone()]);
        while let Some(node) = queue.pop_front() {
            grounded |= roots.contains(node.as_str()) || externally_anchored.contains(&node);
            for neighbor in adjacency.get(&node).into_iter().flatten() {
                if visited.insert(neighbor.clone()) {
                    queue.push_back(neighbor.clone());
                }
            }
        }
        if !grounded {
            return Err(error(format!(
                "narrative node component beginning at {start} must reach a declared root or stable anchor"
            )));
        }
    }
    Ok(())
}

fn validate_structural_acyclicity<'a>(
    node_ids: impl Iterator<Item = &'a String>,
    edges: &'a [(String, String, String)],
) -> EngineResult<()> {
    crate::ensure_acyclic(
        node_ids.map(String::as_str),
        edges
            .iter()
            .map(|(source, target, _)| (source.as_str(), target.as_str())),
        "narrative contains/next structure",
    )
}

pub fn node_is_visible(node: &NarrativeNode, access_scopes: &[String]) -> bool {
    visible_to(&node.access_scopes, access_scopes)
}

/// Whether a caller holding `access_scopes` sees an edge: the edge's own scopes allow it, each node it joins is in
/// `visible`, and each process or claim it anchors (and the process a claimed anchor is about) is visible too.
pub(crate) fn narrative_edge_is_visible(
    edge: &NarrativeEdge,
    visible: &BTreeSet<String>,
    access_scopes: &[String],
    model: &CompiledModel,
    snapshot: &NarrativeSourceSnapshot,
) -> bool {
    visible_to(&edge.access_scopes, access_scopes)
        && [&edge.source, &edge.target]
            .into_iter()
            .all(|endpoint| match endpoint {
                NarrativeEndpoint::Node { node_id } => visible.contains(node_id),
                NarrativeEndpoint::Anchor {
                    anchor_kind: NarrativeAnchorKind::Process,
                    anchor_id,
                    ..
                } => model
                    .processes
                    .get(anchor_id)
                    .is_none_or(|process| visible_to(&process.access_scopes, access_scopes)),
                NarrativeEndpoint::Anchor {
                    anchor_kind: NarrativeAnchorKind::Claim,
                    anchor_id,
                    ..
                } => snapshot.claims.get(anchor_id).is_none_or(|claim| {
                    visible_to(&claim.access_scopes, access_scopes)
                        && model
                            .processes
                            .get(&claim.subject)
                            .is_none_or(|process| visible_to(&process.access_scopes, access_scopes))
                }),
                NarrativeEndpoint::Anchor {
                    anchor_kind: NarrativeAnchorKind::ValueSeries,
                    anchor_id,
                    ..
                } => model
                    .definition
                    .value_series
                    .iter()
                    .find(|series| series.id == *anchor_id)
                    .is_none_or(|series| {
                        model
                            .processes
                            .get(&series.process_id)
                            .is_none_or(|process| visible_to(&process.access_scopes, access_scopes))
                    }),
                NarrativeEndpoint::Anchor { .. } => true,
            })
}

/// Checks every anchor a narrative graph names against the model and the frozen source snapshot it was written
/// against: each must resolve to an existing record, and to an existing value at its subpath, and an edge to a scoped
/// process or claim (or a claim about a scoped process) must carry one of that record's scopes. A candidate anchor
/// resolves only when it is one of `bound_candidate_ids`, the candidates of the graph's source lineage. A graph stored
/// in the session and one imported in a project checkpoint are checked by this same function.
pub(crate) fn validate_narrative_anchor_references(
    model: &CompiledModel,
    graph: &CompiledNarrativeGraph,
    snapshot: &NarrativeSourceSnapshot,
    bound_candidate_ids: &BTreeSet<String>,
) -> EngineResult<()> {
    let meaning = model.definition.meaning_model.as_ref();
    let anchor_value = |kind: NarrativeAnchorKind, id: &str| -> Option<serde_json::Value> {
        match kind {
            NarrativeAnchorKind::Model if id == model.model_hash || id == model.id => {
                serde_json::to_value(&model.definition).ok()
            }
            NarrativeAnchorKind::Process => model
                .processes
                .get(id)
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::Decomposition => model
                .definition
                .decomposition
                .iter()
                .find(|record| record.id == id)
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::Dependency => model
                .definition
                .dependencies
                .iter()
                .find(|record| record.id == id)
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::Law => model
                .laws
                .iter()
                .find(|record| record.id == id)
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::Claim => snapshot
                .claims
                .get(id)
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::ValueSeries => model
                .definition
                .value_series
                .iter()
                .find(|record| record.id == id)
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::Concept => meaning
                .and_then(|layer| layer.concepts.iter().find(|record| record.id == id))
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::AbstractRelation => meaning
                .and_then(|layer| {
                    layer
                        .abstract_relations
                        .iter()
                        .find(|record| record.id == id)
                })
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::AbstractCut => meaning
                .and_then(|layer| layer.abstract_cuts.iter().find(|record| record.id == id))
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::Referent => meaning
                .and_then(|layer| layer.referents.iter().find(|record| record.id == id))
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::EncapsulationCut => meaning
                .and_then(|layer| {
                    layer
                        .encapsulation_cuts
                        .iter()
                        .find(|record| record.id == id)
                })
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::Event => meaning
                .and_then(|layer| layer.events.iter().find(|record| record.id == id))
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::EventRelation => meaning
                .and_then(|layer| layer.event_relations.iter().find(|record| record.id == id))
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::EventReferentBinding => meaning
                .and_then(|layer| {
                    layer
                        .event_referent_bindings
                        .iter()
                        .find(|record| record.id == id)
                })
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::PhysicalCut => meaning
                .and_then(|layer| layer.physical_cuts.iter().find(|record| record.id == id))
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::Realization => meaning
                .and_then(|layer| layer.realizations.iter().find(|record| record.id == id))
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::NormalizedCut => meaning
                .and_then(|layer| layer.normalized_cuts.iter().find(|record| record.id == id))
                .and_then(|record| serde_json::to_value(record).ok()),
            NarrativeAnchorKind::World if snapshot.world_id.as_deref() == Some(id) => {
                serde_json::to_value(snapshot).ok()
            }
            NarrativeAnchorKind::Candidate if bound_candidate_ids.contains(id) => {
                snapshot.candidate_anchors.get(id).cloned()
            }
            NarrativeAnchorKind::Occurrence => snapshot
                .occurrences
                .iter()
                .find(|record| record.id == id)
                .and_then(|record| serde_json::to_value(record).ok()),
            _ => None,
        }
    };
    for edge in &graph.definition.edges {
        for endpoint in [&edge.source, &edge.target] {
            if let NarrativeEndpoint::Anchor {
                anchor_kind,
                anchor_id,
                path,
            } = endpoint
            {
                let Some(value) = anchor_value(*anchor_kind, anchor_id) else {
                    return Err(error(format!(
                        "narrative edge {} names unknown or source-incompatible {:?} anchor {anchor_id}",
                        edge.id, anchor_kind
                    )));
                };
                if path
                    .as_deref()
                    .is_some_and(|pointer| value.pointer(pointer).is_none())
                {
                    return Err(error(format!(
                        "narrative edge {} anchor {:?}:{anchor_id} has an unresolved subpath {}",
                        edge.id,
                        anchor_kind,
                        path.as_deref().unwrap_or_default()
                    )));
                }
                let mut required_scope_groups: Vec<&[String]> = Vec::new();
                match anchor_kind {
                    NarrativeAnchorKind::Process => {
                        if let Some(process) = model.processes.get(anchor_id) {
                            required_scope_groups.push(process.access_scopes.as_slice());
                        }
                    }
                    NarrativeAnchorKind::Claim => {
                        if let Some(claim) = snapshot.claims.get(anchor_id) {
                            required_scope_groups.push(claim.access_scopes.as_slice());
                            if let Some(subject) = model.processes.get(&claim.subject) {
                                required_scope_groups.push(subject.access_scopes.as_slice());
                            }
                        }
                    }
                    NarrativeAnchorKind::ValueSeries => {
                        if let Some(series) = model
                            .definition
                            .value_series
                            .iter()
                            .find(|record| record.id == *anchor_id)
                        {
                            if let Some(subject) = model.processes.get(&series.process_id) {
                                required_scope_groups.push(subject.access_scopes.as_slice());
                            }
                        }
                    }
                    _ => {}
                }
                for required_scopes in required_scope_groups {
                    if !visible_to(required_scopes, &edge.access_scopes) {
                        return Err(error(format!(
                            "narrative edge {} must carry an access scope for private {:?} anchor {anchor_id}",
                            edge.id, anchor_kind
                        )));
                    }
                }
            }
        }
    }
    Ok(())
}

pub fn validate_narrative_access_scopes(scopes: &mut Vec<String>) -> EngineResult<()> {
    validate_scopes(scopes, "narrative query access scope")
}

pub fn validate_expected_graph_hash(expected: &Option<String>, actual: &str) -> EngineResult<()> {
    if expected.as_deref().is_some_and(|value| value != actual) {
        return Err(error(format!(
            "narrative graph changed: expected {}, found {actual}",
            expected.as_deref().unwrap_or_default()
        )));
    }
    Ok(())
}

pub fn narrative_graph_summary(
    graph: &CompiledNarrativeGraph,
    snapshot: &NarrativeSourceSnapshot,
) -> serde_json::Value {
    let roles =
        graph
            .definition
            .nodes
            .iter()
            .fold(BTreeMap::<String, usize>::new(), |mut counts, node| {
                let role = serde_json::to_value(node.role)
                    .ok()
                    .and_then(|value| value.as_str().map(str::to_owned))
                    .unwrap_or_else(|| "unknown".to_owned());
                *counts.entry(role).or_default() += 1;
                counts
            });
    serde_json::json!({
        "schema": NARRATIVE_GRAPH_SCHEMA,
        "graph_hash": graph.graph_hash,
        "id": graph.definition.id,
        "revision": graph.definition.revision,
        "source": graph.definition.source,
        "source_snapshot": {
            "model_hash": snapshot.model_hash,
            "model_revision": snapshot.model_revision,
            "source_kind": snapshot.source_kind,
            "source_hash": snapshot.source_hash,
            "world_id": snapshot.world_id,
            "world_version": snapshot.world_version,
            "time": snapshot.time,
            "candidate_status": snapshot.candidate_status,
        },
        "root_count": graph.definition.roots.len(),
        "node_count": graph.definition.nodes.len(),
        "edge_count": graph.definition.edges.len(),
        "roles": roles,
    })
}

#[cfg(test)]
mod materialization_tests {
    use super::*;
    use serde_json::json;

    /// A small deterministic generator, so the cases are the same on every run.
    struct Cases(u64);
    impl Cases {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }
        fn below(&mut self, bound: u64) -> u64 {
            self.next() % bound
        }
    }

    fn node(id: &str, text: &str) -> NarrativeNode {
        serde_json::from_value(json!({
            "id": id, "node_type": "paragraph", "role": "story_passage", "text": text,
            "epistemic_status": "fictional_canon", "evidence_type": "fictional_canon",
            "authority": {"source": "author", "weight": 1.0}, "provenance": ["materialization test"]
        }))
        .unwrap()
    }

    fn edge(id: &str, target: &str, order: u64) -> NarrativeEdge {
        serde_json::from_value(json!({
            "id": id, "source": {"kind": "node", "node_id": "root"}, "target": {"kind": "node", "node_id": target},
            "family": "structural", "relation": "contains", "order": order, "provenance": ["materialization test"]
        }))
        .unwrap()
    }

    fn definition(
        roots: Vec<String>,
        mut nodes: Vec<NarrativeNode>,
        mut edges: Vec<NarrativeEdge>,
    ) -> NarrativeGraphDefinition {
        nodes.sort_by(|a, b| a.id.cmp(&b.id));
        edges.sort_by(|a, b| a.id.cmp(&b.id));
        serde_json::from_value::<NarrativeGraphDefinition>(json!({
            "schema": NARRATIVE_GRAPH_SCHEMA, "id": "cases",
            "revision": {"number": 0, "reason": "case", "provenance": ["materialization test"]},
            "source": {"kind": "model", "model_hash": "m"}, "roots": roots, "nodes": [], "edges": []
        }))
        .map(|mut base| {
            base.nodes = nodes;
            base.edges = edges;
            base
        })
        .unwrap()
    }

    fn record(revision: u64, payload: NarrativeRevisionPayload) -> StoredNarrativeRevision {
        StoredNarrativeRevision {
            schema: NARRATIVE_REVISION_STORE_SCHEMA.to_owned(),
            operation_sequence: revision,
            record_hash: String::new(),
            graph_hash: String::new(),
            snapshot_hash: String::new(),
            graph_schema: NARRATIVE_GRAPH_SCHEMA.to_owned(),
            graph_id: "cases".to_owned(),
            revision: NarrativeGraphRevision {
                number: revision,
                previous_graph_hash: (revision > 0).then(|| "parent".to_owned()),
                reason: "case".to_owned(),
                provenance: vec!["materialization test".to_owned()],
            },
            source: NarrativeGraphSource::Model {
                model_hash: "m".to_owned(),
            },
            insertion_order: NarrativeInsertionOrder::default(),
            payload,
        }
    }

    fn random_definition(cases: &mut Cases) -> NarrativeGraphDefinition {
        let count = 1 + cases.below(40);
        let (mut nodes, mut edges, mut roots) = (Vec::new(), Vec::new(), Vec::new());
        for index in 0..count {
            if cases.below(4) == 0 {
                continue;
            }
            let id = format!("n{index:03}");
            nodes.push(node(&id, &format!("text {}", cases.below(3))));
            if cases.below(3) != 0 {
                edges.push(edge(&format!("e-{id}"), &id, cases.below(5)));
            }
            if cases.below(6) == 0 {
                roots.push(id);
            }
        }
        // Roots keep an arbitrary order, as real roots do.
        if roots.len() > 1 && cases.below(2) == 0 {
            roots.rotate_left(1);
        }
        definition(roots, nodes, edges)
    }

    #[test]
    fn the_linear_delta_builder_agrees_with_the_general_one_and_both_appliers_agree() {
        let mut cases = Cases(0x9e37_79b9_7f4a_7c15);
        for _ in 0..500 {
            let previous = random_definition(&mut cases);
            let successor = random_definition(&mut cases);
            let delta = build_narrative_graph_delta(&previous, &successor);
            assert_eq!(
                delta,
                build_narrative_graph_delta_general(&previous, &successor)
            );
            let root = MaterializedNarrative::apply(
                None,
                &record(
                    0,
                    NarrativeRevisionPayload::Root {
                        roots: previous.roots.clone(),
                        nodes: previous.nodes.clone(),
                        edges: previous.edges.clone(),
                    },
                ),
            )
            .unwrap();
            assert!(root.matches(&previous));
            let step = record(1, NarrativeRevisionPayload::Delta { delta });
            let positional = apply_narrative_revision_record(Some(&previous), &step).unwrap();
            let materialized = MaterializedNarrative::apply(Some(&root), &step).unwrap();
            assert_eq!(materialized.definition(&step), positional);
            assert!(materialized.matches(&successor));
            assert!(
                root.matches(&previous),
                "applying a revision leaves its parent unchanged"
            );
        }
    }

    #[test]
    fn unsorted_definitions_use_the_general_builder() {
        let mut previous = definition(vec![], vec![node("a", "x"), node("b", "y")], vec![]);
        previous.nodes.reverse();
        let successor = definition(vec![], vec![node("a", "x"), node("c", "z")], vec![]);
        assert_eq!(
            build_narrative_graph_delta(&previous, &successor),
            build_narrative_graph_delta_general(&previous, &successor)
        );
    }

    #[test]
    fn the_persistent_applier_rejects_what_the_positional_one_rejects() {
        let previous = definition(vec![], vec![node("a", "x")], vec![]);
        let root = MaterializedNarrative::apply(
            None,
            &record(
                0,
                NarrativeRevisionPayload::Root {
                    roots: vec![],
                    nodes: previous.nodes.clone(),
                    edges: vec![],
                },
            ),
        )
        .unwrap();
        for (operation, message) in [
            (
                NarrativeNodePatchOperation::Insert {
                    index: 0,
                    node: node("a", "again"),
                },
                "inserts an existing node",
            ),
            (
                NarrativeNodePatchOperation::Insert {
                    index: 5,
                    node: node("b", "far"),
                },
                "insertion index 5 exceeds length 1",
            ),
            (
                NarrativeNodePatchOperation::Replace {
                    node: node("z", "none"),
                },
                "replaces an unknown node",
            ),
            (
                NarrativeNodePatchOperation::Remove {
                    node_id: "z".to_owned(),
                },
                "removes an unknown node",
            ),
            (
                NarrativeNodePatchOperation::Move {
                    node_id: "z".to_owned(),
                    index: 0,
                },
                "moves an unknown node",
            ),
        ] {
            let step = record(
                1,
                NarrativeRevisionPayload::Delta {
                    delta: NarrativeGraphDelta {
                        node_operations: vec![operation],
                        ..Default::default()
                    },
                },
            );
            let positional = apply_narrative_revision_record(Some(&previous), &step)
                .unwrap_err()
                .to_string();
            let persistent = MaterializedNarrative::apply(Some(&root), &step)
                .unwrap_err()
                .to_string();
            assert!(positional.contains(message), "{positional}");
            assert_eq!(positional, persistent);
        }
    }

    #[test]
    fn value_series_anchors_validate_subpaths_and_enforce_process_scopes() {
        use crate::model::{compile_model, ValuePoint, ValueSeries};
        use crate::test_support::{scalar_process, test_model};

        let mut model_def = test_model();
        let mut secret = scalar_process("person.secret_fear", 0.3);
        secret.access_scopes = vec!["private".to_owned()];
        model_def.processes.push(secret);
        model_def.value_series = vec![
            ValueSeries {
                id: "values.person.stress~pub".to_owned(),
                process_id: "person.stress".to_owned(),
                holder: "author".to_owned(),
                reason: None,
                points: vec![
                    ValuePoint {
                        time: 1.0,
                        value: Some(0.2),
                        state: None,
                        lower: None,
                        upper: None,
                        tag: "inferred".to_owned(),
                        note: None,
                    },
                    ValuePoint {
                        time: 2.0,
                        value: Some(0.8),
                        state: None,
                        lower: None,
                        upper: None,
                        tag: "inferred".to_owned(),
                        note: None,
                    },
                ],
                provenance: vec!["unit-test".to_owned()],
            },
            ValueSeries {
                id: "values.person.secret_fear~priv".to_owned(),
                process_id: "person.secret_fear".to_owned(),
                holder: "author".to_owned(),
                reason: None,
                points: vec![ValuePoint {
                    time: 1.0,
                    value: Some(0.6),
                    state: None,
                    lower: None,
                    upper: None,
                    tag: "invented".to_owned(),
                    note: None,
                }],
                provenance: vec!["unit-test".to_owned()],
            },
        ];
        let compiled_model = compile_model(model_def).unwrap();
        let snapshot = NarrativeSourceSnapshot {
            model_hash: compiled_model.model_hash.clone(),
            model_revision: 0,
            source_kind: "model".to_owned(),
            source_hash: compiled_model.model_hash.clone(),
            world_id: None,
            world_version: None,
            time: None,
            candidate_status: None,
            state: BTreeMap::new(),
            claims: BTreeMap::new(),
            occurrences: vec![],
            candidate_anchors: BTreeMap::new(),
        };
        let empty_candidates = BTreeSet::new();

        let make_graph = |series_id: &str, path: Option<&str>, edge_scopes: Vec<&str>| {
            let mut g = definition(
                vec!["root".to_owned()],
                vec![node("root", "thought")],
                vec![],
            );
            g.edges.push(NarrativeEdge {
                id: "edge.vs".to_owned(),
                source: NarrativeEndpoint::Node {
                    node_id: "root".to_owned(),
                },
                target: NarrativeEndpoint::Anchor {
                    anchor_kind: NarrativeAnchorKind::ValueSeries,
                    anchor_id: series_id.to_owned(),
                    path: path.map(str::to_owned),
                },
                family: NarrativeEdgeFamily::Grounding,
                relation: "questions".to_owned(),
                order: None,
                explanation: Some("why did stress jump at t=2".to_owned()),
                access_scopes: edge_scopes.into_iter().map(str::to_owned).collect(),
                provenance: vec!["unit-test".to_owned()],
            });
            compile_narrative_graph(g).unwrap()
        };

        // Valid public value_series point anchor succeeds.
        let valid = make_graph("values.person.stress~pub", Some("/points/1"), vec![]);
        validate_narrative_anchor_references(&compiled_model, &valid, &snapshot, &empty_candidates)
            .unwrap();

        // Out-of-bounds point subpath fails.
        let bad_path = make_graph("values.person.stress~pub", Some("/points/5"), vec![]);
        let err = validate_narrative_anchor_references(
            &compiled_model,
            &bad_path,
            &snapshot,
            &empty_candidates,
        )
        .unwrap_err()
        .to_string();
        assert!(err.contains("unresolved subpath"), "{err}");

        // Private process value_series without required scope fails validation.
        let unscoped = make_graph(
            "values.person.secret_fear~priv",
            Some("/points/0"),
            vec!["public"],
        );
        let err = validate_narrative_anchor_references(
            &compiled_model,
            &unscoped,
            &snapshot,
            &empty_candidates,
        )
        .unwrap_err()
        .to_string();
        assert!(err.contains("private ValueSeries anchor"), "{err}");

        // Private process value_series with required scope succeeds and is hidden from public readers.
        let scoped = make_graph(
            "values.person.secret_fear~priv",
            Some("/points/0"),
            vec!["private"],
        );
        validate_narrative_anchor_references(
            &compiled_model,
            &scoped,
            &snapshot,
            &empty_candidates,
        )
        .unwrap();
        let visible_nodes = BTreeSet::from(["root".to_owned()]);
        assert!(!narrative_edge_is_visible(
            &scoped.definition.edges[0],
            &visible_nodes,
            &["public".to_owned()],
            &compiled_model,
            &snapshot,
        ));
        assert!(narrative_edge_is_visible(
            &scoped.definition.edges[0],
            &visible_nodes,
            &["private".to_owned()],
            &compiled_model,
            &snapshot,
        ));
    }

    #[test]
    fn engine_description_lists_every_narrative_anchor_kind() {
        let all = [
            NarrativeAnchorKind::Model,
            NarrativeAnchorKind::Process,
            NarrativeAnchorKind::Decomposition,
            NarrativeAnchorKind::Dependency,
            NarrativeAnchorKind::Law,
            NarrativeAnchorKind::Claim,
            NarrativeAnchorKind::ValueSeries,
            NarrativeAnchorKind::Concept,
            NarrativeAnchorKind::AbstractRelation,
            NarrativeAnchorKind::AbstractCut,
            NarrativeAnchorKind::Referent,
            NarrativeAnchorKind::EncapsulationCut,
            NarrativeAnchorKind::Event,
            NarrativeAnchorKind::EventRelation,
            NarrativeAnchorKind::EventReferentBinding,
            NarrativeAnchorKind::PhysicalCut,
            NarrativeAnchorKind::Realization,
            NarrativeAnchorKind::NormalizedCut,
            NarrativeAnchorKind::World,
            NarrativeAnchorKind::Candidate,
            NarrativeAnchorKind::Occurrence,
        ];
        // Exhaustiveness check so adding a new NarrativeAnchorKind forces updating this test and description.rs.
        for kind in all {
            match kind {
                NarrativeAnchorKind::Model
                | NarrativeAnchorKind::Process
                | NarrativeAnchorKind::Decomposition
                | NarrativeAnchorKind::Dependency
                | NarrativeAnchorKind::Law
                | NarrativeAnchorKind::Claim
                | NarrativeAnchorKind::ValueSeries
                | NarrativeAnchorKind::Concept
                | NarrativeAnchorKind::AbstractRelation
                | NarrativeAnchorKind::AbstractCut
                | NarrativeAnchorKind::Referent
                | NarrativeAnchorKind::EncapsulationCut
                | NarrativeAnchorKind::Event
                | NarrativeAnchorKind::EventRelation
                | NarrativeAnchorKind::EventReferentBinding
                | NarrativeAnchorKind::PhysicalCut
                | NarrativeAnchorKind::Realization
                | NarrativeAnchorKind::NormalizedCut
                | NarrativeAnchorKind::World
                | NarrativeAnchorKind::Candidate
                | NarrativeAnchorKind::Occurrence => {}
            }
        }
        let expected: BTreeSet<String> = all
            .into_iter()
            .map(|kind| {
                serde_json::to_value(kind)
                    .unwrap()
                    .as_str()
                    .unwrap()
                    .to_owned()
            })
            .collect();
        let described: BTreeSet<String> = crate::machine_description()
            ["narrative_understanding_graph"]["model_anchor_kinds"]
            .as_array()
            .expect("model_anchor_kinds array")
            .iter()
            .map(|value| value.as_str().expect("string anchor kind").to_owned())
            .collect();
        assert_eq!(described, expected);
    }
}
