# Requirement Engineering V1.1 acceptance plan

Status: **P0 IN PROGRESS / NOT ACCEPTED**. The source ZIP describes a reference implementation and T01–T27, not evidence that DSH integration or domain acceptance has passed.

## Gate definitions

| Gate | Requirement | Evidence |
| --- | --- | --- |
| G0 source | Fixed DSH commit, documented native extension seam, no extra Agent Runtime | P0 source alignment report |
| G1 test-first | Negative tests authored first; red failure captured; green change isolated | Commit history, failing/green records |
| G2 local logic | Node tests, malformed/duplicate references, coverage of four V1.1 paths | Focused GitHub Actions job |
| G3 native integration | Real Cordis system prompt + tool registry dispatch, failure handling, plugin disposal | Vitest native-tool job |
| G4 shipped profile | Start actual shipped DSH profile using overlay, call plugin with deterministic model/tool input, inspect durable output | Profile-level e2e logs with exact source commit |
| G5 domain safety | Authenticated commands: tenant isolation, idempotency, optimistic revisions, audit, immutable baseline, outbox, human confirmation | PostgreSQL-backed integration with negative cases |
| G6 full business scenario | Business request => investigation => BP decision => versioned Agreement => component packages => verification => consumer outcome => counterexample feedback | Independently checked T01–T27, including API/BI/export and restart |
| G7 acceptance | All required gates pass, known defects assessed, no critical security bypass | Signed readiness report and PR decision |

G4–G7 have not run, so neither the P0 pilot nor V1.1 system is considered fully accepted. CI green at G2/G3 is not an authorization or delivery outcome.

## Red/green evidence from 2026-12-09

- Test-first commit 7ee89302445fb161eee07be80441d0be31f26cf4 added regressions for empty plan and duplicate consumption/gap/obligation IDs.
- Before the fix, four direct probes reproduced incorrect acceptance or missing errors.
- Fix commit 475af870817b2457f2f9bef17a70c2069302dd0a added fail-closed checks.
- The committed Node test suite contained 13 tests; the source code was evaluated with an isolated test harness and all 13 passed. GitHub Actions run 48271596277 was successful for the focused Node unit job.
- Adapter register/invoke source smoke succeeded using stubs; **this is not DSH integration**.
- Native Cordis dispatch/disposal Vitest test and a dedicated CI job were added afterward. Their result must be verified from GitHub Actions; do not assume they passed.

## Independent end-to-end cases

T01–T15 cover demand input, source traceability, wrong-source rejection, historical versions, master data, legitimate negative values, semantic/grain errors, minimal business clarification, service agreement, missing authorization, concurrency/tenant safety, counterexamples, reuse, owner changes and restart/budget. T16–T27 add BI-only, application-only, combined delivery, API, push, one-off export, direct reuse, shared metric, cross-component failure, impact propagation, indirect usage and requester departure.

Each case requires (a) original input / seeded dataset, (b) independent oracle prepared without the agent answer, (c) observed artifacts and authoritative versions, (d) assertion evidence, (e) costs and human touch points, (f) defect/retest notes. Mock or reference-only passes do not qualify as E2E.

## Immediate next checks

1. Confirm the dedicated native-tool GitHub Actions job result and repair any actual DSH compiler/registry failures.
2. Add a DSH shipped profile Loader test, not just context-plugin mounting.
3. Implement the authoritative domain service (13 objects with selective persistence), transaction and security tests before exposing mutable model-facing tools.
4. Implement one complete vertical slice of a business request through consumer acceptance and feedback; automate it, then widen the scenario matrix.
