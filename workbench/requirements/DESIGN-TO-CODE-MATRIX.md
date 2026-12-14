# V1.1 设计 ↔ 代码 ↔ 测试追踪矩阵

本矩阵以 ChatGPT Space 原始 `requirement-spec-v11.zip` 中的 `implementation.md`、`domain.schema.json` 为约束，以用户确认的“业务—AI—数据 BP 三方协作、业务首次提供尽量多的信息、AI 必须使用历史需求/资产/血缘/经验风险”作为新增实现目标。**没有具体企业 API 或真实数据时不得把 fixture 检索说成生产能力。**

| 设计约束 | 已提交的实现 | 测试与状态 | 不得跳过的缺口 |
| --- | --- | --- | --- |
| T01 业务自然语言直接启动，不要求技术字段 | `src/commands.mjs`；`src/analysis.mjs` 接收丰富 message、sourceRefs、attachments | `tests/commands.test.mjs`、`tests/analysis.test.mjs` | PostgreSQL optional InitialIntake artifact and SQLite v2 immutable intake exist; full SourceMaterial + BusinessIntent mapping and attachment content verification remain open |
| T02 引用聊天/截图/文档来源 | `analysis.mjs` 保留原文、版本与 locator；产出证据引用 | T02 fixture 用例；无 OCR/真实文件内容处理 | 接入多模态加工模块、附件权限、内容哈希及逐段引用 |
| 历史需求相似性与有效版本 | `createAnalysisSession({connector})` 的 HISTORY 检索；拒绝 stale/unauthorized | 历史需求 fixture、来源版本断言 | 接入实际历史需求服务、按租户权限过滤、合同有效状态与版本算法 |
| 数据资产/指标/语义检索 | ASSET 检索，来源/状态/权限/版本检查 | T03 高分但废弃资产拒绝；缺失资产阻塞 | 资产平台、BI Semantic Layer / Ontology 的真实 API；字段/粒度/指标实体结构化解析 |
| 数据血缘/影响范围 | LINEAGE 检索并提供来源，缺少血缘阻塞 | 无血缘源的失败场景 | Flink、Fluss、DataWorks、BI 的实际 lineage adapter 与影响传播 |
| 工程经验风险 | EXPERIENCE 检索（只接受 ACTIVE/VERIFIED）；初步合同版本、统计粒度/去重风险候选 | 经验 fixture 与 BP 归属测试 | 可版本化工程规则库、规则适用性评估、真实数据 profile/试算独立验证；不能把正则候选当专业结论 |
| 必问业务问题最少化 | 风险按 BUSINESS / DATA_BP 分流；业务只确认业务口径，BP 审核粒度和资产 | T08 1 个聚合业务请求、1 个 BP 审查请求 | 自适应问题选择、可回答性/信息增益排序、历史已确认结论的复用 |
| AI、业务、BP 三方协作 | `analysis.mjs` 生成 Issue / CollaborationRequest；`respond()` 基于版本+哈希匹配角色，记录 requested/responded 事件 | 正常/越权/过期/重复答复；所有请求完成则进入待正式决策阶段 | 请求/回复状态尚是进程内 Map；需要持久化、通知渠道、等待/恢复、BP 身份绑定、明确业务和 BP 最终确认权 |
| DSH 原生扩展，不自建 Agent Loop | `analysis-tool.ts` 用 DSH `defineTool` 和 `ctx.tools.register`，主机传入 source connector + trusted principal resolver | `apps/cli/tests/workbench-analysis.spec.ts` DSH 原生服务集成测试 | 真实部署的可信 gateway、Profile 注册、权限服务、工作任务恢复 |
| 鉴权独立于 AI | model tool 不接收 Principal；凭可信 host 的 `resolvePrincipal`；拒绝权限不明来源 | 模型参数试图伪造身份、缺少身份的拒绝测试 | **生产级统一权限网关/DB 受限账号尚未接入**。不允许用客户端自填角色或 GUC 冒充鉴权 |
| 可信度与证据判定 | 来源拥有 access/status/revision/locator；明确标记 RETRIEVED_NOT_VERIFIED | 不可访问对象不出现在响应；缺证据阻塞 | 来源签名、过期时间、血缘版本一致性、主动专业工具校验，需避免高分错表 |
| 权威提交/验收 | `db/002_command_api.sql` 仅 pre-baseline 命令；模型端输出始终非权威 | PostgreSQL 事务/并发/重连；正式门禁拒绝 | Agreement 版本绑定、真实人工签署、独立组件与最终消费验收、T01–T27 端到端 |

