# Consolidated source audit — initial tranche

Source inspection only; test declarations are not execution or acceptance evidence. Blob SHA identifies inspected content. Full repository enumeration failed; this is a partial audit.

## workbench/requirements/tests/sqlite-commands.test.mjs
Blob: ca628ea89257941653a089a04de34a6af468395b

- L16: test('DB01/05/09 file SQLite persists demand, receipt and outbox across reopen', () => {
- L33: test('DB06/07 stale revisions and cross tenant access fail without mutation', () => {
- L47: test('DB04/13 actual database write failure rolls back demand and receipt', () => {
- L67: test('DB03 intake is persisted separately, unchanged after restart, and protected by identity', () => {
- L86: test('DB03/04/08 immutable intake has tenant FK and rolls back with the demand', () => {
- L106: test('DB11 upgrade v1 database preserves original demand, receipt and event', () => {
- L128: test('DB03 malformed intake is rejected without partial creation', () => {
- L137: test('DB11 upgrade v2 preserves intake and adds review tables',()=>{
- L159: test('intent drafts are immutable versioned candidates linked to original intake',()=>{
- L179: test('issue drafts bind current intent and preserve stale history across restart',()=>{
- L201: test('trusted verification persists negative evidence without resolving issue; stale result rejected',async()=>{
- L224: test('issue collaboration rejects missing and duplicate issues and stale answers',()=>{
- L241: test('state projection binds current intent and hides professional investigation from business',()=>{
- L257: test('issue transition uses revision and whitelist and fails closed on formal resolution',()=>{
- L276: test('issue collaboration waits durably and valid answer resumes investigation without resolving',()=>{
- L297: test('host session binding survives restart and rejects replacement and revoked scope',()=>{
- L313: test('resume events remain pending across restart until host acknowledgement',()=>{
- L346: test('resolution preflight is scoped, read-only and never promotes generic PASS to authorization',async()=>{
- L421: test('agreement draft binds current intent and derives only actual work',()=>{
- L528: test('DB11 unsupported future schema fails closed without changing stored data', () => {
- L553: test('DB04/11/13 failed multi-step migration rolls back schema and preserves original intake', () => {
- L584: test('T07 rule evidence survives reopen without overwriting negative evidence or resolving issue',async()=>{

## workbench/requirements/tests/fixture-data-profile.test.mjs
Blob: 3508f2d20d896d6b2659abbb154603900207a6d0

- L6: test('contract profile distinguishes physical rows from latest contract state',()=>{
- L9: test('profile rejects stale sources, unauthorized actors and cancellation',()=>{
- L16: test('identity profile exposes missing and ambiguous matches without silently selecting one',async()=>{
- L24: test('trial distinguishes raw rows, latest active contracts and unique active accounts',async()=>{
- L36: test('T06 signed adjustment trials preserve linked reversal and expose unresolved negative',async()=>{

## workbench/requirements/tests/fixture-verifier.test.mjs
Blob: 39c389161a04f0b26e3d38d27269710082f9979b

- L8: test('fixture oracle rejects optimistic model claim and produces negative evidence',async()=>{
- L15: test('fixture oracle fails closed on stale, unknown, forged locator and unauthorized source',async()=>{
- L22: test('finance adjustment oracle rejects premature classification despite model PASS',async()=>{
- L33: test('T07 corrected rule must be independently verified and bound to evidence',async()=>{

## workbench/requirements/tests/investigation-evaluation-run.test.mjs
Blob: fa99116d0717b05996cb6512d0188865cc770546

- L7: test('composition requires independent review and never grants release',()=>{
- L14: test('missing measured usage cannot be replaced by caller metadata',()=>{
- L18: test('wrong independent observation fails and mismatched session is rejected',()=>{

## apps/cli/tests/profiles/workbench-requirements.e2e.ts
Blob: 22f57975d1441f8c089b0133fea4c033b10abc40

- L17: it('loads the native plugin through the real headless Loader and rejects empty plans', async () => {
- L55: it('submits natural language, analyzes persisted intake, and reopens across processes',async()=>{
- L82: it('drives a persisted requirement through the actual Agent Loop and consumes its tool result',async()=>{
- L114: it('resumes the same native Agent session and persisted demand in a second process',async()=>{
- L144: it('repairs an interrupted native turn after abrupt process termination',async()=>{
- L171: it('boots the public CLI headless help with the Workbench overlay',async()=>{
- L187: it('executes a persisted Workbench demand through the public headless CLI',async()=>{
- L232: it('switches local business and BP shipped profiles across processes on one database',async()=>{
- L247: it('runs a BP draft workflow through the native Agent Loop with deterministic transport',async()=>{
- L267: it('delivers a business answer from a separate shipped profile to the live BP agent',async()=>{
- L304: it('recovers a collaboration answer after the original BP process has exited',async()=>{
- L326: it('persists a model-issued business question based on retrieved conflicting semantics',async()=>{

## workbench/requirements/db/tests/collaboration_api.sql
Blob: 0d03501474065cd2118918f32efbf8a1107b332a

- L8: SELECT workbench.submit_demand('d1','Need recurring renewal KPI with BI and agents', 'p1', 'create-1','create-key',
- L13: SELECT workbench.advance_demand('d1','ANALYZING',1,'start-1','start-key');
- L21: SELECT workbench.open_analysis_review(
- L51: SELECT * INTO r FROM workbench.collaboration_request
- L82: SELECT * INTO r FROM workbench.collaboration_request
- L91: SELECT * INTO r FROM workbench.collaboration_request
- L112: SELECT 'P1_COLLABORATION_RESTART_PASS' AS result;

## Open gaps
- DB10: shared SQLite/PostgreSQL behavioral contract not established by these sources.
- T07: rule-bound SQLite evidence tests do not establish PostgreSQL parity or original schema conformance.
- T08: explicit-scope mock branch is unfinished; customer-grain verifier and executable scenario pending.
- G06: scripted mock cannot establish real-model dynamic investigation.
- Full clause-level and remaining delivery/feedback audit pending. No status changes.
