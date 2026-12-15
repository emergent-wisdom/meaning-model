//! A bounded read of the changes behind one model-bound graph. Each row has
//! already been checked when written or restored. Reading it checks its seal.
//! Return no partial data if the normal, revision-at-a-time path is needed.
use super::{encode, machine_error, MachineError, MachineSession};
use crate::model::access::visible_to;
use crate::model::narrative::{
    NarrativeEdgePatchOperation as Edge, NarrativeGraphSource, NarrativeNodePatchOperation as Node,
    NarrativeRevisionPayload,
};
use serde_json::{json, Value};
use std::collections::BTreeSet;

// Bound the combined response, including the wrapper around each storage row.
const MAX_BYTES: usize = 96 * 1024 * 1024;

// Inspect the whole lineage, including records that were later removed.
// Graph records use the ordinary visibility rule. Every changed node and edge
// must have been visible at insertion and at every subsequent replacement.
fn visible(payload: &NarrativeRevisionPayload, held: &[String]) -> bool {
    match payload {
        NarrativeRevisionPayload::Root { nodes, edges, .. } => {
            nodes.iter().all(|n| visible_to(&n.access_scopes, held))
                && edges.iter().all(|e| visible_to(&e.access_scopes, held))
        }
        NarrativeRevisionPayload::Delta { delta } => {
            delta.node_operations.iter().all(|op| match op {
                Node::Insert { node, .. } | Node::Replace { node } => {
                    visible_to(&node.access_scopes, held)
                }
                Node::Remove { .. } | Node::Move { .. } => true,
            }) && delta.edge_operations.iter().all(|op| match op {
                Edge::Insert { edge, .. } | Edge::Replace { edge } => {
                    visible_to(&edge.access_scopes, held)
                }
                Edge::Remove { .. } | Edge::Move { .. } => true,
            })
        }
    }
}

// Complete model definitions require *all* scopes, even on unanchored
// records. This also covers processes reached via a claim or value series.
// A set directly at an access_scopes path stores its array under "value".
fn complete(value: &Value, held: &[String]) -> bool {
    match value {
        Value::Array(items) => items.iter().all(|item| complete(item, held)),
        Value::Object(fields) => {
            let sets_scopes = value["op"] == "set"
                && value["path"]
                    .as_array()
                    .and_then(|path| path.last())
                    .is_some_and(|k| k == "access_scopes");
            fields.iter().all(|(key, item)| {
                if key == "access_scopes" || (sets_scopes && key == "value") {
                    item.as_array().is_some_and(|items| {
                        items.iter().all(|s| held.iter().any(|scope| s == scope))
                    })
                } else {
                    complete(item, held)
                }
            })
        }
        _ => true,
    }
}

impl MachineSession {
    pub(super) fn viewer_history(
        &self,
        graph_hash: &str,
        held: &[String],
    ) -> Result<Value, MachineError> {
        let mut bytes = 0usize;
        let mut graphs = Vec::new();
        let mut models = Vec::new();
        let mut checked = BTreeSet::new();
        let mut next = Some(graph_hash);
        while let Some(hash) = next {
            let header = self.narrative_revisions.get(hash).ok_or_else(|| {
                machine_error("not_found", format!("unknown narrative graph {hash}"))
            })?;
            let NarrativeGraphSource::Model { model_hash } = &header.source else {
                return Ok(Value::Null);
            };
            bytes = bytes.saturating_add(header.row_bytes + 512);
            if bytes > MAX_BYTES {
                return Ok(Value::Null);
            }
            let row = self.narrative_record(hash)?;
            let snapshot = self.narrative_snapshot(&header.snapshot_hash)?;
            if !visible(&row.payload, held)
                || snapshot.model_hash != *model_hash
                || !snapshot
                    .claims
                    .values()
                    .all(|c| visible_to(&c.access_scopes, held))
            {
                return Ok(Value::Null);
            }
            graphs.push(json!({"graph_hash": hash, "source": row.source,
                "revision": row.revision, "payload": row.payload}));
            next = header.revision.previous_graph_hash.as_deref();

            // Validate every bound model's predecessors once, including steps
            // between graph writes. A delta must be based on its own parent.
            let mut cursor = Some(model_hash.as_str());
            while let Some(id) = cursor {
                if !checked.insert(id) {
                    break;
                }
                let Some(entry) = self.models.entry(id) else {
                    return Ok(Value::Null);
                };
                bytes = bytes.saturating_add(entry.row_bytes + 512);
                cursor = entry.header.previous_model_hash.as_deref();
                if bytes > MAX_BYTES
                    || (entry.base_model_hash.is_some()
                        && entry.base_model_hash.as_deref() != cursor)
                {
                    return Ok(Value::Null);
                }
                let model = encode(self.models.row(id)?.as_ref())?;
                if !complete(&model, held) {
                    return Ok(Value::Null);
                }
                models.push(model);
            }
        }
        graphs.reverse();
        let mut result = json!({});
        result["graphs"] = Value::Array(graphs);
        result["models"] = Value::Array(models);
        Ok(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_model_scopes_cover_replaced_records_and_direct_array_changes() {
        let both = ["author".to_owned(), "reader".to_owned()];
        let ids = json!(["author", "reader"]);
        for item in [
            json!({"definition": {"processes": [{"access_scopes": ids}]}}),
            json!({"op": "records", "upsert": [{"claim": {"access_scopes": ids}}]}),
            json!({"op": "set", "path": ["x", "access_scopes"], "value": ids}),
            json!({"op": "set", "path": [], "value": {"access_scopes": ids}}),
        ] {
            assert!(!complete(&item, &[]));
            assert!(!complete(&item, &both[..1]));
            assert!(complete(&item, &both));
        }
        assert!(complete(&json!({"access_scopes": []}), &[]));
    }
}
