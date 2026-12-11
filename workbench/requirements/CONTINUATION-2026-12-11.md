# Requirement V1.1 continuation checkpoint — 2026-12-11

Status: recovered working context, NOT a replacement for the original specification or a release approval.
Baseline observed: 429fefe0420f62929385f25a2e07bbaa6aeccfda; diagnostics run 48747936268 reported success. This alone does not establish full acceptance.

## Authority
Preserve original requirement-spec-v11.zip (expected SHA256 e35b64e033a561529d573e5af5212ed5a2af3e06aab29b6a0cf85a6dda6aa24b; archive presence/hash not reverified here), original schemas, design decisions and acceptance evidence. Resolve conflicts against approved specifications; do not silently weaken them. This checkpoint is partial recovery, not exhaustive certification.

## Product invariants
Natural business input without extra required fields; AI investigates before asking; business decides indispensable business choices; BP resolves professional uncertainty; requester and BP resolve conflicts. Translate intent into technical solution and consumption/acceptance contract. Reuse verified knowledge and evidence. No fixed interrogation sequence. AI cannot sign or authorize delivery. DSH native runtime first; business-specific behavior belongs in the requirement plugin.

## Domain invariants
Preserve 13 core objects; BusinessIntent.consumptionRequirements, CapabilityAssessment.capabilityGaps, versioned components in SolutionProposal and Agreement, component-derived D13 DevelopmentInputPackage. Consumption form, development scope and lifecycle independent. Route R0-R3 is not a component start gate. Reuse does not create development packages. Configuration and one-off delivery may create non-development work packages. Dependency readiness is specific to required interface/implementation. Validate full references, revisions, tenant, permissions and confirmation hash. Eight typed delivery specifications: DATASET, METRIC, API, PUSH_SERVICE, BI_DASHBOARD, APPLICATION_FEATURE, DATA_EXPORT, AGENT_CAPABILITY. Nonempty strings are not professional sufficiency. Preserve old baselines on migration; never invent missing facts. Component and overall consumption acceptance independent; operational responsibility belongs to organizational roles.

## Engineering and acceptance
Authoritative persistent state, SQLite/PostgreSQL behavioral parity, revision-aware writes, tenant and role enforcement, audit, recovery across restart, independent evidence. Retrieval and synthetic trials are not independent verification. Candidate calculations are not authorization. Preserve spec-to-code-to-test-to-product evidence. Real AI evaluation must use fixed model configuration, datasets, permissions and independent expected answers; measure question count, inappropriate technical questions, correct delivery, false authorization, BP time, tokens/tool costs; do not invent gains.
Autonomous parallel R1-R5 development allowed; tests, product acceptance and specification consistency remain mandatory. Formal release requires independent human signature. Integrate validated capabilities rather than blindly merging all branches.

## Resume
Historical checkpoint reported R0 accepted, R1-R5 not formally accepted, restart recovery failure; these statuses require fresh verification. Current observed commit adds bounded synthetic candidate trials distinguishing raw rows, latest active contracts and unique active accounts, with tests. Next inspect current shipped-profile and restart evidence, verify native tool integration and authorization negative cases, then close remaining acceptance gaps. Do not claim completion from a diagnostic workflow alone.

## Original session implementation sequence — recovered summary
I01 audit/test; I02 SQLite/transactions; I03 demand/evidence persistence; I04 history/assets/metrics retrieval; I05 lineage/experience; I06 professional risk verification; I07 AI investigation/minimal questions; I08 three-party collaboration/DSH recovery; I09 formal agreement; I10 multi-component delivery; I11 acceptance feedback/local invalidation; I12 full regression/user experience.
This is the implementation sequence, not a replacement for R0–R5 acceptance packages or the 53-item inventory. Close each step with evidence before advancing; parallel existing implementations are not proof of closure.
Prior session checkpoint 42dce57 reported AI-native investigation vertical slice in progress. Current source professional-skill.ts and analysis-tool.ts include dynamic investigation, data_profile, data_trial, verification_execute and collaboration_request. Resume at I06/I07 boundary, prioritizing I07 vertical scenario and verifying I06 prerequisites. Exact historical step sign-offs remain unrecovered; do not mark I01–I06 closed by inference. Recent SQLite regression additions are supplementary R1 evidence, not a reset of the implementation sequence. Verify shipped-profile behavior, independent evidence and minimal business questions; avoid rebuilding existing capabilities. Preserve all prior acceptance gates.
