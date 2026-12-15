# Professional requirement analysis and three-party collaboration — implemented slice

## Design baseline

Original ChatGPT Space `requirement-spec-v11.zip`: `implementation.md` business API, professional tools, Issue and CollaborationRequest; `domain.schema.json` D01, D03 BusinessIntent, D06 CapabilityAssessment, D07 Issue, D11 CollaborationRequest; T01–T08, T11, T15, T16–T27. Additional confirmed product requirement: business submits a rich first message; AI retrieves historical demands, enterprise assets, semantic definitions, lineage and validated engineering practice; business/AI/BP work together without putting technical questions on the business.

## Test-first trace

- `e68c7c5`: authored rich intake, source provenance, source rejection, risk routing, business/BP workflow and unauthorized/expired answer tests before implementation.
- `d559373`: first deterministic context / collaboration implementation.
- CI `48280360537` found a sensitive denied source ID leaked through `rejections[]`; `0e05141` removed denied identifiers from model-visible results.
- `130c912`: added real Cordis Native ToolRuntime test with host-derived principal and source adapter, before tool implementation.
- `8ce7fa5` and `c111341`: registered actual DSH tool and TypeScript type boundary. `15cd4d6`: native CI gate.
- `bb78ef9`: added failing audit and review-readiness tests; `7edae35`: append-only candidate collaboration events and review-ready state (still in-memory).
- `b590111`: wrote rich intake persistence test before the DB change; `4d95dc7` persists the first long business message, sourceRefs and attachments as an immutable `InitialIntake` artifact in the same PostgreSQL command transaction, including full-input hash in the idempotency receipt.
- `c5c32e6`: required versioned SEMANTIC evidence and definition conflict escalation; `7ed2cb3`, `6d19796`, `cbc84f1`, `23b20a0`: added native SEMANTIC connector branch with tests.

## Final verified CI for this implementation

- **Exact tested code SHA:** `23b20a0780d4cbf7b32d298891931a0e08a796c1`
- **GitHub Actions:** https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48281349590
- `domain-unit`: **40 passed, 0 failed**.
- `native-tool`: **SUCCESS** — two Vitest suites for DSH Cordis native diagnostic and professional analysis, including fake-principal injection and unauthorized source stripping.
- `shipped-profile`: **SUCCESS** — DSH headless Loader smoke for the existing diagnostic extension (this is NOT yet a Loader smoke for the professional analysis plugin).
- `postgres-contract`: **SUCCESS** — PostgreSQL 16 constraints, transaction command API, cross-process races and new rich-intake idempotency/persistence assertions.

## Explicit noncompletion / follow-up gates

1. **Real retrieval adapters missing:** `createAnalysisSession` and `createRequirementAnalysisPlugin` are wired to injectable interfaces and synthetic test connectors, NOT actual history, DataWorks/Flink/Fluss/BI, asset catalog, lineage, semantic layer or engineering rule services. A retrieval adapter must enforce caller ACLs, freshness, source document version, observation time and scan cost; retrieval output is only a candidate, never a verified fact.
2. **Expertise not yet proven:** Current rules flag renewal-contract grain/deduplication and semantic ownership risks as BP-review candidates. This is deterministic provisional flagging, NOT an AI's professional SQL/data verification or independently validated requirement analysis. Implement `data.profile`, `data.verify_relationship`, `data.trial` and independent ground-truth evaluations.
3. **Persisted collaboration missing:** `Issue`, `CollaborationRequest`, `respond` and audit events in `analysis.mjs` currently use a process-local Map; PostgreSQL tables exist but no transactional collaboration command adapter / durable wait/resume or human identity binding exists. Current tool exposes only candidate investigation, no model-side authority.
4. **Gateway missing:** test principals and PostgreSQL session GUCs are not a trusted production identity. The tool requires a host-provided identity resolver, but the deployment resolver / ACL gateway isn't connected. Do not expose direct database SQL or pretend fixture roles are authenticated.
5. **Formal contract not delivered:** No authorized D08 Decision, D12 Agreement baseline, component handoff or actual business consumer acceptance and counterexample loop. T01/T02/T03/T08 partial technical cases are not T01–T27 independent E2E evidence.
6. **Build/readiness:** Native Vitest and Loader test succeeded, but full DSH repository typecheck / release build and real-model evaluation are not verified by this focused CI. Keep PR Draft.

## Next mandatory implementation sequence

(1) Persist the analysis snapshots, requests, replies and source bindings under real tenant-aware domain transactions, with version/hash confirmation and restart/resume tests; (2) connect read-only historical requirement / asset catalog / semantic model / cross-platform lineage / engineering practice connectors; (3) implement professional data profiling and independent verifier harness; (4) run realistic business intake → AI source search → BP review → business-only essential question → authoritative Decision/Agreement → data+BI delivery → consumption acceptance → feedback, with source-grounded expected answers and measured human/AI costs.

Design-to-code matrix: `workbench/requirements/DESIGN-TO-CODE-MATRIX.md`. **Status: PARTIAL IMPLEMENTATION VERIFIED, END-TO-END BUSINESS ACCEPTANCE OPEN.**
