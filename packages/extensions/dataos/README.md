# DataOS native extension

DataOS registers its own Typert Remote, work entry, investigation and contract workspace contributions in the shipped DSH client. It relies on a trusted deployment composition for project and recipient authorization. It never grants business approval, data access or delivery authorization from a model tool or a browser view.

## Business questions

The same My Work entry opens the recipient-only question surface when the authenticated business capability is available. A business recipient sees current questions, demand title and project; no BP evidence, response history, DSH session identifier or internal reasoning. The answer action is bound to the displayed request ID, subject revision and hash. A confirmed minimal receipt means the domain transaction committed, not that an Agreement was approved or the Agent finished work. An unconfirmed outcome retries the same command and idempotency key. Refresh and authorization loss withdraw the old projection and draft.

The list is a bounded snapshot (50 items, with overflow); the Remote stream invalidates it on authorization or carrier loss. It does not subscribe to every domain event. Question and answer text is bounded at 8000 characters at the Remote boundary, without truncation. Professional-only work keeps the existing assigned-project and execution surfaces. A principal with both roles enters the business surface in this iteration; a deliberate multi-role context switch is not implemented.

## Trusted post-commit execution

The SQLite Host commits the question response and durable resume event before emitting a scoped internal wake. `installDataOSScopedExecution` is the deployment composition for the native DSH Agent/tool registry and session backend. A verified BP peer explicitly binds the actual live Agent and exact assigned demand with `bindAgent(agent, peer, demandId)`. Registration also recovers existing pending events. The wake contains only tenant/project/demand routing identifiers; the business request does not grant an execution identity or wait for AI completion. The receiver checks the exact live Agent, persists the native session marker and only then acknowledges the outbox. A closed, revoked, unavailable or failed Agent leaves work pending until an authorized binding or trusted retry. Delivery is bounded per wake; no periodic polling or separate Agent runtime is added.

## Known limitations

The embedded SQLite gateway supports the scoped pending question and answer receipt. The automatic routing composition requires deployment installation, real enterprise identity/connector policy, a live Agent grant and a durable DSH session backend; it does not restore a dead Agent or infer a grant from persisted data. Enterprise deployment and restart grant provisioning remain open. The PostgreSQL parity path, enterprise source connectors, and formal release gates remain separate. No bespoke conversation or Agent runtime is introduced.
