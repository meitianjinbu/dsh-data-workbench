# G1 — V5 fusion engineering baseline / development checkpoint

Status: APPROVED direction, G1 OPEN; this checkpoint is not frozen UXC replacement, implementation completion, or acceptance.
Date: 2026-12-16. Parent verified branch head: 0f857ebfbd65a8b5fd0153bfcb6f0e3fc7219156. Scope: spike/dataos-v5-component-smoke only; do not modify, merge or rebase feat/requirement-spec-v11-p0 or master.

## 1. Owner-approved invariants
- Evolve V5, preserve demonstrated native integrations and component depth; change prototype/layout when user journeys and evidence justify it. No disconnected replacement application.
- Optimize organization-wide data delivery, not feature count: FP01–FP08 and twelve loss dimensions remain governing baseline. Human input is minimally sufficient; AI receives complete verified specifications, context, constraints and evidence.
- All work has an authorized project; personal entry is a projection, domain owns long-lived products, projects reference them. Never put a fixture project in global navigation. Role/task/object/status/space drive adaptive Delegate/Collaborate/Review; visual-first, progressive disclosure and familiar professional surfaces.
- Domain state != DSH Run state != external observed state != UI local state. AI proposals do not grant permission. No stale or cross-scope actions, no unauthorized actions, no approval=execution=verified shortcut.
- ODCS/ODPS plus linked business goals, decisions, semantics, ontology and independent evidence across requirement/development/acceptance/operations/governance. Do not conflate standard schema with every enterprise context. A changed material baseline invalidates affected verification until revalidated.
- Personal/project/domain/enterprise context explicitly scoped, authorized and versioned; provenance and memory candidate review before reuse. Separate ownership from retrieval and do not leak knowledge on revocation.
- Preserve four native DataWorks/Flink development/operations surfaces, DockKit/Browser tabs and focus, Contract Studio, relation canvas, Diff/Evidence, native DSH Session/Queue/Steer/Cancel/Decision. Validate capabilities on actual platform; no claim of integration from mocked render.
- Follow root AGENTS.md; native plugin/service/slot/Remote first; no duplicate runtime. One authoritative decision channel. Design contract and negative test before implementation. Batch G1 then G2 prototype, G3 engineering, G4 acceptance; no final acceptance or branch merge now.

## 2. Verified anchors (at parent, not a full source inventory)
| Surface | Source | Reuse / gap |
|---|---|---|
| Host and package composition | README.md; AGENTS.md | Native DSH Web profile, Cordis plugins, documented seams; no independent launcher |
| Domain projections | packages/extensions/dataos/src/types.ts | AssignedWork: demandId, projectId, title, status, revision, sessionId. Do not silently replace with speculative new Work schema. PortRequest pins releaseHash/product version+contentHash; candidate validation/save returns authorized:false |
| Scope and decision | packages/extensions/dataos/src/client/WorkScope.tsx | useSessionWork filters exact session and clears on loss; WorkScopeLine rejects mismatch; DecisionScopeLine read-only, no second answer path |
| Native slot and resource | packages/extensions/dataos/src/client/index.tsx | verified content address/hash; visible/live tab guards; AI quote only exact work binding; registered native resource/sidebar slots; preserve |
| Recovery | packages/extensions/dataos/src/client/authorized-work-stream.ts | native RemoteStream generation, revoke current projection on carrier loss, denial/malformed terminal |
| Tests | apps/web/tests/dataos-project-work.e2e.ts; packages/extensions/dataos/tests/authorized-work-stream.client.spec.ts | actual Web roster, resume, candidate, revocation; unit recovery behavior. Do not weaken assertion |
| Prior checkpoint | workbench/ux-spike/evaluation/AUTHORIZED-WORK-RECOVERY-2026-12-16.md | earlier CI failure and recovery patch documented |

