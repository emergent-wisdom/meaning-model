# Release contents and packaging

This is an accepted-artifact release of the Meaning Model paper, grammar
appendix, engine, and Book example. It is not a release of the entire local
research history and is not a claim of completed empirical evaluation.

## Keeping the Books reproducible

The third *Book of Conditions* was written on 0.20.0 at commit `3bf5095`.
Keep its original history, manuscript and publication manifest together.
Run the import test on a fresh store with the release candidate. It checks
the stored revisions and the exact rendering. It does not repeat the writing
or test the effect of later features on literary quality.

Astra 6.3 at Persistent effort wrote the fourth Book in one session using
0.23.0-dev.0 at commit `4a25959`. Use `the-book-of-conditions-fourth.pdf`
as the standalone novel in the paper archive. The second and third Books
keep their existing filenames in the source distribution.

Keep `the-book-of-conditions-fourth.zip` alongside the novel. It contains
the same PDF, the manuscript, the selected construction history and its
manifest. One model revision and one graph revision separate three pairs
of events that shared identifiers. To verify both the original and the
corrected graph against the same manuscript, follow the archive's README
and run `node restore.mjs NEW_DIRECTORY` with the matching engine. This
full restoration can take tens of minutes.

The December Market Mind reviews used `3bf5095` and the 0.21 development
build `a1cded5`. The separate `market-mind-2026-12-12.zip` contains
the selected records and a verifier. Run `node verify.mjs` inside the
extracted directory. Keep its counts distinct from the totals for the
full research model.

## Included in the source export

- The paper and compact grammar appendix, both as PDF and buildable LaTeX.
- The shared Rust engine, MCP interface, reusable profiles, tests, and small
  examples. Existing wire, schema, and engine binary names are preserved;
  the public MCP package belongs to Meaning Model.
- The accepted *Book of Conditions*, as PDF, Markdown, model sources, authored
  Understanding nodes, and reproducible Rust import/render scripts.
- A third *Book of Conditions*, made on version 0.20.0 with two revision passes the writer began by itself: PDF, Markdown,
  the complete native construction history, the task, and a reproducible import check.
- A digest-bound Life Simulation source snapshot for the MCP reading workflow.
  Life Simulation remains a separate paper and research program.
- Citation metadata and explicit implementation limitations.

## Outside the source export

The fourth Book and Market Mind are separate downloads. The source
exporter and the npm package builder do not collect either archive.

The export does not contain Git history, private planning, research scratchpads,
unrelated model conversations, standalone superseded manuscripts, candidate
databases, build caches, or installed dependencies.

The Book export retains its selected public construction history: prior native
model and graph revisions, attributed reviews, construction rationales, and
prose revisions. Earlier private predecessors omitted from the initial public
revision remain excluded. The publication manifest and its accompanying mapping
record identify the retained lineage and publication redactions. Private
coordination is omitted from the publication copy; the native models, substantive
construction findings and rendered manuscript are preserved.

A fresh release import verifies that retained history and the exact current
rendering. It has its own source digests and is not the original authoring
transaction. Historical reviews remain evidence about the versions they read.

## Produce the clean tree

```sh
make install
make release
```

`release-files.json` explicitly selects the public files. The exporter writes
to a new directory under `build/` and emits `RELEASE-MANIFEST.json` containing
file sizes and SHA-256 digests. It never copies `.git`, rewrites local history,
commits, configures a remote, or pushes. It does not overwrite an existing
export. `make release-export` repeats only the packaging step after checks
have already run.

The exported tree is a distributable source snapshot. Changes made after an
export require a new export.

`make npm-package` creates the separately installable MCP tarball, including
the Rust sources and the resources it reads. It does not publish to npm. See
`mcp-server/NPM-README.md` for installation and the explicit engine-build or
prebuilt-install step. Prebuilt installation requires the matching GitHub
binaries to be published first.

`.github/workflows/engine-release.yml` builds version-matched native engines for
Apple Silicon and Intel macOS, Linux x64 and Windows x64. It runs installation
and Rust/MCP smoke checks on each host and can prepare a **draft** GitHub release
only after all four jobs pass. Review those results before publishing the binary
release, then publish the matching npm package and Registry metadata. Local
packaging never publishes any of these channels.

Companion snapshots are bound to exact file digests. The recorded source
identity describes the bundled bytes, independently of later changes in the
companion repository.

## Licensing

The release owner selected MIT for original software and CC BY 4.0 for original
papers, documentation, authored model data, and the Book. See `LICENSE`,
`LICENSE-CONTENT`, and `NOTICE`; third-party material retains its own terms.

## Publication channels

Keep user-visible changes in `CHANGELOG.md` under Unreleased while preparing
them. At publication, give that entry the package version and actual UTC
publication date. Record upgrade requirements and remaining limitations; do
not infer a publication date from a Git commit or include private discussions.

The source repository is https://github.com/emergent-wisdom/meaning-model.
GitHub source snapshots, archival uploads, npm packages, and MCP Registry
listings are separate publications. The npm package guide describes the
package and Registry steps; neither is performed by the exporter.

Packaging does not establish a training result, comparative writing result,
or complete grammar-conformance claim.
