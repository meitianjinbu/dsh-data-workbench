# Historical UX assets — 2026-12-15
The original historical artifacts are available as a separately generated archive DataOS_Codex_Historical_Assets.zip (9,999,560 bytes; SHA-256 a0efc3b7be7a0b30642aa3f45092a31a18201da1d4335819b9a27ae2b7420958). The archive contains 19 historical files plus a manifest and README. **The archive bytes are not in GitHub**: current repository connector accepts UTF-8 text only and cannot transfer the local binary bundle. Do not claim the files are available in this repository. The owner can optionally place the archive in a Codex local workspace; cloud execution can start from CODEX-HANDOFF.md and repository source without the archive. If needed, arrange an authorized artifact transfer before visual regression against these exact prototypes.
## Reference order
- DataOS_UI_Architecture_V1.md and DataOS_UX_Prototype.html: original architecture and prototype, superseded by later decisions.
- DataOS_UX_Prototype_V2.html: role handoff and native tool embedding.
- DataOS_UX_Prototype_V3.html: business/BP/AI clarification and separate confirmation.
- DataOS_UX_Prototype_V4.html and DataOS_V4_Design_and_Evaluation.md: work context, multi-tab, focus, evaluation harness.
- DataOS_UX_Prototype_V4_1.html: synthetic three-case integration.
- DataOS_UX_Prototype_V4_2.html: synthetic contract studio; not a complete native standard editor.
- DataOS_V5_Component_PoC.zip and DataOS_V5_1_Component_PoC.zip: standalone component source/logic tests, no local dependency install or browser build at original qualification.
- Historical screenshot archives and contact sheets, ux_v42/results.json and negative_results.json: scripted historical evidence, not human usability or current DSH integration proof.
## Regression lessons
Do not revive visit-history tab strips, duplicated AI/runtime/global navigation, excessive explanatory text, fixed phase gating, disconnected role pages, or simulated native platform/contract editor as production. Preserve the project work map, scoped professional tabs, asset-vs-draft identity, minimal business participation, explicit authorization, independent evidence, external platform manual fallback, and mature component evaluation. Reconcile with CODEX-HANDOFF.md and original specs.
## CI handoff correction
CI 49494156221 standards job passed 12/12 plus standard smoke; graph job cancelled. CI 49494748488 (AGENTS.md change) standards succeeded; graph cancelled. No full browser pass yet. Documentation-only changes should not repeatedly trigger and cancel browser validation; workflow change 37da34ba86cdd3be374eaca5cfde6f5ccab8d927 excludes markdown-only changes on the spike. Verify newest run and fix real failures before declaring success. Do not create repeated pushes just to poll CI. 
