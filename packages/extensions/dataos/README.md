# DataOS native extension

DataOS registers its own Typert Remote, work entry, investigation and contract workspace contributions in the shipped DSH client. It relies on a trusted deployment composition for project and recipient authorization. It never grants business approval, data access or delivery authorization from a model tool or a browser view.

## Business questions

The same My Work entry opens the recipient-only question surface when the authenticated business capability is available. A business recipient sees current questions, demand title and project; no BP evidence, response history, DSH session identifier or internal reasoning. The answer action is bound to the displayed request ID, subject revision and hash. A confirmed minimal receipt means the domain transaction committed, not that an Agreement was approved or the Agent finished work. An unconfirmed outcome retries the same command and idempotency key. Refresh and authorization loss withdraw the old projection and draft.

The list is a bounded snapshot (50 items, with overflow); the Remote stream invalidates it on authorization or carrier loss. It does not subscribe to every domain event. Question and answer text is bounded at 8000 characters at the Remote boundary, without truncation. Professional-only work keeps the existing assigned-project and execution surfaces. A principal with both roles enters the business surface in this iteration; a deliberate multi-role context switch is not implemented.

## Known limitations

The embedded SQLite gateway supports the scoped pending question and answer receipt. The durable answer event can be recovered by the existing DSH native receiver, but production automatic routing and enterprise identity configuration are deployment work, not implied by the answer action. The PostgreSQL parity path, enterprise source connectors, and formal release gates remain separate. No bespoke conversation or Agent runtime is introduced.
