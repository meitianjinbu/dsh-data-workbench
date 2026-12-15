# DataOS V5 experience recovery — owner confirmed 2026-12-15
Status: REC-01 source baseline recovered; REC-02 initial trace below; implementation and U acceptance NOT complete. This is a product UX constraint, not a change to formal domain DELIVERY-STATE or existing T/A/C gates. Owner confirmed REC-01–06 and adding U (UX Conformance) for UI deliverables. No production release approval.
## Immutable reference
V4.2 DataOS_UX_Prototype_V4_2.html SHA256 68d02ea2dad7575081975153004159b6a37ca51123989245a52a5139db42e60d; V4 DataOS_V4_Design_and_Evaluation.md SHA256 74c97feddb96208248186e025777932506c100528f6f41457a8aafd632363b84. Both reopened from original historical assets this round. See HISTORICAL-ASSETS.md for transfer limitation. V4.2 is experience reference, not production behavior or final spec; later confirmed D36–51 take precedence over obsolete interactions. Technical evidence baseline e5ea5a59ca1e1d33cabfc513e3bfc963109ce066 CI49507779574: 12 node tests, 3 real browser tests passed, npm install reported zero known vulnerabilities in isolated fixture; not full repository security or DSH mount. ac68dd6903993638a23080903f238a5395fc2194 native-bodies.jsx unqualified. Keep standalone fixture and tests as engineering evidence, not final UI shell.
## REC-01 source-derived design tokens and patterns
V4.2 first style block :root: bg #f5f7fa, paper #fff, ink #182337, muted #68778c, line #e1e7ef, brand #315cd5, soft #edf2ff, green #117c65, red #b83c45, amber #9a6214, nav #17243b, navtext #b9c5d8. Font system -apple-system,BlinkMacSystemFont,Segoe UI,Microsoft YaHei,sans-serif; body 14px/1.55. Focus visible 3px #87a5ff offset 2px; button radius 7px; cards 10px; diff removed #fdeaea/#a42d37 and added #e4f5ee/#116b50; semantic status tags ok/wait/bad/blue. Original header 58px/sidebar 226px/rail 300px are historical initial geometry, NOT immutable requirements; later styles and task-specific space override. Retain visual hierarchy, typography, keyboard focus, semantic color with text, compact professional tables, selected row, inline details, candidate difference, conversation composer, evidence and risk states. Theme map to native DSH primitives before styling third-party components; scope CSS to DataOS, never override global DSH body/button/heading. Dark/light accessibility must be evaluated, not assumed. Do not copy all prototype CSS or mock handlers into production.
## REC-02 initial trace (each ID explicitly mapped; grouped rows share implementation evidence)
Legend: P partial technical evidence; M missing in current V5; R regression from V4 reference; all U unaccepted. Sources: V4 report sections 3–5, V4.2 functions listed below, confirmed decision digest in CODEX-HANDOFF.md. Actual V5 workspace.jsx/css/spec.mjs and native-registration/native-bodies. Each row identifies future observable test; do not treat trace as execution.
|ID|Required experience|V4.2 anchor|V5 disposition|Observable U check|
|---|---|---|---|---|
|D01|delegate/collaborate/review|myTasks,sendRail,csReview|R|same goal across 3 modes|
|D02|seven experience objects|views,fxComponents|R|object identity preserved|
|D03|personal/project/asset spaces|myTasks,views|R|return project/asset context|
|D04|multidimensional navigation|go,taskOpen|R|goal/event/explore entry|
|D05|cross-role continuous context|switchRole,journey,receipt|R|handoff shared facts|
|D06|12 interaction patterns|aiAction,decide,csApply,resolve|R|pattern coverage by journey|
|D07|six adaptive view templates|views,nativeSurface,cs|R|task chooses view not menu|
|D08|four AI scopes|threadKey,sendRail,csPropose|R|scope visible, no leakage|
|D09|async delegation/attention|taskRows,focusBanner|R|pending work not blocking|
|D10|artifact read/edit/diff/verify/reuse|csEdit,csReview,reuseKnowledge|P|same ref across actions|
|D11|evidence/risk/correction|evidence,reviewMCP,runTest|P|reject incorrect candidate|
|D12|component reuse|card,tag,table|P|native first, no duplicate shell|
|D13|stable/contextual/generated/embed|nativeSurface,syncExternalFrames|R|embed fallback and safe UI|
|D14|real journey/evaluation|uxTaskModal,exportUx|R|blind task + actual screenshots|
|D15|minimal business, proactive AI, BP owns|sendClarify,askBusiness,decide|R|no unnecessary questions|
|D16|business confirmation separate from contract|confirmBusiness,freeze|R|cannot freeze uncertain|
|D17|conversation/artifact linked|csPropose,csApply|R|focus exact field and diff|
|D18|role/task screen allocation|toggleRail,toggleImmersive|R|three viewport measures|
|D19|visual/journey gates|viewportFit,uxTasks|R|paired task and area evidence|
|D20|org collaboration|taskRows,completeFeasibility|R|parallel roles, no shifted work|
|D21|embedded multi-tab browser|newBrowser,browserHistory|R|two tools and resume|
|D22|bidirectional focus|requestFocus,acceptFocus|P|suggest vs active/dirty|
|D23|MCP/native/human review|proposeMCP,reviewMCP|R|proposal vs actual action|
|D24|familiar tools|nativeSurface|R|DW/Flink direct operation|
|D25|gradual autonomy|toggleFocusPolicy,reviewMCP|R|manual path without AI|
|D26|first-principles journey|uxTaskModal|M|why each action exists|
|D27|organization optimum|taskRows|M|role effort comparison|
|D28|12 losses|V4 report sections 4–6|M|measured loss vector|
|D29|role goals and contrarian review|V4 report section 6|M|role-specific counterexamples|
|D30|remove/merge/reuse|V4 report 3.5|P|no redundant steps|
|D31|blind tasks|uxTaskModal|M|no instructions to click path|
|D32|existing-tool baseline|nativeSurface|M|same task paired baseline|
|D33|screen/attention gates|viewportFit|R|EWR plus action visibility|
|D34|AI native not AI only|draftNative,saveNative|R|manual professional task|
|D35|principles over feature count|V4 report 1|M|tradeoff evidence|
|D36|work context first|threadKey,taskOpen|R|return to same work/selection|
|D37|separate nav/map/view/tabs|legacy render,personalTabs (needs change)|P|distinct hierarchy|
|D38|inline ordinary actions|csEdit|P|no tab for field edit|
|D39|phase guidance not forced|taskRows,steps|P|parallel/reuse/backtrack|
|D40|action copy and visual relations|csGraph,fxComponents|P|no redundant explanatory cards|
|D41|AI/editor/evidence/decision linked|csPropose,csReview|R|candidate scoped and evidenced|
|D42|restore context|personalTabs,selectBrowser|P|restore draft, focus, project|
|D43|experiment separate|uxTaskModal,fxCase|R|lab not production nav|
|D44|mature canvas|cs graph placeholder|P|real React Flow layout|
|D45|native ODCS/ODPS|cs contract fixture|P|pinned schema and refs|
|D46|one doc many task views|csTab|P|roundtrip all views|
|D47|standard/extension/runtime separated|cs state|P|no transient fields in native doc|
|D48|component evaluation|V5 PoC and CI|P|compare actual integration/UX/license|
|D49|DSH native reuse|nativeSurface mock|P|real DSH mount, no second runtime|
|D50|shared AI/component/object context|csSelect,requestFocus|P|same object/version throughout|
|D51|evolutionary prototype|V4.2 history|R|preserve justified design, replace internals|
Note: anchor names indicate candidate evidence locations, not proof that V4.2 fully satisfied these decisions. Later D36–51 were confirmed after V4.2; its legacy visit-history tabs are explicitly not required.
## REC-03–06 implementation sequencing
Recover source-derived tokens into scoped reusable design contract, align to native DSH theme/slots; actual component compatibility evaluation. Reconstruct role-aware product experience in a separate product entry rather than styling isolated fixture. One personal work entrance and project/asset spaces; five navigation perspectives; stable compact work map, not progress gate; inline views, only persistent professional tabs, 4–5 visible/overflow; role/task-adaptive AI panel and immersion. Preserve proven domain validators, native asset identities and evidence; connect real DSH and external tools. A03 authorization revocation must hide stale data. Existing technical tests stay. Complete 3 cases/36 role tasks and 12 losses per handoff, plus retain 15 historical task coverage. 
## U gate per UI batch (in addition to T AND A AND C)
1. Trace every changed D-id to source and actual component/test; record preserved, explicitly improved, or owner-approved deviation. Missing proof is UNACCEPTED. 2. Actual screenshot at 1366x768,1440x900,1920x1080 for relevant roles/states, same data/viewport when comparing; inspect hierarchy, clipping, focus/keyboard, state/contrast, panel collapse, effective task area. Screenshot existence or pixel match alone not enough. 3. Run prior journey regression and negative controls (dirty focus, wrong baseline, revoked access, embed failure, manual fallback), no dropped capability or fake AI. 4. Measure task success, steps, first useful action, wrong clicks/help/rework, interruption/area and organization costs; distinguish automation from human usability. No fixed invented weights; correctness/authority hard constraints. 5. Bind exact revision, commands/results, screenshots and discrepancy list; independent reviewer/human experience pending must remain explicit; no U PASS based on self-declared review. Stop product UI acceptance on unexplained regression; do not halt unrelated backend work. 
REC-01 source inspection complete, design-token implementation and DSH mapping pending; REC-02 initial 51-ID mapping complete, detailed code/test links and independent review pending; REC-03–06 not complete. Current V5 U = UNACCEPTED.
