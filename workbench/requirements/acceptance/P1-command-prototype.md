# P1 · Demand command prototype: acceptance evidence

## Status

**TECHNICAL PROTOTYPE PASS; P1 STAGE NOT ACCEPTED.** This is an in-memory, synchronous reference implementation of the pre-Agreement command slice. It must not be used as a production source of truth, authorization service, or release gate.

Baseline: DSH master `da0d9842537f4ce472691d53ad9467eaa5a0b0a8`. Latest tested implementation commit `0e2a4d606ca7e3ba9a2aa13af1a25eed2f2317d5`.

## Exact specification source

ChatGPT Space attachment `requirement-spec-v11.zip` (2026-12-09), files `implementation.md`, `domain.schema.json`, `transitions.json`. This source file is not committed to GitHub. The implementation follows its D01 Demand fields, versioned command envelope, tenant isolation intent, T01 and part of T11. Full 13-object enforcement is not present.

## Test-first implementation trace

- `bf3a288`: wrote ten T01/T11 and negative tests before `commands.mjs` existed.
- `b24b87c`: added the new command suite to CI.
- `62847db`: implemented isolated command store with idempotency receipts, version checks and outbox-shaped events.
- Early CI at run `48276461399` exposed a failing assertion in the illegal-state test: the test expected `INVALID_TRANSITION` for formal `HANDED_OFF`, but formal states correctly failed closed with `FORMAL_GATE_UNAVAILABLE`. Corrected the test's nonformal illegal transition in `948cc38`. This was a test oracle correction, **not weakening a formal safety rule**.
- `fde9709`: added two same-tenant reader/BP identity negative tests before changing implementation.
- `0e2a4d6`: restricted demand and event reads to request originator or bound BP.
- GitHub Actions `48276763132`: **SUCCESS** for all three jobs on commit `0e2a4d6`.

CI: https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48276763132

## Measured results

| Gate | Observed |
| --- | --- |
| Node unit tests | **25 passed, 0 failed**, including 12 command tests and 13 previous diagnostics tests |
| DSH native tool | **SUCCESS**; actual Cordis registration, dispatch, malformed JSON, fiber disposal |
| Shipped DSH headless Loader | **SUCCESS**; keyless production-profile composition, plugin invocation |
| PostgreSQL DDL / transaction constraints | **PASS** in PostgreSQL 16, CI run 48277588628; application transaction adapter **NOT IMPLEMENTED** |
| Tenant authorization gateway | **NOT RUN / NOT IMPLEMENTED** |
| True restart, human answer binding, job resume | **NOT RUN / NOT IMPLEMENTED** |
| Agreement baseline, data/service/BI component execution, consumer acceptance | **NOT RUN / NOT IMPLEMENTED** |
| Real model + independent T01–T27 business evaluation | **NOT RUN / NOT IMPLEMENTED** |

## Prototype caveats and required next work

1. `createDemandStore()` uses in-process Maps; it is not durable, multi-process safe or atomic across failures. Its `outbox` is a local event list, not a transactional outbox.
2. A `principal` value is supplied directly by the caller of these prototype functions, **not authenticated**; real identity must come from the enterprise gateway/server context, never from model JSON. The first BP binding is an untrusted in-memory test behavior; work assignment needs an explicit authorization policy.
3. Only the prebaseline path is exposed. `BASELINED`, `HANDED_OFF`, `FULFILLED`, and `CLOSED` are blocked intentionally until Agreements, verification obligations and authority are implemented.
4. T11 is partially covered: tenant + idempotency + revision + unauthorized roles. Persistence races, two-process transactions, command retry after restart, version-pinned confirmation and true gateway permission are not covered.
5. The domain store is not yet wired to model-facing mutable tools; DSH tool diagnostics remain strictly `canCommit:false`.
6. The full DSH source build/typecheck and all unrelated upstream CI jobs are not part of the three focused green checks. No full application delivery is asserted.

## PostgreSQL constraints and SQL execution evidence

Implement PostgreSQL-backed aggregate and command receipts + transactional outbox; seed two tenants and run simultaneous requests, crash/restart replay, permission negatives, stale revision conflict and event delivery deduplication using real database transactions. Next build an authorized human clarification/confirmation flow and one complete Business Intent -> BP review -> Agreement -> multi-form handoff -> independent consumption verification -> feedback scenario. The stage remains OPEN until reproducible E2E artifacts satisfy these gates.

## PostgreSQL validation (2026-12-09)

