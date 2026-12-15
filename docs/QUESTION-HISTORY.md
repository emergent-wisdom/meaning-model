# Replaying questions on saved histories

Use `scripts/question-history.mjs` to test how a change affects the questions shown at the same points in a construction. It reads local construction histories without opening a store, calling a model or writing to the inputs. Keep private histories and the resulting reports outside version control.

Make a suite file such as `.local-work/suite.json`. File names are relative to the suite. Use an unmodified export for each reference.

```json
[
  {
    "name": "story",
    "file": "story.meaning-model.json",
    "scopes": ["author", "reader"],
    "addons": ["storytelling", "author", "revision"],
    "limit": 24
  },
  {
    "name": "reading",
    "file": "reading.meaning-model.json",
    "scopes": ["reader"],
    "revisions": [1, 4, 9]
  }
]
```

The script starts with the model bound to the exported graph head and traces its history back to the first revision. A graph edit can inherit that binding from an earlier revision. Set `head` to a model hash to choose a different branch or stop before a retrospective pass. Omit `revisions` to include the whole chain. The default limit is 24 questions per checkpoint. For comparisons between readings, choose each reading's own revisions at matching passage boundaries.

Capture the baseline before editing the implementation. Keep it separate from later output.

```sh
node scripts/question-history.mjs .local-work/suite.json > .local-work/before.json
node scripts/question-history.mjs .local-work/suite.json .local-work/before.json > .local-work/after.json
```

A missing checkpoint, changed input hash or changed question report fails comparison. The report includes the ordered visible question objects, counts, evidence hashes and inventory. The output stores digests and summary counts. When testing person discovery alone, set `"allowDiscovery": true` only for affected cases. This allows appending people to the inventory while requiring each earlier entry and all other report fields to match. Return to strict comparison after accepting a new baseline.

Replay exercises `modelQuestions` on saved model definitions. It excludes graph reviews, live tool selection, the prose a writer might produce and any effect of a longer prompt. Check the actual import, passage editing, evidence handling and revision tests separately. Evaluate new writing or interpretation blind before claiming an improvement in quality.
