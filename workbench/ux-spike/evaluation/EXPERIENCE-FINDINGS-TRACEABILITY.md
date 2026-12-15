# Experience findings traceability — component depth and product fit
Date: 2026-12-15. Owner direction: exploit the core capabilities of mature components to meet actual design needs; do not ship a shallow demonstration that makes users mistake inadequate integration for inadequate component capability.
Parent: PRODUCT-EXPERIENCE-BASELINE-v1.md (immutable). This is derived implementation guidance, not new measured scores or a replacement specification.
## Principles
MVP narrows scenario coverage, not essential professional interaction depth. Start from user task, compare component's actual capabilities and limitations (versioned docs/source, executable trial), select useful subset, integrate context/authority/evidence and design language, test representative complexity and alternative simpler interaction. No feature count or arbitrary score as gate. No graph for simple references. Preserve D01–51, T/A/C/U, 3 real cases, 36 tasks and 12 losses. Component integration must include keyboard/accessibility, failure recovery, state ownership, responsive density, performance, licensing and exit path. External component claims need current source verification.
## F03 / React Flow (frozen initial 3/5)
Observed source at recovery-graph.mjs blob 8896710033b04875a9fea81242ac2cd2a53793d5 and native-bodies.jsx blob ce8162289635b99245ead3c2ec88a85a22e3b73d: fixed positions/default node types, shallow port selection, fixture graph uses array indices; native graph shows product and ports only. No observed lineage, real bidirectional Focus, complex layout or persistent viewport demonstrated. Existing ELK standalone smoke is not product integration.
Five views: product/contract ports; contract schema/semantic relations; observed lineage/impact; runtime incident/work dependencies; semantic knowledge. Each must distinguish declaration, observation and candidate, permission-filtered by Host. First vertical slice P05/P06 product ports and impact, then A02/O03 observed lineage only with actual evidence. No invented edge, no unauthorized link.
|ID|Design requirement|Evidence/negative control|
|---|---|---|
|RF01|Domain nodes with meaningful metadata and stable object refs|Product, port, contract visible with version and type; reorder retains selection|
|RF02|Handles and exact relationship semantics, field-level only when sourced|Multiple ports, exact version/hash, missing/deprecated binding not linked|
|RF03|Group/collapse and progressive expansion|Representative complex graph; expand only relevant branch, retain selected object|
|RF04|ELK on demand when layout benefits task|No overlap at representative complexity; auto layout does not change domain|
|RF05|Trace relevant paths and impact|Select port/contract, distinguish related edges and unrelated branches; observed vs declared|
|RF06|Zoom-dependent detail and legible density|Three viewports, overview/detail, no illegible labels|
|RF07|Object actions and local detail|Open exact contract without duplicate tabs; simple relation inline|
|RF08|Bidirectional AI focus via authorized DSH mechanism|Focus correct revision; stale/dirty/cross-project request cannot interrupt|
|RF09|Status/evidence overlays|Evidence source/version available; missing observations marked unknown|
|RF10|Keyboard/accessibility|Tab, keyboard select, visible focus and accessible labels; alternative list|
|RF11|Restore selection/viewport within scope|Switch project/asset and return; no cross-context leakage|
|RF12|Performance and appropriate use|Measure actual workload and task time, compare simpler list, no arbitrary feature quota|
|RF13|Layout state vs business state|Pan/drag/layout never change ODCS/ODPS; domain changes through authorized commands|
|RF14|Design system and integration|V4.2 tokens/native theme, hierarchy, three-resolution screenshots and human/independent visual review|
## Other component findings (same method)
|ID|Original score and detailed gap|Product design and implementation target|Verification|
|---|---|---|---|
|CE01|Contract editor 1.5: single description field + JSON|Compare maintained Data Contract Editor with DSH/Monaco; native ODCS/ODPS full schema and nested fields, forms/tree/YAML, quality/SLA/ports/context; shared document, not separate models|P04/P06 create/edit/delete nested properties, round-trip preserve extensions, native schema and independent semantic tests|
|CE02|No structured semantic diff, scoped accept/undo|Versioned candidate/review, field focus, local acceptance, undo, stale review invalidation|P04/A12, rejected candidate leaves baseline immutable; revoked resource hidden|
|AI01|AI interaction 1.5: fixed message/candidate buttons|DSH native Conversation/Session/Tools, delegated work, event-driven status, object/local focus, no mandatory AI panel|B01/B04/P04/D02/D04 actual Mock LLM through DSH, no fabricated responses; human control|
|BR01|Browser 2: simulated tabs|DSH Browser/DockKit, real DW/Flink pages where authorized, multi-tab context, manual operation, MCP separate from navigation|D01/D03/D05/D06/O01/O02; dirty protection, session/CSP fallback, no bypass|
|TB01|Table 2: basic fields|Evaluate TanStack Table/Virtual against actual schema/quality workload; selection/filter/sort, keyboard, field focus, stable row identity|P02/P06/A13 large nested fixture, measure latency/operation count, no hidden stale selections|
|EV01|Evidence/diff 2.5: description-only comparison|DSH diff plus structural and semantic evidence, impact, lineage type and independent test result; risk-aware approval|A11–A16/G02; incorrect expected results cannot be rewritten by implementation|
|WS01|Workspace 3: restored shell, no real native integration|Goal/object/activity-centered workspace, native DockKit, preserved role context, stable navigation, attention-aware focus|P03/D03/D04/B01; no automatic visit tabs, no phase locks, retain drafts and context|
## Role / UX design findings
Business light: B01–06 goal, reuse, minimum clarification, correct/feedback; no technical burden. BP precise: P01–06 conflict evidence/decision/contract/impact in same context. Developer precise and familiar: D01–06 real tools and optional AI; acceptance credible A11–16 independent expected values and partial revalidation; ops O01–06 actual event/observations/impact; governance G01–06 prevention, scope and revocation; manager organizational outcomes not AI counts. Design language: hierarchy, density, typography, restrained emphasis, meaningful state and risk, no gratuitous cards; natural object-linked collaboration; evidence-first review. Review all eight original UX dimensions, six deviation dimensions and 12 losses; no fabricated improvement scores.
## Current engineering gate
CI 49532513634: original lockfile install, build:artifacts, client aggregate passed; host aggregate failed at strict TypeScript diagnostics. Fix missing declarations, project membership, real export/signature mismatches and test typing without suppressions or exclusions. Coordinate backend integration branch; do not merge or weaken checks. CLI skipped; real Web startup not proven. Until then graph/component work remains a scoped slice, not acceptance.
For each iteration record IDs, selected use cases, actual component docs/version/source, alternatives, code references, tests, before/after evidence, comparable rating only when supported, remaining gaps. Original baseline stays frozen.