- Tests were authored first in `f2e4566`; PostgreSQL CI was wired in `9f7dac7`.
- Migration `2db7641` added selectively persisted Demand/Issue/CollaborationRequest, immutable artifact revisions and audit/verification records, dependency edges, tenant-scoped command receipts and a transactional outbox table.
- PostgreSQL CI initially failed at `076a3ab` because three RLS test blocks had malformed dollar quoting; repaired with `1036f43`. This was a test fixture syntax issue, confirmed by actual PostgreSQL logs.
- **Final verified run**: https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48277588628 at commit `1036f431053e82e5b96447ab8a7dbece62bd7ac5`. `domain-unit`, `native-tool`, `shipped-profile`, `postgres-contract` all **SUCCESS**.
- `postgres-contract` ran PostgreSQL 16, executed `001_initial.sql` and `tests/persistence.sql`, and returned `P1_POSTGRES_CONSTRAINTS_PASS`. Validated tenant-qualified foreign-key rejection, append-only artifact changes, tenant-scoped idempotency uniqueness, optimistic revision predicate, transaction/outbox rollback, outbox payload immutability and delivery metadata updates, and row-level tenant filtering with a **non-owner database role**.
- **Limits:** PostgreSQL SQL constraints have been validated, but there is no production query adapter wiring command semantics to PostgreSQL transactions; `SET LOCAL workbench.tenant_id` must come from a trusted authenticated gateway, not caller or model arguments. Superuser bypass, DB roles, migrations, concurrency and process restart still need separate production-hardening validation.

The P1 stage remains **OPEN**. Do not merge based on this successful SQL constraint test alone.

## P1 PostgreSQL command transaction loop — 2026-12-09

### Test-first commits and observed failure

- Tests authored at `a99735f`: `db/tests/command_api.sql` exercises database-side demand creation, replay, changed payload refusal, tenant-specific identity, BP transition, stale revision, formal-gate denial, unauthorized takeover, rollback, and reconnect replay.
- CI added at `2100ea6`; implementation migration at `c3d28cf`, enabled in the CI at `af7d92b`.
- First CI `48278364576` **FAILED** on reconnect: PostgreSQL reported `relation "command_receipt" does not exist` because unqualified PL/pgSQL `%ROWTYPE` dependencies resolved under the session's new `search_path`.
- Fix `c117a4e` qualifies row types with `workbench.`; rerun `48278557549` **PASSED** all four jobs. PostgreSQL log marker `P1_TRANSACTION_COMMAND_API_PASS`.
- Cross-process concurrency test at `087371e`, CI enabled at `388a4c4`. Two separate PostgreSQL clients simultaneously issue (a) the same idempotency request and (b) competing requests against the same version. Exactly one conflicting write is accepted, the other returns `REVISION_CONFLICT`; identical retries share one receipt and event.
- **Final verified code commit `388a4c4d9614c8040fe2cc3f12b62f128a05c34b`**; GitHub Actions run https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48278845242: **4/4 success**, PostgreSQL logs include `P1_POSTGRES_CONSTRAINTS_PASS`, `P1_TRANSACTION_COMMAND_API_PASS`, `P1_CONCURRENT_TRANSACTIONS_PASS`. Existing 25 Node tests, native Cordis tool integration and shipped DSH profile smoke stayed green.

### What this proves and does not prove

The PostgreSQL functions `submit_demand` and `advance_demand` commit aggregate state, idempotency receipt and outbox event within the same database statement/transaction. The SQL client test verifies exact replay after opening a new connection; the shell test verifies concurrent clients and stale versions.

**NOT production ready:** session variables `workbench.tenant_id`, `workbench.actor_id`, `workbench.actor_role` in these tests are populated by the test client. They are NOT independently authenticated. A caller with arbitrary SQL access could spoof these GUCs and bypass the prototype's role checks; a trusted server-side authenticated gateway and tightly scoped DB privileges are mandatory before these functions can be exposed. RLS supplies tenant filtering defense-in-depth, not actor authentication. The first BP assignment also needs an authoritative assignment/ownership policy. PostgreSQL database logic is not yet invoked from a Workbench DSH domain service; existing DSH model-facing tools are still read-only diagnostics. These tests do not cover node crash midway through distributed delivery, outbox consumer deduplication, formal Agreement signing, human resume, or T01–T27 full business outcome.

Stage decision: **P1 still OPEN**, PR stays Draft. Next implementation must use verified identity and a trusted application adapter (with parameterized SQL and transaction-local security context), and then run true DSH-to-domain-to-PostgreSQL integration tests. Re-run a full business outcome test through the consumption verifier before user acceptance.
