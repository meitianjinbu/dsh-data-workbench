# Native ODCS / ODPS integration — test design draft
Owner direction 2026-12-14: SQLite-first qualification, PostgreSQL implementation with deferred runtime qualification, Mock LLM over real DSH. Preserve V1.1, all 53 obligations and owners. This draft is not a frozen specification or acceptance.
## Architecture
Prefer native standard documents, versioned references and existing immutable document persistence. ODPS product/ports reference ODCS contracts; Workbench owns intent, investigation, evidence, decisions, authorization, delivery scope and acceptance. No duplicate authoritative semantic fields. Standard validation is not business validation or permission enforcement. Proposed standard versions remain subject to verification of official released schemas and digests.
## Actual implementation anchor
src/sqlite-commands.mjs blob 23f18bb0d0f1958d4d19eb9d2f741ebc23144d4b: L147–155 immutable drafts; L159–167 immutable baseline and no replacement per tenant/demand; L175–187 dependent foreign keys; L395,509,582–676,691–702 read/write paths. Multiple formal baselines are a design question: preserve old baselines and dependent references; do not remove immutable triggers or assume existing lifecycle permits re-confirmation. Audit original schema and PostgreSQL before migration.
## Cases
| ID | Primary trace | Input / action | Expected and negative control |
|---|---|---|---|
| CT01 | G04 | ODCS valid fixture; remove required field | Valid passes official pinned schema; invalid rejected |
| CT02 | G04 | ODPS valid fixture; invalid type | Valid passes; invalid rejected |
| CT03 | G09 | Port references contract version | Exact reference resolves; missing or mismatched version rejected |
| CT04 | T18 G09 | Multiple ports and contracts | Distinct references retained; ambiguous reference rejected |
| CT05 | G04 | Native document round trip | All supported fields preserved; unknown fields handled explicitly |
| CT06 | DB08 T10 | Confirm draft then change content | Old confirmation cannot authorize changed content |
| CT07 | G07 T10 | Unverified candidate in context | Cannot be promoted to verified evidence |
| CT08 | T09 T10 | Schema-valid incorrect business grain | Business gate fails despite schema pass |
| CT09 | DB07 G05 | Foreign tenant document reference | Denied without mutation |
| CT10 | DB11 DB08 | Historical legacy contract migration | Original bytes and facts retained; unknown facts not fabricated |
| CT11 | T13 T16 T17 T18 T22 G09 | Reuse, BI-only, app-only, data+BI | Derive only required work packages; no dev package for direct reuse |
| CT12 | T12 T25 G10 | Change one upstream dependency | Only affected components invalidated |
| CT13 | G04 | Unsupported standard version | Explicit rejection or approved migration, no silent coercion |
| CT14 | DB09 DB08 | Close/reopen SQLite | Document, version, digest and references unchanged |
| CT15 | DB08 | Update/delete confirmed document | Rejected; original unchanged |
| CT16 | DB08 G09 | Proposed successor baseline | Subject to original lifecycle reconciliation; old baseline immutable, successor separately confirmed |
| CT17 | T11 T10 | Replay old confirmation on new content | Reject stale confirmation |
| CT18 | G09 T10 | Dangling ODPS contract reference | Reject formal handoff |
| CT19 | DB08 T10 | Same ID/version with different digest | Reject identity collision |
| CT20 | T23 | Two components share metric | Same verified semantic version; conflicting definition rejected |
| CT21 | DB04 DB13 | Inject write failure between document and baseline/outbox | Atomic rollback; no success receipt |
| CT22 | DB09 DB08 | Restart after confirmed baseline | Historical references remain resolvable |
| CT23 | T25 T13 | Compatible upstream revision | No unrelated work or invalidation |
| CT24 | T24 T07 | Correct schema, wrong dashboard filter or grain | Independent consumption fails |
## Delivery types
DATASET, METRIC, API, PUSH_SERVICE, BI_DASHBOARD, APPLICATION_FEATURE, DATA_EXPORT, AGENT_CAPABILITY all retained. Standard data/port semantics native where applicable; application behavior, retry/compensation, interaction and acceptance controls remain explicit domain specifications. No forced ODCS representation of non-data behavior.
## Open before freeze
Official schema bytes/version/digest, original 13-object field mapping, exact V1.1 clause references, PostgreSQL source audit, executable fixtures and independent oracles, migration and successor-baseline decision. Cases above are draft test designs, not executable tests or proof of passing. No status change.