## 3. Actual CI blocker: retain as G1 dependency
Run 49748173865 / job 153252777855: completed failure. DSH artifacts and checks, CLI, SQLite regression, component/domain unit tests (89 test files), native Agent journey passed. Native Web project and contract journey failed waiting for exact assigned work title. Diagnostic: pagePeerSeen=true, muxPeerSeen=true, samePeer=false, pagePeerLive=false, muxPeerLive=true, leaseAvailable=false, remoteFrame=invalid-or-unavailable. Direct SQLite roster assertion precedes browser; no boot warnings/page errors. Evidence supports connection/lease mismatch, not proof of production identity bug; fixture may be bound to short-lived HTML Peer. Investigate native authenticated identity and mux upgrade ownership/lifetime and authority.bind/lease before choosing repair. Do not bind every mux peer to BP, copy credentials into browser, bypass owner checks, or loosen exact roster expectation. Test authorized same principal across native reconnect, different principal/tenant denied, lease expiration/revocation clears projection and prevents pending resume, exact work recheck, no orphan subscription, independently verified roster and full Web path. Preserve existing test and record actual CI result. No UI workaround.

## 4. Cross-cutting executable contract candidates (not new authority or DTO)
Use existing domain projections as source; reconcile all original UXC01–12 IDs, AR/D decisions and 42 source anchors before freezing; this is additive candidate only.
- Context key: server-authenticated principal/tenant/project, exact work/demand reference + revision, subject address and release/content hash, optional native session/workspace/pane. Server derives authority; UI receives authorized projection. Do not require redundant IDs or persist a second Session. Visibility and abort control client lifetime; server authorizes every command. Mismatch => safe read-only only when separately authorized, otherwise unavailable. Clear stale state synchronously on scope/lease change; no default-project fallback.
- Work attention: assigned/available vs unavailable; domain state/agent running/pending/unread independently projected; only actual answerable native pending request with exact identity may be answered. No workflow status inferred from run success.
- Navigation: stable global entries, role-projected tasks with entitlement and assignment filters, dynamic project context/breadcrumb, deep links resolved by exact subject/version. Back, restore, keyboard focus, stale URL, missing object, inaccessible and empty states explicit. User selects project for work creation, not default sample. Project switching cancels in-flight stale projection/actions.
- Component binding: view registry chooses by task+role+object+available capability. Input projection + exact version + allowed affordances + typed state; output intent (not permission) and explicit failure/recovery. Keep native docking/browser/session components; adapter can resolve focus but cannot execute through visual state. External target must be allowlisted, scoped, and handle login/CSP/unavailable without deceptive placeholder.
- Contract lifecycle: draft/candidate -> validated (not approved) -> decision -> approved/published only through domain authority; record version/hash and audit. Diff/evidence bound to baseline+implementation+test; changes mark affected proof stale. ODCS/ODPS validation uses actual versions; preserve linked non-standard business context outside standard document. No auto-publish after model generation.
- Knowledge: retain provenance, source revision, scope, purpose, authorization, verification state. Candidate -> reviewed -> authorized shared reuse; revoke access on future retrieval. Raw conversation is not trusted policy. No cross-project automatic memory publication.
- Data lifecycle: governed product projection, actual runtime observation separate from declared relations; authorization -> execution -> verification separate. Human decides material risk; deterministic gates enforce.

