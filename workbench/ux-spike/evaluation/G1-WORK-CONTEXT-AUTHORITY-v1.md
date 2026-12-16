# G1-C / G1-E — Work context and authority contract (candidate)
Date 2026-12-16. Source baseline acccb92feea23fd29033c4d7d0dc499babb0cd2e; test-only change f9a4f37c749390b551830b2ef5a66f39c4b96776. Scope spike/dataos-v5-component-smoke; no backend branch changes. Not frozen UXC replacement or G1/U acceptance.

## 1. Ownership and lifetime
| Layer | Authoritative source | Lifetime / constraint |
|---|---|---|
| Native transport | packages/host/webserver/src/index.ts; packages/host/authentication-token/src/login-peers.ts | HTTP admission vs upgrade; verified token login Peer may be disposed when carriers/requests/upgrades end, then recreated. Never assume page Peer == mux Peer. |
| Enterprise authorization | workbench/requirements/src/dataos-authority.ts, dataos-host-plugin.ts | trusted deployment binds exact live Peer to authenticatedPrincipal, expiry; opaque lease context, revocation and generation abort. Native owner kind is not a project grant. No Remote bind method. |
| Business Work | packages/extensions/dataos/src/types.ts AssignedWork / WorkListFrame | demandId, projectId, title, status, revision, optional sessionId. Gateway determines assignment/visibility; do not synthesize a second Work or make Session a project. |
| Asset and baseline | PortRequest, CandidateRequest, SaveCandidateRequest | exact domain/id/version/contentHash, releaseHash, portId, demandId, baseHash, expectedRevision and command/idempotency identity; candidate authorized:false. |
| Execution | native DSH Session, pending interaction and status | separate execution facts; exact work/session check; single native settlement. |
| Presentation | WorkScope.tsx, authorized-work-stream.ts; native DockKit/Browser | authorized projection; client work context, pane, view and dirty state are not policy. Discard on scope/carrier/lease loss; no fallback sample project. |

Source: authentication-token creates an owner-kind Peer per admitted fingerprint; release disposes idle Peer. Index injection sees a page Peer (possibly short-lived); upgrade receives admitted Peer. The previous E2E bound the first index injection only and merely observed mux. Run 49748173865 showed pagePeerLive=false, muxPeerLive=true, samePeer=false, leaseAvailable=false. Thus the test grant was attached to the wrong lifetime. This confirms fixture binding defect, not enterprise SSO implementation. Production identity resolver remains deployment-owned and unavailable for real enterprise testing.

## 2. Test-first repair scope
Test-only f9a4f37 updates apps/web/tests/dataos-project-work.e2e.ts: negative independent authenticated browser without fixture marker; isolated browser context gets random HttpOnly marker; only exact admitted mux Peer with exact unique test marker may bind BP fixture principal, within fixed expiry; peer abort removes tracked binding; revoke marks fixture closed and disposes all tracked bindings; no regrant after revoke. Existing exact roster, candidate recovery, dirty protection, multi-viewport relation, revocation and console assertions remain. Marker is synthetic test credential only, not production proof; never implement identity by arbitrary browser-provided roles, owner default, cookie marker or copied page grants in production. CI result must be independently read; no PASS claimed here. If test fails inspect actual reason before changing assertion.

## 3. Logical interaction contract (reuse existing DTOs)
No new runtime service, store or Remote DTO proposed. Compose an authorized Work projection and exact subject/version with native Session and workspace location; authority must be derived from invocation/Host, never serialized as editable client principal. A UI intent carries exact demand/project/subject/version as relevant, operation, expectedRevision and idempotency when supported. Actor and grants are resolved server-side; projection only displays affordances. Subject identity and draft identity separate. User-facing labels are role-aware, not raw transport identifiers. Read and write checks independent. Do not invent missing role permissions.
| Event | Required behavior | Reject / recovery |
|---|---|---|
| enter My Work | one actionable feed derived from assigned/authorized Work and native status, stable global navigation | unavailable not empty; no hardcoded project or invented assignment |
| select/resume | exact work/session projection rechecked before resume | mismatch/revocation denies; no default |
| open contract/graph | exact demand, version/hash, port, authorized frame | missing or invalid hash clears; show unavailable |
| AI Focus | suggest location; activate only according to explicit policy with matching scope | dirty defer, inaccessible route explicit, no silent switch or write |
| external native workspace | resolve allowlisted authorized target by task+object; preserve native history and manual path | SSO/CSP/unsupported deep link explicit; MCP receipt independent |
| save candidate | compare expected revision and content hash, record candidate receipt | conflict recover/review; no approval or release by validation |
| answer pending | match actual answerable native request/session and current authorized work | stale/other session rejected; no duplicate answer path |
| carrier loss | abort/withdraw projection, recover only fresh authorized native stream | deny/malformed terminal; do not keep stale content |
| scope/permission change | invalidate prior reads and pending actions; clear sensitive cache and drafts from view; recheck server | never auto-rebind production grants; no sensitive localStorage |
| proof change | exact baseline, implementation, oracle evidence versions; invalidate affected proof | unknown/failed/stale cannot pass; unrelated proof retained |

## 4. Source-aligned negative test requirements
W01 native valid exact project roster (existing E2E), W02 second admitted browser without grant denied (added), W03 lease revoke clears contract (existing; retained), W04 old/expired Peer cannot authenticate (authority unit evidence needs current read), W05 reconnect exact verified enterprise principal reauthorized by trusted deployment only (not tested by fixture), W06 cross-tenant/project/demand/session rejected, W07 dirty focus retains editor and context (existing E2E), W08 wrong baseline/hash/optimistic revision cannot save, W09 no regrant after revocation, W10 independent business and runtime state, W11 cache lifecycle and out-of-order response under generation change, W12 unknown external capabilities explicit. W01–W03/W07 require actual Web run; W04–W12 need source-to-test audit and applicable independent assertions. No claim of all executable tests or all passes.

## 5. Alignment and open boundary
D03/05/09/11/21–24/36/42/50/52–54; AR02–09; PR01–04; frozen P03/D01–06/A12/G04/G06. Human sees actionable work, decision-ready evidence, familiar tools; AI sees precise object/version/scope and constrained outcome; methods remain free. Keep original 36 tasks, 53 formal obligations, T/A/C/U, three UI cases, 12 losses, no new runtime or duplicated decision service. No merge/rebase SQLite branch. Remaining: exact UXC historical mapping, complete component contracts, independent oracle and external benchmark, production identity integration, G1 gates and actual screenshot evidence. Do not start broad UI rewrite before G1 decision.
