# R0 runtime qualification — controlled fixture evidence

Status: runtime test scope complete; R0 remains FROZEN. This is an engineering evidence index, not independent acceptance or a product release.

Tested revision: `dc41953a0e5f3ef1f8d71fd04192060e7a67b7e7`
CI: https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48461269952
Shipped-profile job: 148861963852 (success, 7/7 tests); all five workflow jobs succeeded.
Source: apps/cli/tests/profiles/workbench-requirements.e2e.ts at the tested revision.

| Evidence | Scope | Result |
|---|---|---|
| Loader diagnostics | shipped headless composition | pass |
| Local fixture | SQLite across processes | pass |
| Agent tool roundtrip | native loop, deterministic mock provider | pass |
| Session resume | persisted history prefix and sequence | pass |
| Abrupt interruption | SIGKILL, interrupted turn, unknown tool outcome, resumed completion | pass |
| Public CLI | configuration and help | pass |
| Public CLI task | NDJSON terminal, tool, business result, session adoption, missing session and cwd mismatch rejection | pass |

CLI combined test: 11.028 s; suite: 33.33 s. These are CI fixture timings, not production performance measurements.

Limitations: source launcher rather than installed distribution; fixture identity and mock provider; no live enterprise connectors or real model quality claim. CLI rejection checks are broad rather than exact error-code checks. No requirement is marked accepted by this index. G02 formal acceptance still requires the prescribed independent review and evidence binding.

Remaining R0 blockers (updated 2026-12-10; G01 archive import explicitly waived by owner): normative clause-to-requirement-to-evidence mapping; independent architecture/conformance review; formal release gate. Do not extend runtime tests without a concrete missing requirement or regression. Do not start R1 while frozen.