## 状态门禁

1. **设计对齐**：本文件明确指出每项设计的代码、测试与残余缺口；无代码不得声称实现。
2. **专业检索**：当前只有**接口与合成 fixture**。还没有连接真实企业历史需求/资产/血缘/经验库。任何 demo 都必须显式显示“检索未连接”或“证据待验证”，不得凭模型常识编造。
3. **协作**：当前的状态机仍为测试内存版，不能把聊天回复自动升级为正式业务批准。需要 PostgreSQL collaboration_request / decision / source_material 持久化、可信身份、等待恢复。
4. **质量**：新增用例须在真实 GitHub CI 跑通，并与原生 DSH 工具/真实 Profile/数据库测试同版本验证。专业风险正确性必须使用独立样本和真实工具验证，而不是模型自评分。
5. **最终验收**：只有真实业务入口、跨系统证据、业务/BP 正式协作、数据契约、组件交接、整体验收、反例反馈均通过，才允许 V1.1 完整验收；本轮代码并未达到。


## 2026-12-09 durable collaboration + trusted-host boundary

| 设计要求 | 新增代码 | 测试证据 | 仍然缺失 |
| --- | --- | --- | --- |
| D11 CollaborationRequest 在人工等待与新连接后可恢复 | `db/003_collaboration_api.sql`：Analysis 不可变修订、Issue 绑定、按业务/BP 分配、待答状态、版本/哈希/身份绑定和事务 Outbox | `db/tests/collaboration_api.sql`，PostgreSQL 16 实测新连接恢复及两类答复 | DSH Goals/Jobs 的真实中断恢复和跨服务业务通知 |
| 普通答复不自动获得签约权限 | `answer_collaboration()` 只保存 ANSWERED + 事件，永不调用 Agreement baseline | 过期、越权、跨租户、幂等及非自动签约断言 | D08 Decision、D12 Agreement 的正式授权与签署服务 |
| 模型参数不可伪造租户/角色 | `src/review-gateway.mjs`：宿主 authenticate、按事务调用 set_config、参数化命令、受限固定 SQL 接口 | `tests/review-gateway.test.mjs` 共 6 个测试（包含伪造参数、缺少身份、角色冲突、DB 错误传播） | 尚无部署的企业权限网关、真实 Postgres 驱动及可信宿主上下文连接；这些测试为注入式模拟，不是生产身份认证 |
| 数据库版本与协作状态可追溯 | Analysis artifact_revision、collaboration_request、command_receipt、outbox_event | PostgreSQL 回连重放、事件唯一性、非法动作拒绝 | 把 `analysis.mjs` 的运行期会话映射到持久化审查命令，以及生产级多角色任务交接 |

验证基线：`2edfc46c18b1c57ac00cd56f3db950750d768c78`，GitHub Actions https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48284786136，**46/46 Node 测试通过，4/4 CI 作业成功**。这证明了数据库恢复与独立应用边界的技术子链路，不等于业务到最终消费验收的端到端通过。用户要求的闭环仍须接入真实专业检索与企业身份网关后完成。


## 2026-12-09 SQLite prebaseline GREEN and runtime baseline

