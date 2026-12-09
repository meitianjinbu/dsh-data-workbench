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

The original requirement-spec-v11.zip has NOT been copied into this GitHub repository.