## 5. Role task candidates for reconciliation (36 rows; existing frozen 36-task IDs remain authoritative)
Each row: task / intended human action / AI and surface / falsifier. Compare against original task catalog before renumbering; no claim of coverage yet.
| Candidate | Human task / action | AI + view | Negative check |
|---|---|---|---|
| B1 | express goal, sample, value | goal composer, clarify | required project missing blocks creation |
| B2 | attach context | provenance extraction | unauthorized attachment excluded |
| B3 | respond to minimal clarification | native pending decision | wrong session cannot answer |
| B4 | confirm business rule | semantic comparison | conflict not silently merged |
| B5 | track delivery | work projection | run complete not delivery complete |
| B6 | accept or return | actual sample/evidence | stale proof cannot pass |
| P1 | triage assigned demand | authorized roster | revoked work disappears |
| P2 | review investigation | evidence/unknowns | unknown not fact |
| P3 | resolve conflicting definitions | comparison + decision | no AI unilateral selection |
| P4 | establish contract | Contract Studio | invalid schema not approved |
| P5 | align implementation inputs | linked versioned handoff | mismatched baseline blocks handoff |
| P6 | respond to change/review | impact + issue | affected proof becomes stale |
| D1 | resume exact assigned work | native Session | cross-project resume blocked |
| D2 | inspect approved baseline | Contract Studio / Diff | candidate not published baseline |
| D3 | develop batch task | DataWorks native | unavailable platform explicit |
| D4 | develop realtime task | Flink native | incorrect target rejected |
| D5 | review code/test result | Diff / test matrix | failed test not success |
| D6 | submit implementation | versioned evidence | stale revision conflict |
| A1 | select acceptance work | authorized roster | unauthorized item absent |
| A2 | inspect exact criteria | contract + matrix | missing baseline blocks |
| A3 | verify independent test | evidence | self-assertion not proof |
| A4 | compare sample and rule | Diff | unknown marked unknown |
| A5 | return defect | Issue / evidence | wrong product cannot link |
| A6 | sign or reject | native decision | no pass on missing/stale evidence |
| O1 | triage runtime incident | event/work projection | no actual observation => unknown |
| O2 | inspect batch runtime | native DataWorks ops | denied target blocked |
| O3 | inspect realtime runtime | native Flink ops | wrong job cannot focus |
| O4 | investigate impact | graph + timeline | declared lineage not observed lineage |
| O5 | authorize remediation | native approval | approval not execution |
| O6 | verify recovery | observation evidence | execution success not recovery |
| G1 | inspect product standards | governed catalog | unauthorized metadata hidden |
| G2 | investigate quality violation | evidence + Issue | false positive requires disposition |
| G3 | compare semantic definitions | semantic Diff | no unreviewed merge |
| G4 | assess version impacts | graph + dependency | stale consumer scope rejected |
| G5 | review knowledge candidate | provenance review | private context not published |
| G6 | decide governance remediation | audit + follow-up | rejected action not executed |

## 6. G1 exit and G2–G4 constraints
A: map original UXC/AR/D/FP decisions to source, owner, task, positive and negative proof; unresolved rows explicit. B: reconcile original 36 tasks, actual roles/permission matrix, alternative/exception paths. C: freeze machine-consumable contracts and expected states only after source/role reconciliation. D: external specialty benchmarks (native workspaces, async delegation, attention, contract lifecycle, ontology, incident evidence) verified against actual sources, same task and output; do not claim parity or leadership without evidence. E: source-confirmed integration seams, not guessed package APIs. F: benchmark protocol and fixtures with pre/post V5, task success, time, clicks, switching, rework, information completeness, token/tool usage, and 12 loss dimensions; no invented baseline. Every P0 from screenshot audit mapped to falsifier, all 36 core tasks mapped, no sample-project pollution. G1 OPEN until all these are reviewed. G2 actual screenshot matrix including all six roles, multi-project and denial; G3 test-first implementation using V5; G4 real profile, SQLite, actual Web and independent evidence. P0=0, cross-scope success=0, unauthorized success=0. Separate not run/failed/passed; no final acceptance claims. No fabricated performance targets.

## 7. Current execution status
Owner-approved direction recorded; branch and parent confirmed; listed source anchors and actual failed CI reviewed. This is a development checkpoint and test-design input; no runtime changes, no new tests executed, no screenshot generated, no new CI pass, no external benchmark verified. Exact original UXC candidate/spec paths and frozen task IDs still need reconciliation. Next concrete work: investigate peer lifetime/authority and inspect original architecture/task specs before G1 freeze; preserve all V5 code and existing tests.