- DSH source baseline: version 0.2.3-alpha.4 in repository; existing SQLite backend exposes KV only and domain open loads all records. Requirement relational storage remains isolated; no DSH Core changes.
- CI baseline `f9fdfe1c277e972658e3d5cde2a9c0d1c37235bf`: https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48308011108, 49/49 Node tests and 4/4 jobs passed, actual Node v24.22.3.
- `src/sqlite-commands.mjs` and `tests/sqlite-commands.test.mjs`: file reopen, replay, stale revision, tenant and actor isolation, formal gate rejection, injected outbox write failure with rollback. These are prebaseline command slices, not full DB01–DB14 acceptance or PostgreSQL parity.
- Existing PostgreSQL submit_demand has optional InitialIntake JSON artifact; verify gateway wiring and SourceMaterial/BusinessIntent mapping rather than reimplementing blindly.
- Remaining: complete intake persistence, migrations beyond v1, direct FK negative tests, shared cross-driver contract tests, durable collaboration and DSH host integration. No M1 product acceptance yet.
- Development runtime: Node 24.22.3 verified in CI; root engines unchanged; pnpm pinned by root packageManager. Use this version for reproducible development. Do not downgrade DSH for a mismatched local container.
- Concurrent changes: reread HEAD before edits, pin source SHA, reject stale base and reconcile before retry; no force push. A paused scheduler is not a distributed lock.

## 2026-12-09 I03.3 Loop 04 evidence checkpoint — VERIFYING

Tested SHA: `0c0bd8f85012d16545d3f1272ae5186ffb541c25`. GREEN CI https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48317305934 — 58/58 domain tests, 7/7 native tests, 4/4 workflow jobs.

| Scoped behavior | Evidence |
|---|---|
| SQLite v2 immutable original intake, restart, atomic rollback | CI 48309676976 (53/53 domain, 4/4 jobs); tests/sqlite-commands.test.mjs |
| Trusted SQLite gateway | CI 48310375482 (55/55 domain, 4/4 jobs); tests/sqlite-gateway.test.mjs |
| Native persisted input, no model override, same/cross-tenant rejection | apps/cli/tests/workbench-analysis.spec.ts; CI 48313158358, 5/5 native |
| Input byte budget | RED 48312716916 expected false to be true; GREEN 48313158358 |
| Cancellation propagation | RED 48314680621 three missing expected rejections; GREEN 48315090377 58/58 domain |
| DSH structured ABORTED | RED 48316080303 missing error.info; GREEN 48316387967 6/6 native |
| Native cooperative deadline and controlled connector cleanup | RED 48316826006 ABORTED instead of TOOL_TIMEOUT; GREEN 48317305934 7/7 native |

Architecture basis at tested SHA: docs/architecture.md, docs/cookbook/adding-a-tool.md, packages/core/tools/README.md, packages/guard/timeout-policy/src/index.ts, packages/bundle/base/cordis.patch.yml, packages/jobs/jobs/README.md, packages/storage/storage-sqlite/src/unit.ts. No core changes; default analysis deadline 30000ms, host override 1–300000ms, provisional engineering defaults not measured enterprise SLA.

Open for current review: host budget characterization tests pending CI; actor-specific connector ACL context (tenant alone is insufficient); asynchronous intake loader cancellation contract; final review and evidence. Real connector qualification, production identity/assignment, full durable collaboration, profile assembly, DB parity and M1 remain unaccepted. Existing test connectors are synthetic. No claim of independent reviewer or real enterprise integration. Prior test-only runs 48309576122 and 48310307537 were cancelled, not valid RED evidence.

## 2026-12-09 I03.3 Loop 04 scoped engineering acceptance

Tested immutable SHA: `65341a7991dee00a5c686c77c2ed01fed08c16c5`; CI https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/48319987165 — 58/58 domain, 11/11 native, all 4 jobs succeeded. Host budget characterization at 84bf87938790c6ab8db62118cfb0802b03739ecd, CI 48318361408 (9/9 native, all 4 jobs). Actor snapshot and loader signal: RED 48319676479 (five null principals; missing loader signal), GREEN 48319987165. Tests: apps/cli/tests/workbench-analysis.spec.ts; tests/analysis.test.mjs; tests/sqlite-gateway.test.mjs.

Original requirement-spec-v11.zip reopened and checked: archive SHA-256 e35b64e033a561529d573e5af5212ed5a2af3e06aab29b6a0cf85a6dda6aa24b. implementation.md requires trusted authentication, authorized source access, candidate-only tools, domain-authoritative commits, bounded operations and native DSH lifecycle. domain.schema.json and transitions.json remain the authority for future durable domain implementation. Analysis review stage strings are provisional projections, not replacements for Demand transitions.

