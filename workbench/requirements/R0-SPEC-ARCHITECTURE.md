# R0 specification and architecture implementation contract (draft, not accepted)

Source inspected: original requirement-spec-v11.zip, SHA256 e35b64e033a561529d573e5af5212ed5a2af3e06aab29b6a0cf85a6dda6aa24b, implementation.md. Archive not yet in repository. This mapping is a review aid, not a replacement for original schema or full clause inventory.

## Source clause trace
| Clause in implementation.md | Implementation owner | Required independent acceptance |
|---|---|---|
| Persistence and transactions: tenant keys/FKs, immutable artifact revisions, append-only evidence, dependency edges, receipts/outbox | R1 shared domain persistence; R3/R4/R5 artifact extensions | Cross-tenant FK denial, rollback, CAS, immutable history, duplicate consumer; DB01–14 |
| Command envelope and trusted identity; external evidence validity and recheck; no external calls in transaction | R1 domain commands; R2/R4 evidence and readiness | Concurrent stale revision, spoofed actor, expired evidence, transaction boundary instrumentation |
| Business submit/get/respond/confirm; no technical mandatory fields; version/hash/identity binding | R1 intake, R3 collaboration | T01,T08,T10,T11,T15; ordinary chat cannot sign |
| Professional tools demand.load_state, context.resolve, catalog.search, semantic.resolve, data.profile, data.verify_relationship, data.trial, domain.propose_change, issue.report, collaboration.request, verification.execute, delivery.assess_readiness | R2 investigation, R3 collaboration, R4 readiness | Tool inventory and typed contracts, read-only scoped SQL with timeout/scan budget, T02–T09; AI cannot sign |
| DSH native agents/tools/inject/goals/jobs/guard/result/session/followup/steer; no custom loop; durable human wait | R0 qualification, R3 business recovery | Native lifecycle and resume, no session as business authority, T15 |
| Domain event envelope and named events; local invalidation, idempotent consumer and budget | R1 envelope, R3–R5 event extensions | DB14,T12,T25; separate runtime events |
| P0–P4 scope, no reference boolean gate exposed to model | all packages | Independent evidence-derived deterministic gates; P5 excluded |
| V1.1 13 objects, consumptionRequirements, capabilityGaps, versioned components, D13 derived per component | R1 schema, R2 assessment, R4 agreement | Original schema and transitions checked, T16–T23 |
| Component action/workScope independent, readiness by actual relevant dependencies, reuse no dev package | R4 | T13,T16–T23; interface-ready dependency does not require all upstream complete |
| Eight component types and professional structured specs, no nonempty-string sufficiency | R4 | Independent type-specific validators; missing spec blocks delivery |
| V1.0 migration preserves baseline and missing facts | R4 | Migration fixture with missing facts and review required |
| Component vs consumption acceptance; organizational ownership | R5 | T14,T24–T27; independent counterexample |
| Real AI evaluation fixed config/data/permissions and independent expected answers | P5 excluded; R2–R5 synthetic qualification only | No claim of measured production savings |

## Migration decisions (proposed)
1. Preserve DSH core, Cordis lifecycle, native tools/timeout and session ownership. No parallel agent runtime.
2. One domain command contract and authority per deployment. SQLite and PG adapters must pass shared behavior suite. Existing process-local analysis is candidate computation only; remove its authority over collaboration before R3. Do not dual-write authoritative state.
3. R1 first vertical slice: authenticated project-scoped intake -> immutable source/intent -> transactional outbox -> reopen and read. Existing SQLite data migrated with explicit version, preserve original intake and receipt. No fabricated missing facts. Verify rollback and replay before cutover.
4. R2 replace mandatory fixed retrieval with model-selected typed tools, deterministic permissions and verification; existing keyword rules only auxiliary signals. Persist candidate/evidence distinction. No AI-supplied boolean authorization.
5. R3 durable request/decision with exact subject version/hash, stop turn and resume from domain request; R4 immutable agreement and derived packages; R5 independent consumption verification and local invalidation. Each package must pass Test, Acceptance, Conformance against same revision.
6. No production cutover until parity and migration verified; backup and rollback to prior read-only baseline, never discard committed decisions. Schema changes additive or explicit migration with audit.

## Evidence and limits
CI 48330052128 at b93c742d16383144c33576d63584f0e6049d8016: all five jobs success. Scoped controlled-model transport only, not real AI quality or stop/resume proof. R0 remains FROZEN. Full schema/transition clause mapping, exact archive import, independent review, authenticated evidence and branch enforcement remain blockers. This draft does not mark any requirement ACCEPTED.
