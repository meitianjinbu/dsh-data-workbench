# Owner-approved archive import exception

2026-12-10: owner explicitly directed that local upload/commit actions be skipped and that all repository submissions be performed by the assistant.

Exact binary archive import is deferred, not accepted. Canonical source SHA256: e35b64e033a561529d573e5af5212ed5a2af3e06aab29b6a0cf85a6dda6aa24b. Preserve source trace and original requirements. Do not claim G01 passed or fabricate archive availability. No local action is required from the owner.

This exception removes binary transfer as a business development blocker by owner direction; it does not waive independent conformance review, test evidence, or product acceptance. The narrow waiver gate was implemented at 1898aa21a8bc7280f05e301cc28d97bde6cdd300 and verified in CI 48480279304 (five jobs, 39 governance tests passed). Existing freeze remains pending non-waived release conditions. Do not mark R0 accepted solely on this exception.

Prior repository revision: 3b12cf191e1e4ed99762e69f6a8107df857d8170.
