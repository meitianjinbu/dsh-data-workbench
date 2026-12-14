# V1.1 native standard mapping — engineering draft
Source: recovered original domain.schema.json, urn:requirement-engineering:v1.1, Draft 2020-12, all lines inspected. Official vendored ODCS 3.2.0 and ODPS 1.1.0 use Draft 2019-09. Do not validate both with an incompatible single dialect. Original schema is closed (additionalProperties:false); introduce an explicitly versioned aggregate envelope, not extra fields silently added to V1.1 objects.
## Object mapping
Demand: preserve tenant/project/requester/BP/revision/status/route/depth/type.
SourceMaterial: preserve uri/hash/author/time/accessPolicy/fragments.
BusinessIntent: preserve attributed goal/problem/value/rules/constraints/serviceExpectations, usageCases and consumptionRequirements; derive confirmed product purpose, never erase attribution.
SemanticSpecification: preserve entity/dimension refs, grain array, relationships including cardinality/temporalRule/evidenceRefs, metrics expression/unit/population/timeRule/exceptions and invariants. Map confirmed grain description and relationships into ODCS where representable; preserve exact executable semantics and references, not lossy prose.
CapabilityAssessment: preserve required/candidates/bindings/gaps/claimRefs/evidenceRefs/route/capabilityGaps. SourceBinding retains entity/asset version, keys/grain/mappings/transform/temporal rule/assessment/evidence.
SolutionProposal: preserve intent/semantic/assessment refs, scope/exclusions/dependencies/risks/issues/evidence/status/components; candidate standard documents are not approved.
Issue: preserve affected/evidence/resolution refs, owner, blocking actions, resolution condition, status and defer controls.
Decision: preserve subjectRef/subjectHash/authority/choice/rationale/evidence/time/supersedes.
Claim: preserve scope/dependencies/evidence/assessment/validity; only supported current claims with trusted evidence can project into verifiedStatements.
Evidence: preserve source/method/inputSnapshot/observation/coverage/time/validUntil/producer.
VerificationObligation: preserve subject/assertion/method/expected/requiredBefore/critical/owner; link native quality/SLA where applicable.
Agreement: preserve intent/semantic/assessment/proposal refs, obligations/decisionRefs/status/components/consumptionRequirements/endToEndObligationIds; aggregate native ODPS and ODCS documents and versioned bindings.
DevelopmentInputPackage: derived from confirmed agreement, component revision, target, specification, dependencies, bindings, obligations, deferred issues, evidence and decisions; not a new source of truth.
CollaborationRequest and VerificationResult: retain all original fields, independent wait/answer and verdict semantics.
## Eight typed specifications (original required fields excluding type)
DATASET: grain,schemaRef,sourceBindings,calculation,quality,access,freshness.
METRIC: semanticRef,grain,calculation,exceptions.
API: protocol,request,response,auth,errors,performance,compatibility.
PUSH_SERVICE: trigger,recipient,message,deduplication,retry,compensation.
BI_DASHBOARD: semanticRefs,layout,filters,drilldown,refresh,access,failureDisplay.
APPLICATION_FEATURE: behavior,interaction,states,dataDependencies,failureHandling,access.
DATA_EXPORT: scope,snapshot,format,access,retention.
AGENT_CAPABILITY: semanticRefs,invocation,applicability,evaluation,access.
Keep all original requirements. Map data shape/grain/quality/SLA to native ODCS, product/ports/inputContracts to native ODPS, preserve behavior and executable semantics in domain. Nonempty strings are not professional sufficiency.
## Component invariants
Original DeliveryComponent requires id,revision,type,action,workScope,consumptionRefs,gapRefs,specification,dependsOn,ownerRef,obligationIds,lifecycle,exitCondition; optional capabilityRef/reviewPolicy. Independent dimensions: consumption preferredForms TABLE/API/PUSH/BI/APPLICATION/EXPORT/AGENT; action REUSE/CONFIGURE/EXTEND/CREATE; workScope NONE/DATA/SERVICE/BI/APPLICATION/CONFIGURATION/FULFILLMENT; lifecycle ONE_OFF/TIME_BOUND/CONTINUOUS. Preserve typed specification discriminator, no work package for direct reuse, no forced recurring review for one-off. Dependency readiness specific to needed interface/implementation. No cycle, dangling or foreign-tenant references. Product acceptance independent of component acceptance.
## Proposed minimal aggregate
Keep legacy Agreement object intact; versioned envelope contains original agreement plus native ODPS/ODCS documents and component-to-port/contract bindings with exact document ID/version/hash. Bind confirmation to entire aggregate canonical digest; no dual editable authority. Existing V1.1 projection must preserve original values and provenance. Historical documents remain immutable, no invented facts. Successor baseline lifecycle still requires code audit and migration design. 
## Qualification
CT01–24 plus ST01–06; SQLite and real DSH with Mock LLM first, PostgreSQL runtime and real model deferred. All 53 obligations unchanged. This is mapping and constraints draft, not a complete executable conversion specification or test freeze.
