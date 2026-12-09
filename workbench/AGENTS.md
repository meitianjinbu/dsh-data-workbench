# Workbench engineering and acceptance rules

These instructions extend the repository-root AGENTS.md for files under workbench/.

## Test-first stage delivery

For every stage P0–P5:
1. Read the V1.1 source specification and existing DSH source, identify a precise behavioral and failure-case acceptance matrix. Do not treat comments, docs, or model-generated assertions as executable evidence.
2. Commit the failing tests before implementation, capture the exact failure and its cause (RED).
3. Implement the smallest DSH-native extension that satisfies the tests. Generic DSH behavior stays upstream-compatible; business rules stay in Workbench-owned packages/plugins.
4. Run relevant tests in the actual repo, fix regressions, and rerun until green. Prefer DSH native service / Loader composition over mock framework behavior. Explicitly test unauthorized commands, wrong tenant, stale versions, repeated commands, timeouts and restart paths wherever relevant.
5. Execute an end-to-end task from business input to authorized decision, capability selection, component work package, acceptance evidence and outcome. A unit-level green state is never a substitute for the end-to-end result.
6. Review end-to-end data and evidence independently. Publish a reproducible acceptance report with source commit, test inputs, environment, commands, outputs, observed failures, repairs, CI URLs, and residual risks. Only then ask for user acceptance.

## Non-negotiable boundaries

- DSH Session and Goal are execution mechanisms, not the authoritative Demand or Agreement state.
- A diagnostic, LLM evaluation or UI preview never grants permission, confirms a business choice, baselines an Agreement, or releases a component. Enforce authorization and version checks in the authoritative command execution path.
- Business participants provide goals and indispensable business clarifications; do not require technical metadata from them.
- A multi-form delivery is accepted only after independent component checks AND consumption-level verification. One-off export must not inherit ongoing service obligations.
- Keep distinct RED / GREEN / NATIVE-INTEGRATION / REAL-E2E / HUMAN-ACCEPTANCE statuses. Record skipped and blocked results; do not claim green for tests that did not execute.
- Do not merge to master while any mandatory phase gate is untested or failed. Do not silently downgrade tests when infrastructure is unavailable.
- Preserve user-controlled security. The project repository is public: never commit credentials, sensitive enterprise examples, raw source documents or real customer data.

## Stage evidence

Each stage has a versioned evidence file in workbench/requirements/acceptance/ with target commit, test names, independent oracles, CI links, tool/model environment and exact unresolved blockers. Label a phase as COMPLETE only when its declared acceptance gate has run and passed. If the tests need external business services not yet connected, keep the stage OPEN and show the specific missing adapter/credential/synthetic fixture, rather than declaring a demo as complete.
