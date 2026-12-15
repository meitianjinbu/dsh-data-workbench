# DataOS 产品体验评测基线 v1.0（用户认可，2026-12-15）

## 1. 基线性质与证据边界
本文件冻结用户认可的前两轮产品偏离度/领先性评审及 Experience Evaluation Harness 设计方向。它是后续设计开发与复核的正式输入，不是产品验收通过、真人研究或独立多 Agent 实测。原评分是同一助手模拟不同专家与角色视角的诊断性初评，五级序数判断，不是完成百分比、客观测量或统计平均。不得事后修改原评分来美化进度。新证据、新评分及用户批准的意图变化另建版本/复核记录。
产品评审依据：UX-D01–D51、UX-RECOVERY-BASELINE.md、CODEX-HANDOFF.md、V4.2 恢复版及当前源码。实际评审未逐张复查最新 CI 截图，未进行真实用户对照或独立 Agent 盲测。已知真实联合构建基线 9ceee15ed4ea72559937947c5e2eae1bd8faf1c9，CI 49523301995，15/15 领域、9/9 浏览器（模拟业务）；截图产物 https://github.com/meitianjinbu/dsh-data-workbench/actions/runs/49523301995/artifacts/16870965402。后续资源防护提交 0666b68412c7ef33664058a96326aa834cabb857 的 CI 49525932124 查询为 success，逐项日志尚待核查。评审目录提交 584162323e35f8a9bc22541461d24e5a2bac1fa7；冻结文档从该点建立。上述测试不是正式 DSH 启动或真实企业业务验收。U 未通过；不变更正式后端 DELIVERY-STATE。
## 2. 产品终局与原则
以工作情境为中心，以 AI 主动协作为驱动力，以可信数据产品为交付对象，组织人、Agent、专业工具与企业知识共同完成工作。业务最小投入、AI 主动调查、BP 专业负责、人决定关键事项；AI Native not AI Only。一个个人工作入口、项目与长期资产空间；项目引用领域产品；目标/事件/探索动线；委托/协作/审查三模式；七类体验对象、十二交互模式、六专业载体、四 AI 范围。优先 DSH 原生基础设施、成熟组件、最小定制。组织整体最优而非局部效率转嫁。可信交付、权限、上下文连续性、独立验证和用中建/建中用闭环。
反目标：传统流程平台+聊天窗；技术 PoC 代替产品；历史原型被逐字固化；页面/功能数量驱动；重复造通用运行时；把研发专业工作转嫁给业务。当前核心偏离：仍是人工驱动工作流原型，仅局部引入真实 AI Native 技术。
## 3. 冻结角色初评（1–5，非测量）
|角色|原评分|主要偏离|目标体验|
|---|---:|---|---|
|业务|2.5|理解阶段/确认操作，缺真实主动调查|表达目标后 AI 调查与复用，仅必要业务决策|
|BP|3.0|契约、证据、候选孤立，缺多源调查与冲突归因|围绕 Issue 动态组织事实、冲突、方案、影响、契约及待决策|
|研发|2.0|真实 DataWorks/Flink 未融合|熟悉工具、MCP、可审查变更、定位和手动路径共存|
|验收|3.0|结构/业务规则分离已有，缺完整独立消费证据|证据组织、失败归因、影响、差异与复验|
|运维|2.0|真实观测、影响与工具未接入|事件驱动，解释业务影响，授权恢复与观测|
|治理|2.5|标准与完整性已有，权限/生命周期/知识闭环未完成|事前预防、自动发现、人处理专业判断|
|企业管理者|2.0|缺真实委托状态、负载、阻塞、价值兑现|观察组织效率和交付价值，而非 AI 次数|
## 4. 冻结组件初评
|组件|原评分→建议目标|主要差距及方向|
|---|---|---|
|图形画布|3→5|React Flow 已运行，但固定简单节点与边；按需 ELK，领域分组、影响路径、键盘，简单引用优先行内|
|契约编辑器|1.5→5|单字段表单+JSON；实际评估 Data Contract Editor 与 DSH 编辑能力，完整 ODCS/ODPS、表单/树/YAML/语义 Diff/撤销|
|AI 交互|1.5→5|固定消息候选；DSH Conversation、真实委托/状态/事件/Focus|
|专业浏览器|2→5|模拟 Tab；DSH Browser+DockKit，真实工具、会话/位置恢复、失败回退|
|数据表格|2→4.5|简单展示；按真实大型 Schema/质量审查需求评估 TanStack Table/Virtual，不盲目重型化|
|证据与差异|2.5→5|字段说明差异；DSH Diff+领域证据、结构差异、局部接受拒绝|
|工作空间|3→5|导航恢复；原生装配、任务适配布局、连续上下文|
组件评审七维：功能深度、交互品质（键盘/选择/定位/撤销/恢复）、AI 可操作性、上下文融合、视觉一致性、工程质量（性能/安全/可访问性/许可）、长期维护升级替换成本。成熟不等于适合，须实测 API/许可证/集成/退出。外部参照：Linear 对象协同，Cursor 专业编辑和 Agent，Databricks Genie Code 数据研发上下文，Hex 成果中心协作，Data Contract Editor/Entropy Data 原生标准多视图。参考入口 https://linear.app/ ; https://cursor.com/ ; https://www.databricks.com/ ; https://hex.tech/ ; https://github.com/datacontract/datacontract-editor ; https://docs.entropy-data.com/howto/data-contract-editor 。这些是对照方向而非本轮重新验证的功能结论，不照搬其他产品。
## 5. 冻结 UX/UI 初评
|维度|原评分→建议目标|
|---|---|
|产品设计理念|3→5|
|信息架构|3→5|
|视觉语言一致性|3.5→4.5|
|视觉品味与精细度|2.5→4.5|
|专业工作空间|2.5→5|
|交互自然度|2→5|
|AI Native 体验|1.5→5|
|复杂状态表达|2.5→5|
原则：Activity-centric + Object-centric；目标→情境→AI调查→合适交互载体→人判断→持续推进。业务界面轻，专业界面精，协作界面自然，审查界面可信。克制、精确、有秩序；减少无意义卡片、重复说明、相同视觉权重；AI 不恒占右栏；关键决策/风险/差异有意义强调；专业密度、扫描性、键盘操作优先。
设计系统五层：Foundation / Primitives / Patterns / Professional Views / Agent Interaction。保留 UX-RECOVERY-BASELINE.md 源自 V4.2 的准确 tokens（#17243b/#315cd5/#f5f7fa/#ffffff/#117c65/#b83c45 等），但颜色一致不等于设计理念一致；330px 面板宽度等几何为实现选择非硬约束。允许有证据的创新；不恢复访问历史自动 Tab 或强制阶段。原生 DSH 主题映射、组件 scoped styles、三视口对比与视觉审查。
## 6. 风险、优先级与复核矩阵
|Finding|风险|改进/验证目标|D-ID/任务参照|
|---|---|---|---|
|F01 技术研发替代产品研发|高|完整真实 DSH 产品旅程，非另建简化壳；原设计追踪与截图|D01–D14,D36–D43,D49–D51; P01,D01|
|F02 模拟 AI 被误认为 AI Native|高|真实 DSH Mock LLM 通过原生 Agent/Session/Tool，主动调查、委托、候选、事件、人工控制|D08–D09,D15–D17,D20,D22–D25,D34,D41,D50; B01,B04,P04,D02,D04|
|F03 成熟组件使用浅|中高|专业编辑器/画布/证据/原生 Browser，真实组件比较及复杂任务|D12,D13,D21,D24,D44–D48; P05,P06,D01,D03,D05|
|F04 自动化代替体验验证|高|独立盲测，真实截图、键盘、对照成本与证据；真人研究另列|D14,D19,D26–D35; 36任务|
|F05 角色切换代替组织协同|高|真实并行角色、共享工作事实、异步状态与责任；业务不增加负担|D05,D15,D20,D27,D36,D42; B01–B06,P03,A15,O05,G04|
P0：真实 AI Native 工作机制；真实专业工具；统一产品设计系统。P1：成熟契约工作室；六类角色任务体验；独立产品体验评测。P2：三个真实复杂案例、36任务、十二损失、价值兑现。原 I01–I06 与 REC-01–06 不变，首先突破真实 DSH package/profile/build/launch 与 Host Gateway，评审工作并行，不能阻塞原任务或变成另一个平台。
## 7. 认可的 Evaluation Harness 架构方向（待源码对齐）
Schema 定边界、Blueprint 定策略、Profile 定视角/知识/权限、Capability 为复用能力、Harness 动态编排、AI 开放判断、Deterministic Engine 验证、Memory 仅沉淀经过验证的经验。六逻辑层：Intent/Context、Blueprint、Harness、AI+确定性证据、Evaluation/Learning、DSH runtime。八逻辑对象 Baseline/Profile/Blueprint/Task/Run/Evidence/Finding/Decision；不要求八表或六服务。Run 与 DSH Session 独立。Issue+Evidence 驱动，Scope/Review/Evidence/Decision 四协调能力不必独立 Agent。按影响/风险动态选择角色，证据不足追加调查，充分则结束，环境阻塞明确记录。保留人对重大设计/安全/产品决策的最终权力。
用户 Agent 只接收目标和界面，不得获得正确路径/Private Oracle/设计答案；专家有对应设计基线/组件源码/行业资料；独立验证器掌握 oracle。现有 tasks.json 是目录，oracle 仍是文字要求而非完整可执行断言，实施时必须隔离并补充可执行判定。评审角色按需实例化，不建设永久 Agent 集群。八专家视角产品、组织、交互、视觉、认知、组件、架构安全、反方；六业务角色。MVP BP 契约工作室+研发专业工作区，以发现→改进→独立复验验证价值。ISOR 可调用专业 Harness 的归属为建议，须对齐真实 ISOR 源码；不得复制 DSH Runtime。
## 8. 后续每轮复核协议（用户已要求持续执行）
1. 固定原基线与目标，注明实际 commit、构建/运行环境、身份、场景、数据、屏幕、时间；保留旧证据不覆盖。
2. 变更前确定影响 D-ID、Finding、角色、任务及风险；测试先行，明确本轮预期改善及不退化要求。
3. 真实工程验证保留 T/A/C；真实 DSH/Host/企业平台与 fixture 分开。硬约束 correctness/authorization/human-control/traceability/no-regression，不得以评分抵消。
4. 同任务、同条件独立盲测，记录实际操作轨迹、截图、Accessibility Tree、首个有效动作、成功/错误/帮助/重做/中断/等待、上下文恢复及 Oracle 证据。1366x768/1440x900/1920x1080；容器宽度不是 EWR。真人、Agent、脚本、专家意见严格区分。
5. 六维偏离向量 Intent/Component/Interaction/Language/Visual/Organization，关联 Finding 与 Evidence，不任意加权。12损失 visual,cognitive,operation,adoption,switching,collaboration,waiting,verification,error-rework,ai-resource,operations,organizational-change；未知标 not measured，不能填0。以 Pareto/明确取舍比较。
6. 逐项复核 F01–F05、受影响角色/组件/UX 原评分及目标；复核表记录 original/current（未测则空）、status improved/unchanged/regressed/blocked/not assessed、evidence、remaining gap、next action。不同证据层级不得直接伪造分差。设计语言/品味必须有视觉审阅，不用颜色或截图存在代替判断。
7. Finding 区分 observed fact/hypothesis/alternatives；重大变化 owner 决策；普通修复可继续。新版本复验后再沉淀适用范围、例外、失效条件的 verified Memory。
8. 每轮开发完成后另建带版本的复核报告，链接本冻结基线；未评测项明示，禁止未证实的 U PASS。最终三真实案例 A01/A02/A03、36角色任务与独立体验评审缺一不可。保持 T AND A AND C AND U，正式后端门禁不变。评审不得以自身判断代替真人验证或最终发布授权。
