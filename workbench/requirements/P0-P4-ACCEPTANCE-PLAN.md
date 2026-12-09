# P0–P4 acceptance-first development plan

Baseline: requirement-spec-v11.zip implementation.md, domain.schema.json, transitions.json, fixtures.json; DESIGN-TO-CODE-MATRIX.md. This plan is an acceptance specification, not executed tests. Preserve existing tests and public contracts.

## Acceptance cases
| ID | Given | Then | Stage |
|---|---|---|---|
| T01 | Natural language only | Submit without technical fields; persist full original source | P1 |
| T02 | Chat and screenshot | Extracted facts reference original location; no fabricated OCR | P2/P3 |
| T03 | High-ranked unsuitable table | Reject with evidence | P2 |
| T04 | Duplicate and cancelled contract revisions | Select valid versions | P2 |
| T05 | CRM and finance customer identities | Distinguish operational and settlement subjects | P2 |
| T06 | Valid negative reversal | Preserve it | P2 |
| T07 | Correct arithmetic, incorrect grain | Independent business sample fails | P2 |
| T08 | Technical issue and partial renewal ambiguity | Ask business only irreplaceable business questions | P3 |
| T09 | Freshness and failure tolerance | Measurable service agreement | P3/P4 |
| T10 | Missing evidence or authorization | Handoff denied | P4 |
| T11 | Stale confirmation, duplicate command, cross-tenant reference | Reject or idempotently return; no duplicate writes | P1 |
| T12 | Cross-month counterexample | Invalidate only affected dependencies; preserve baseline | P4 |
| T13 | Existing capability satisfies requirement | Direct delivery without development task | P4 |
| T14 | Requester leaves | Preserve product; organizational owner reviews | P4 |
| T15 | Human wait, restart, exhausted budget | Recover safely, no infinite loop | P3 |
| T16 | BI only | BI work package only | P4 |
| T17 | Application only | Application work package only | P4 |
| T18 | Data plus BI | Correct dependency and two work packages | P4 |
| T19 | API | Protocol and independent verification | P4 |
| T20 | Push | Deduplication, retry, compensation | P4 |
| T21 | Temporary extract | One-off delivery, no long-term review | P4 |
| T22 | Direct reuse | No development package | P4 |
| T23 | Shared metric | Semantic consistency across components | P4 |
| T24 | Incorrect dashboard filter | Overall consumption fails despite component pass | P4 |
| T25 | Upstream version changes | Local invalidation only | P4 |
| T26 | Indirect consumption | Not classified as valueless solely for indirect use | P4 |
| T27 | Requester leaves | Responsibility review | P4 |

## Database acceptance
Default file SQLite; retain PostgreSQL. Inspect pinned DSH storage API before selecting implementation; do not use KV for authoritative state if atomic transactions are unavailable. Do not build speculative generic ORM. DB01 zero external DB startup; DB02 initialization and migrations both drivers; DB03 full original input and attachments; DB04 injected failure rolls back domain state and outbox; DB05 duplicate command no duplicate event; DB06 stale revision rejected; DB07 cross-tenant DB and service enforcement; DB08 immutable baseline; DB09 restart recovery; DB10 same contract suite on both databases; DB11 migration preserves history; DB12 DSH session correlation and recovery; DB13 storage failure never reported as success; DB14 duplicate event consumption idempotent.

## Execution and stop rules
1. Re-read HEAD and existing matrix, inspect pinned DSH packages and actual tests. Preserve user changes; no force push or main merge.
2. Write executable tests before implementation for the next uncovered behavior. Assert independently derived expected outputs, not implementation-generated answers. Verify expected red failure; implement minimal fix; run targeted and full regression; inspect CI. Never weaken assertions to turn CI green.
3. P1: close source persistence, transactional SQLite/PostgreSQL parity and trusted identity boundaries. P2: real adapter interfaces and read-only verification with budgets; fixtures explicitly marked synthetic. P3: integrate durable collaboration and native DSH stop/resume; ordinary replies never sign. P4: signed immutable agreement, component-specific readiness and derived work packages, typed verification, whole consumption acceptance and counterexample invalidation.
4. Update DESIGN-TO-CODE-MATRIX.md with actual test paths, exact commit, CI evidence and remaining gaps. Do not claim production integration without real endpoints, credentials and independent data. Missing enterprise systems may block production acceptance but not fixture-based engineering work; mark blocked cases separately.
5. Continue to next phase only when its prerequisites pass; stop at P4 engineering acceptance or genuine unresolved blocker. P5 independent real-world evaluation remains out of scope. No product policy change without user approval.

## Mandatory architecture and closure gates (applies to every development unit)

- G-A Architecture: derive the unit from the end-state business outcome; inspect pinned DSH source, contracts and shipped composition before choosing reuse, adapter, generic extension, or domain implementation. Record ownership and rejected alternatives. Do not duplicate runtime, lifecycle, scheduling, permissions or session facilities.
- G-F Function: trace each behavior to specification and executable acceptance. No next feature while a necessary current defect remains open.
- G-Q Quality: independently derived tests, observed behavioral RED for missing behavior, minimal implementation, observed GREEN, relevant full regression. For characterization or documentation-only changes, record why RED is not applicable. Never claim cancelled CI as evidence.
- G-R Reliability: explicit failure ownership, cancellation and cleanup, authorization, state invariants, transaction and recovery where relevant. Distinguish tool execution, agent lifecycle and durable business state.
- G-V Value: demonstrate the scoped business outcome; fixture engineering acceptance does not equal production integration or milestone acceptance.
- G-E Evidence: record exact tested SHA, CI run, test path, review findings, known gaps and recovery checkpoint. Review against original specification and actual DSH interfaces; do not claim independent reviewer execution when only self-review occurred.

Allowed unit statuses: TODO, IN_PROGRESS, VERIFYING, REWORK, BLOCKED, ACCEPTED. Only ACCEPTED releases the next dependent unit. Track missing production systems separately from fixture engineering acceptance. Do not silently defer a prerequisite. No force push or main merge. Resume by checking HEAD and latest CI.

### Runtime ownership decisions

DSH Cordis effects own plugin resources; use shipped profile/bundle/patch composition. DSH tools own invocation, guard, cancellation and deadline policy; DSH Session/Inbox own execution history and pending input; DSH Jobs own live work, not durable business waiting. Business command store owns transactional domain state, immutable evidence and outbox; correlate with native session identity without duplicating the session log. Current DSH storage KV does not expose multi-table relational transactions, so retain the scoped relational adapter, mounted and disposed with the plugin. Use cooperative cancellation and native timeout policy; no Promise.race abandonment or duplicate scheduler. Each real connector and host dependency must demonstrate bounded cancellation, authorization and cleanup before production admission.
