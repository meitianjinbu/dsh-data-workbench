# P1 / P3 business–AI–BP collaboration durability acceptance

**Result: technical transaction / restart acceptance PASS, full V1.1 business flow OPEN.**
Repository: `meitianjinbu/dsh-data-workbench`, branch `feat/requirement-spec-v11-p0`.

## Spec grounding

The Space-provided `requirement-spec-v11.zip` was reopened directly. `implementation.md` requires PostgreSQL D07 Issue + D11 CollaborationRequest with revision, domain events `collaboration.requested` / `collaboration.responded`, trusted-identity and version/hash-bound confirmation. It explicitly prohibits silently treating an ordinary chat reply as formal authorization, and mandates durable human wait/restart (T15). `domain.schema.json` declares CollaborationRequest id/tenantId/revision/demandId/issueIds/targetRole/question/subjectRefs/status. V1.1 does not authorize a BP response to baseline an Agreement.

## Test-first history

- `3d657d3`: created PostgreSQL `tests/collaboration_api.sql` **before** implementation, exercising analysis snapshots, two role-routed requests, version/hash checks, restart/reconnect, replay, BP/business separation, tenant boundary, events and no automatic baseline.
- `7a38255`: registered this SQL suite in focused CI (RED).
- `cffb5d7`: strengthened the fixtures with two real tenant-scoped Issue rows so that the review function cannot accept fictional issue references.
- `4b5cc82`: implemented `db/003_collaboration_api.sql` with immutable analysis snapshot, subject hashes, actor-bound requests and database transactions. The first completed PostgreSQL run failed with `column reference "issue_id" is ambiguous` at `tests/collaboration_api.sql:24` (run `48284209135`).
- `d99f51e`: changed the function's PL/pgSQL loop variable to `v_issue_id` and qualified the database column. No security check was removed.

## Executed evidence

- **Exact verified code commit:** `d99f51eb8b8cb0b8ed7a6ac5b0ad14cd4f48aac6`.
- **GitHub Actions:** https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48284388049.
- `domain-unit`: SUCCESS — the existing rich intake/professional context and domain suites.
- `native-tool`: SUCCESS — real DSH Cordis tool registration and model-facing context investigation.
- `shipped-profile`: SUCCESS — existing headless diagnostic Loader smoke.
- `postgres-contract`: SUCCESS — PostgreSQL 16 output includes `P1_POSTGRES_CONSTRAINTS_PASS`, `P1_TRANSACTION_COMMAND_API_PASS`, `P1_COLLABORATION_RESTART_PASS`, and `P1_CONCURRENT_TRANSACTIONS_PASS`. The intentional `REVISION_CONFLICT` in concurrent race logs is part of a passing negative test.

Verified database behavior: a BP-bound demand can record an immutable provisional analysis snapshot and open role-specific Issue-linked collaboration requests atomically. A new database connection reloads business requests. Replies are bound to (tenant, target actor/role, subject revision, subject content hash), persist exact reply text, produce an Outbox event, and replay idempotently. Unauthorized BP answering the business's question, stale subject revision and cross-tenant requests are rejected. Responses do **not** automatically set `demand.status=BASELINED`.

## Unfinished integration and explicit security risks

- **Critical:** SQL functions currently obtain actor/role/tenant from freely settable PostgreSQL session configuration variables (`workbench.actor_id`, `workbench.actor_role`, `workbench.tenant_id`). This is a **test-only trust assumption**, not production authentication. Arbitrary SQL access must not reach these functions. Real deployment needs restricted database role, verified server-side gateway and transaction-scoped identity binding. Until then this is a *prototype*.
- **Not yet wired to DSH live agent:** `analysis.mjs` collaboration still uses an in-process map. `003_collaboration_api.sql` has durable business commands, but no secure Workbench application adapter calls them from actual DSH resumed runs.
- **Not a complete T15 test:** a fresh PostgreSQL client proves persistence across connections; it does not simulate process crash/DSH Goal/Jobs checkpoint restart and timeout reconciliation.
- **Review assignment:** the database binds the BP that first advanced the Demand. In production, organizational BP selection/reassignment requires explicit trusted assignment policy, escalation and audit.
- **Source/professional evidence:** the saved analysis JSON remains a provisional candidate snapshot; live history, catalog, Semantic Layer, lineage, experience repository and evidence verifiers are not connected.
- **Business contract and delivery:** still no authorized D08 Decision / D12 Agreement baseline, multi-form work package generation, independent consumer acceptance or T01–T27 complete E2E.

**Gate decision:** Keep PR #1 Draft and phase status OPEN. Next stage must connect DSH analysis/collaboration to this transaction layer using a trusted gateway, then prove an uninterrupted business→AI→BP→review→Agreement→component/consumption acceptance flow with independently verified examples.
