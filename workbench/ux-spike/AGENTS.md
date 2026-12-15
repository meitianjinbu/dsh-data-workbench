# DataOS UX spike agent instructions

Follow repository root AGENTS.md and all applicable ancestor instructions. This directory is experimental; do not treat it as production or expand the standalone shell indefinitely.

Before work read CODEX-HANDOFF.md in this directory and workbench/requirements/DELIVERY-CONTROLS.md, DELIVERY-STATE.json, CONSOLIDATED-TEST-BASELINE.md, original acceptance plan and available original specification. Verify current branch, commit, CI logs and actual code; the handoff is a dated summary, not a new specification or evidence of release acceptance.

Use current DSH-native extension points and existing domain Gateway, pinned ODCS/ODPS schemas and authority boundaries. Do not replace DSH runtime or formal domain state. Keep tenant/domain authorization Host-enforced; hide revoked content; preserve immutable baseline and independently verified expected results. Distinguish project context, asset identity and draft identity.

Execute cohesive UI integration packages I01–I06 in the handoff; do not confuse these with backend I01–I12. First repair actual CI blockers, then implement real DSH package/profile/Remote/Resource/Slot/DockKit integration and verify actual web runtime. Prefer maintained components, validate actual editor integration, preserve all three cases and 36 role tasks. No mock-only or scripted test may be called real DSH or human usability acceptance.

Test first, retain required gates, use scoped RED/GREEN for high risk, SQLite first with PG compatibility and later parity, Mock LLM through real DSH first. Read actual logs; record precise commands, revision, outcomes and blockers. No force-push, master merge, production action or release authorization. Coordinate with active backend branch before integration; preserve original 53 requirements and formal acceptance state. Routine fixes may proceed autonomously; escalate material product/spec/security conflicts only. Commit evidence and updated progress in cohesive batches.

When creating code outside this directory, follow the applicable root and destination instructions and explicitly carry these product constraints in the task plan. Do not install another AGENTS.md that shadows upstream controls without review.
