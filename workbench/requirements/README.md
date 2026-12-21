# Data Workbench Requirement Engineering

**Current state: FROZEN / R0 recovery.** Read [AGENTS.md](AGENTS.md), [DELIVERY-CONTROLS.md](DELIVERY-CONTROLS.md), [DELIVERY-STATE.json](DELIVERY-STATE.json), [original V1.1 archive](spec/v1.1/requirement-spec-v11.zip) (exact bytes recovered; see [provenance](V1.1-ARCHIVE-RECOVERY.md)), [P0-P4-ACCEPTANCE-PLAN.md](P0-P4-ACCEPTANCE-PLAN.md) and [DESIGN-TO-CODE-MATRIX.md](DESIGN-TO-CODE-MATRIX.md).

Current code contains partial diagnostic, SQLite demand/intake transaction, PG command/collaboration and DSH local fixture integrations, not a complete product. Last GREEN 964f30ae CI 48323112154; latest Agent test cd9aa078 CI 48324463834 fails missing system.node, environment failure, not expected behavioral RED. No real enterprise connectors, shared DB acceptance, authoritative agreement, complete collaboration or P0–P4 product acceptance. Historical scoped engineering acceptance is preserved, not a release claim.

Controls: node workbench/requirements/governance/check.mjs; node --test workbench/requirements/governance/check.test.mjs. Structural gate is not product acceptance or branch protection. Do not resume feature development before R0 release.

## DataOS G2: domain-owned metadata capability

The trusted SQLite Host gateway exposes `listOwnedNativeRevisions(context,{domainId,limit?})` and `readOwnedNativeRevision(context,reference)` for an authenticated DATA_OWNER with an explicit domain grant. The native Host authority preserves validated immutable domain grants in the same opaque peer lease that enforces expiry, rebind, invalidation and disconnect. Inventory is bounded (default 50, maximum 100, explicit overflow), tenant/domain-scoped and independent of project membership; the detail resolves only an exact kind/domain/id/version/content hash. Registered product and contract documents remain candidates. Product publication is a separate verified receipt hash, not a status inferred from the document; contracts do not have an independent product-release status. Both responses grant neither a data-plane permission nor a new publication or mutation capability. This is an in-process Host seam, not a model tool, Remote domain catalog or production enterprise identity integration. See the G2 trace and delivery-state inventory for current qualification.

## Historical README (preserved for provenance, not current instructions)

# Data Workbench Requirement Engineering — DSH P0

This source-tree plugin is a **diagnostic implementation slice**, not a second Agent Runtime. It follows docs/architecture.md, docs/cookbook/adding-a-tool.md and V1.1 Requirement Spec supplied in the ChatGPT Space conversation.

Implemented: read-only DSH defineTool registration; multi-form DeliveryComponent compatibility diagnostics; inferred work packages for DATA, SERVICE, BI, APPLICATION, CONFIGURATION, FULFILLMENT; Issue/Demand transition lookup; separate component and end-to-end consumption verdict checks; eight Node built-in test scenarios.

Limits: DOES NOT implement the thirteen-object formal Schema, PostgreSQL, transaction/outbox, authoritative Agreement, domain authorization, live dependency facts, human resume, independent verification, Web UI or real model integration. Nonempty strings in a component specification are only shape checks, never proof of correctness. The diagnostic tool always returns canCommit=false. Do not treat planConsistent as a release gate.

From repository root, run unit tests with the supported Node version:
    node --test workbench/requirements/tests/domain.test.mjs

To opt into the DSH source plugin through the shipped Web profile, first initialize DSH and run:
    sed "s|__REPO_ROOT__|$PWD|g" workbench/requirements/cordis.patch.template.yml > /tmp/data-workbench.patch.yml
    pnpm dsh web --patch /tmp/data-workbench.patch.yml

The required path is absolute because DSH profile patches do not relocate the loader base. This is not activated by default. A boot-level composition test, TS integration check and real API tests are still outstanding.

Next: implement a tenant-scoped authoritative domain state and command service. DSH tools propose changes; only the domain service checks principal, version, evidence, human authorization and transactional persistence. DSH Sessions remain execution logs, not requirement system-of-record.

Historical status at the time this paragraph was written: the original requirement-spec-v11.zip had not been copied into this GitHub repository. Exact archive recovery is documented above.
