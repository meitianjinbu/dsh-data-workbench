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