| Gate | Scoped outcome |
|---|---|
| G-A | PASS: native Tools and Timeout Policy, immutable trusted principal snapshot, isolated relational business state; no DSH core modifications. |
| G-F | PASS: authorized persisted intake by demand ID, no model replacement, five controlled source calls; no authoritative signature. |
| G-Q | PASS: observed RED/GREEN and full workflow regression as above. |
| G-R | PASS for controlled adapters: cancellation, timeout, cleanup-before-return, bounded input, cross-tenant and same-tenant demand access. Real adapter cleanup/ACL remains unqualified. |
| G-V | PASS for fixture-based persisted analysis entry only; not M1 or end-to-end requirement delivery. |
| G-E | PASS for source re-review and independent CI evidence, not independent human reviewer sign-off. |

Scoped I03.3 persisted analysis adapter engineering status: ACCEPTED. This closes the specific interface unit only. Independent human review has not occurred. Production integration remains BLOCKED on actual enterprise identity and connector services. No P0/P1/M1 overall acceptance, no DB parity claim. The optional model-provided intake mode is legacy diagnostics only; never mount that mode as the authoritative product entry. Connector must honor cancellation and settle after cleanup; arbitrary noncooperative dependencies cannot be forcibly stopped by DSH timeout policy. Connector exceptions during cancellation currently classify as cancellation; real adapters must preserve cleanup failure diagnostics through their operational boundary. No claim of verified cleanup-failure handling for real services.

Next dependent unit: I03.4 Profile composition (TODO). Use shipped DSH launcher/patch, Cordis effects for store disposal, explicit local fixture identity boundary, no shared fixed-identity web exposure. Current plugin.ts and cordis.patch.template.yml mount diagnostics only. Verify actual startup, submit -> persistent intake -> analysis -> reopen through a local trusted entry. No new scheduler, no domain state in DSH session, no production claims from fixture data. Keep full SourceMaterial/BusinessIntent mapping, shared database contracts, durable collaboration, independent verification and formal handoff gates open according to P0–P4 plan.


## I06–I07 incremental evidence review (2026-12-14)

Baseline: 3e72373cf38eac14a56ec68e7a06c43386841962; diagnostic workflow 49190078439 succeeded. This is not T/A/C acceptance and does not change DELIVERY-STATE.json.

| Original requirement | Implementation / evidence | Remaining acceptance gap |
|---|---|---|
| T03 | Existing asset rejection path in matrix | Native investigation must demonstrate rejection of inappropriate high-ranked source, not merely fixture filtering |
| T04 | fixture-data-profile.mjs; native mock investigation trial of latest active contracts | Independent scenario-level evidence for duplicate and cancelled revisions |
| T05 | fixture identity uniqueness verifier | Native adaptive handling of ambiguous and missing identity mappings |
| T06 | Signed adjustment profile/trials and independent fixed FAIL fixture; fixture-data-profile.test.mjs | Native investigation preserves linked reversal and discloses unresolved negative; synthetic rules are not general financial semantics |
| T07 | Native mock verification FAIL followed by candidate trial | Independent counterexample and successful corrected verification, not candidate count alone |
| T08 | Native mock investigation persists one collaboration request | Explicit-scope negative control with no redundant question; independent assessment of necessity |
| G06 | professional-skill.ts and native Agent Loop | Scripted mock sequence does not establish autonomous strategy selection |
| G07 | Host-owned profile/trial/verifier tools; synthetic trial explicitly unauthorized | Independent verification provenance and corrected result; no candidate promoted to accepted evidence |

Evaluation support: investigation-evaluation-v1.json, investigation-evaluator.mjs, investigation-cli-trace.mjs, investigation-observations.mjs, investigation-evaluation-run.mjs. Native integration currently verifies INCOMPLETE when independent review is absent. Synthetic composition PASS is not a real-model or product acceptance result. Real-world P5 evaluation remains outside P0–P4.

Next engineering priority: explicit-scope and counterexample native scenarios, then reconcile evidence against R1/R2 prerequisites and separate T/A/C gates. T08 remains assigned to R3; preparing its test does not authorize R3 acceptance. No new runtime, scheduler, or evaluation service required.
