# Workbench-specific instructions

Read root AGENTS.md, DELIVERY-CONTROLS.md, DELIVERY-STATE.json, P0-P4-ACCEPTANCE-PLAN.md and DESIGN-TO-CODE-MATRIX.md before changes. Original V1.1 remains authoritative; CONTINUATION-2026-12-11.md is a partial navigation aid only.

Use DELIVERY-STATE.json for current package state, not historical freeze statements in README or controls. R0 acceptance and the 2026-12-10 owner-approved development/release separation are recorded there. If state is FROZEN, obey recovery-only restrictions. If ACTIVE, develop within authorized packages and prerequisites; parallel work does not waive acceptance dependencies. Preserve T01–T27, DB01–DB14 and G01–G12 and their assigned owners. G01 is WAIVED only under its recorded exception, not accepted.

Test, Product Acceptance and Specification Conformance are separate mandatory gates. Independent expectations and negative controls remain mandatory. Formal release requires independent human signature. Do not merge main, force-push, weaken tests, invent evidence or treat diagnostic CI as product acceptance. Stop at unresolved specification or authorization boundaries.
