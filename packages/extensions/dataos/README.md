# DataOS native extension

DataOS registers its own Typert Remote, work entry, investigation and contract workspace contributions in the shipped DSH client. It relies on a trusted deployment composition for project and recipient authorization. It never grants business approval, data access or delivery authorization from a model tool or a browser view.

## Business questions

The same My Work entry opens the recipient-only question surface when the authenticated business capability is available. A business recipient sees current questions, demand title and project; no BP evidence, response history, DSH session identifier or internal reasoning. The answer action is bound to the displayed request ID, subject revision and hash. A confirmed minimal receipt means the domain transaction committed, not that an Agreement was approved or the Agent finished work. An unconfirmed outcome retries the same command and idempotency key. Refresh and authorization loss withdraw the old projection and draft.

The list is a bounded snapshot (50 items, with overflow); the Remote stream invalidates it on authorization or carrier loss. It does not subscribe to every domain event. Question and answer text is bounded at 8000 characters at the Remote boundary, without truncation. Professional-only work keeps the existing assigned-project and execution surfaces. A principal with both roles enters the business surface in this iteration; a deliberate multi-role context switch is not implemented.

## Trusted post-commit execution

The SQLite Host commits the question response and durable resume event before emitting a scoped internal wake. `installDataOSScopedExecution` is the deployment composition for the native DSH Agent/tool registry and session backend. A verified BP peer explicitly binds the actual live Agent and exact assigned demand with `bindAgent(agent, peer, demandId)`. Registration also recovers existing pending events. The wake contains only tenant/project/demand routing identifiers; the business request does not grant an execution identity or wait for AI completion. The receiver checks the exact live Agent, persists the native session marker and only then acknowledges the outbox. A closed, revoked, unavailable or failed Agent leaves work pending until an authorized binding or trusted retry. Delivery is bounded per wake; no periodic polling or separate Agent runtime is added.

## Managed runtime plugin

`createDataOSRuntimePlugin` mounts the SQLite Host, native Typert Remote, scoped DSH analysis tools and post-commit recovery as one Cordis plugin. Programmatic deployment options supply an ACL-enforcing source connector and an Agent authorization policy. The policy receives the actual live Agent and native lifecycle source (startup, resume, clear, compact, or trusted refresh). It must return an explicit, expiring BP delegation for exactly one project/demand plus a policy revocation signal, or deny the grant. The persisted domain-to-session binding is checked separately and cannot create authorization.

The delegated execution peer is Host-owned and independent of the BP browser connection; its lease ends with policy withdrawal, expiry, Agent disposal, replacement or plugin shutdown. For an already-live Agent, the deployment can call the trusted `dataosRuntime.refreshAgent(agent)` after verifying the assignment. New Agent lifecycle events invoke policy again; binding, not recovery completion, is awaited during native Agent creation. Neither the Remote nor model tools expose grant creation. Missing or failed policy prevents a managed binding; durable unacknowledged resume events remain pending.

## Explicit cold restoration

A deployment with an independent `authorizeRestore` policy may invoke the trusted `dataosRuntime.restoreDemand(demandId)` entry after a process restart or a verified dispatch. The preflight must return an active single-project BP delegation for that demand. Only then may the Host resolve its persisted domain-to-session binding and open the native DSH session. The DSH publication listener requires a second policy decision for the exact resumed Agent and matches tenant, actor, project and demand against preflight; a denial rolls back publication before queued work can run. Both policy revocation signals and the shorter grant expiry govern execution. The returned native handle owns teardown; the returned initial recovery promise reports outbox delivery independently. A live session is not replaced. An absent policy, missing binding or denied preflight never opens a native session.

No workflow scans tenant sessions or confers authority from an outbox event, a model argument, or a prior Session. The deployment selects the demand and supplies cooperative, cancelable policies. Once authorized, native registration recovers persisted events using the existing idempotent session marker and acknowledgment path.

## Professional execution snapshot

The assigned BP's exact-demand investigation (My Work and native session panel) now projects two independent facts: the bound, freshly verified native Agent's actual idle/running status (or no active grant / unavailable), and the existence of a durable pending resume event. The Host-only composition can read the durable SQLite queue without a runtime grant inspector. A missing inspector is unavailable, not idle. A valid grant requires the same assigned actor, tenant, project, demand, session and live Agent, with revocation checked again after resolution. Only one queued event is queried, and event payloads, identifiers and delegated credentials never enter the view. A revision/assignment change withdraws the complete snapshot. A bound session need not be locally visible to inspect the assigned demand; resuming a local native session remains separately gated.

The execution facts are refresh-time observations, not a live subscription or completion proof. Refresh reads the trusted Host again. No client-side retry, restore, or grant capability is introduced. Business recipients continue to receive only their scoped question and receipt.

## Known limitations

The embedded SQLite gateway supports the scoped pending question and answer receipt. Managed runtime installation requires real enterprise identity/delegation and connector policies, an actual live Agent and a durable DSH session backend. The runtime requests a fresh policy decision on native Agent creation/resume; the optional explicit cold restoration path also requires preflight authorization. It does not discover or autonomously restore arbitrary sessions. Enterprise policy implementation and deployment startup scheduling remain open. The PostgreSQL parity path, enterprise source connectors, and formal release gates remain separate. No bespoke conversation or Agent runtime is introduced.
