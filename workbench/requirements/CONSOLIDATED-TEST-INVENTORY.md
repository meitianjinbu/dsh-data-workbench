# Consolidated test inventory — draft 2026-12-14

Derived from DELIVERY-STATE.json, not a replacement for V1.1. Organizational mapping only; original owners and statuses unchanged. All 53 IDs covered exactly once as primary mapping; cross-package tests may reference multiple IDs. No case is accepted by this inventory. Full clause, code, negative-control and executable test audit pending.

| Test package | Requirement | Original owner | Original expected | Recorded status |
|---|---|---|---|---|
| TP01 | G01 | R0 | Canonical specification available to every developer; exact bytes verified | WAIVED |
| TP01 | G02 | R0 | Native System, Typert, Agent/Tool/Session, stop/resume and launcher qualification | ACCEPTED |
| TP02 | DB01 | R1 | Local SQLite zero external database startup | UNACCEPTED |
| TP02 | DB02 | R1 | Both database initialization/migrations | UNACCEPTED |
| TP02 | DB04 | R1 | State/outbox rollback | UNACCEPTED |
| TP02 | DB05 | R1 | Idempotency | UNACCEPTED |
| TP02 | DB06 | R1 | CAS revision | UNACCEPTED |
| TP02 | DB07 | R1 | Tenant and service isolation | UNACCEPTED |
| TP02 | DB09 | R1 | Restart recovery | UNACCEPTED |
| TP02 | DB10 | R1 | Shared driver contract suite | UNACCEPTED |
| TP02 | DB11 | R1 | Migration history preserved | UNACCEPTED |
| TP02 | DB13 | R1 | Failure never success | UNACCEPTED |
| TP02 | G03 | R1 | One business authority; no process-local collaboration authority; both DB contracts | UNACCEPTED |
| TP02 | G05 | R1 | Trusted project/actor/delegation scope and explicit assignment | UNACCEPTED |
| TP03 | T01 | R1 | Natural language, no technical required fields | UNACCEPTED |
| TP03 | T02 | R2 | Chat and screenshot facts traceable to originals | UNACCEPTED |
| TP03 | DB03 | R1 | Original input and attachments | UNACCEPTED |
| TP04 | T03 | R2 | Reject inappropriate high-ranked source with evidence | UNACCEPTED |
| TP05 | T04 | R2 | Contract revisions, duplicate and cancelled states | UNACCEPTED |
| TP05 | T05 | R2 | CRM and finance identity distinction | UNACCEPTED |
| TP05 | T06 | R2 | Preserve legitimate negative reversal | UNACCEPTED |
| TP05 | T07 | R2 | Independent sample reveals incorrect grain | UNACCEPTED |
| TP05 | G07 | R2 | Typed professional tools and independent verification; candidates distinct from evidence | UNACCEPTED |
| TP06 | G06 | R2 | AI chooses investigation strategy; fixed keyword/search path is prototype only | UNACCEPTED |
| TP07 | T08 | R3 | Only indispensable business questions | UNACCEPTED |
| TP08 | T11 | R3 | Stale confirmation, duplicates, cross-tenant denial | UNACCEPTED |
| TP08 | T15 | R3 | Human wait, restart and bounded execution | UNACCEPTED |
| TP08 | DB12 | R3 | DSH session correlation/recovery | UNACCEPTED |
| TP08 | G08 | R3 | Durable human wait/decision, no implicit signature | UNACCEPTED |
| TP09 | T09 | R4 | Measurable freshness and failure tolerance | UNACCEPTED |
| TP09 | T10 | R4 | Reject delivery without evidence or authority | UNACCEPTED |
| TP09 | DB08 | R4 | Immutable baseline | UNACCEPTED |
| TP09 | G04 | R1 | Versioned schema enforcement, typed artifacts, stable error contract | UNACCEPTED |
| TP10 | T13 | R4 | Reuse without development | UNACCEPTED |
| TP10 | T16 | R4 | BI-only work package | UNACCEPTED |
| TP10 | T17 | R4 | Application-only work package | UNACCEPTED |
| TP10 | T18 | R4 | Data plus BI dependencies and packages | UNACCEPTED |
| TP10 | T19 | R4 | API protocol and verification | UNACCEPTED |
| TP10 | T20 | R4 | Push deduplication, retry, compensation | UNACCEPTED |
| TP10 | T21 | R4 | Temporary export without recurring review | UNACCEPTED |
| TP10 | T22 | R4 | Direct reuse, no development package | UNACCEPTED |
| TP10 | T23 | R4 | Shared metric consistency across components | UNACCEPTED |
| TP10 | G09 | R4 | Formal agreement, delivery dependencies and work packages | UNACCEPTED |
| TP11 | T12 | R5 | Cross-month counterexample invalidates only related dependencies | UNACCEPTED |
| TP11 | T14 | R5 | Requester leaves, organizational owner reviews | UNACCEPTED |
| TP11 | T24 | R5 | Wrong dashboard filter fails whole consumption | UNACCEPTED |
| TP11 | T25 | R5 | Upstream change invalidates locally | UNACCEPTED |
| TP11 | T26 | R5 | Indirect consumption is not inherently valueless | UNACCEPTED |
| TP11 | T27 | R5 | Responsibility review when requester leaves | UNACCEPTED |
| TP11 | DB14 | R5 | Idempotent event consumption | UNACCEPTED |
| TP11 | G10 | R5 | Independent consumption and localized invalidation | UNACCEPTED |
| TP12 | G11 | R1 | Accessible user operation path and business acceptance, measured proxy cost | UNACCEPTED |
| TP12 | G12 | R5 | Second structurally different case rejects renewal-specific overfit | UNACCEPTED |

Freeze requires full case specifications, independently derived expectations, actual code/test locators, missing coverage and owner confirmation. G01 archive-only waiver remains; G02 historical acceptance remains. P5 excluded. No new feature work during inventory.
