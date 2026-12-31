# 更新日志

### 0.56.0 — 长运行 token 节制规则与待决事项段

- **新增**：`03-work` 长运行 token 节制规则——验证成功日志折叠为一行（测试数 + 退出码），失败日志只读失败用例，大输出进上下文前先筛选，大文件按章节/diff 读取而非整文件反复读，已定决策引用 plan/ADR 行文而非重新推导。上下文压力归链连续性管（永不停机）；本规则只减少膨胀，不引入压缩管理。进度更新格式新增 `Pending decisions` 段（阻断项、跨窗口依赖、等待授权事项）。
- **测试**：`bun test` 397 通过 / 0 失败（基线保持），`tsc --noEmit` 干净。

### 0.55.1 — 明确工程摩擦影响

- **变更**：`05-learn` 工程摩擦模板将上下文浪费和用户介入列为已观察到的影响示例，与返工、延迟并列。

### 0.55.0 — 工程摩擦沉淀与隔离评审诚实降级

- **新增**：`05-learn` 将可复用技术方案与工程摩擦分轨独立评估。符合条件的摩擦写入 `docs/frictions/<slug>.md`，要求有证据和实际影响、给出改进候选，并按同一机制去重；捕获阶段不修改文档或脚本，不增加用户追问。固化了行为探针与契约测试，覆盖仅摩擦、双轨命中、无摩擦、重复发生和证据不足。
- **修复**：隔离评审退出码为 0 但没有非空 findings 文件时，改为以 `child_failed` 降级，不再误报 `completed`。运行器等待子进程 `close` 事件并报告脱敏的末轮诊断，覆盖 Pi JSON 模式出错却成功退出的情况。
- **测试**：`bun test` 397 通过 / 0 失败，`tsc --noEmit` 干净。

### 0.54.1 — 过滤输出时保留结构化工具证据

- **修复**：`tool_result` handler 替换 `content` 却不返回 `structuredContent` 时，Pi 会把该字段丢掉。程序化消费方（codemode 脚本、会话记录）随即丢失 `exit_code`、`truncated`、`full_output_path` 与完整输出，而模型侧仍只看到过滤后的文本；实跑复现里 codemode 脚本拿到的是 117 字节字符串且 `exit_code === undefined`。现在过滤器原样带回 `structuredContent`。
- **修复**：嵌套工具调用（结果带 `parentToolCallId`，即 codemode 脚本调用 `tools.*`）不再被过滤——这类结果不进模型上下文，过滤零收益，却会毁掉脚本实收的结构化值。
- **变更**：返回补丁类型改为本地镜像（`JsonValue` / `ToolResultPatch`），保持在声明的 peer floor `pi >= 0.85.0` 下可编译，不再要求只存在于 `0.99.0` 之后的类型。
- **测试**：补 `ceCoreExtension` 的 `tool_result` 注册接线测试，及 `hasImage`、`fullOutputError`、`structuredContent` 缺省/`null` 边界。`bun test` 392 通过 / 0 失败，`tsc --noEmit` 干净。

### 0.54.0 — 采用 MITNC-1.0

BREAKING CHANGE（许可证）：新版 Super Pi 自有内容采用 MITNC-1.0。规则目录与声明列出的 `ask_user_question` 文件保留 MIT；上游内容保留原许可。npm 包附许可证及声明。已按 MIT 授出的权利不变。

### 0.53.0 — pipeline skill 对自动模型选择隐藏（仅显式调用）

BREAKING CHANGE（小众面）：pipeline skill 不再出现在 Pi 的自动技能候选清单。自然语言请求（"帮我审查下改动"、"探索下这个想法"）不再自动加载阶段 skill——请用 `/skill:<name>`。其余一切不变：显式 `/skill:` 命令、session 内自动链（01→02→03→04→05 直读 `SKILL.md`）、阶段模型路由、`isolated_review` 与全部 CE 工具照旧。

- **根因**（隔离路由实验 + 源码审计）：`04-review` 描述子句 "Use after implementation is complete and before committing" 实质是泛提交匹配器——在用户自身 git skill 已隐藏的环境里，普通 git 收尾任务加载了 `04-review`；"问题修好了" 场景同机制 2/2 复现。`01-brainstorm` 的 "request is ambiguous" 在普通欠细节任务上 7/7 误触发。
- **全部 7 个 skill** 设 `disable-model-invocation: true`；`01-brainstorm` / `04-review` / `05-learn` 描述收窄为显式意图门控并附负例（例行提交、欠细节任务、每个修好的 bug 都不是触发词）。
- **链不受影响**（隔离实验验证）：阶段衔接是指令式路径读取，阶段模型路由在 ce-core `tool_call` hook 按路径匹配——均不经过候选清单。空候选清单下 03→04→05 衔接 4/4 + 4/4 照常。
- **契约测试**（`tests/skill-contracts.test.ts`）：每个 pipeline skill 必须声明 `disable-model-invocation: true`——未来新 skill 若重新进入自动选择即变红。
- 裁决记录见 ADR-0004。`bun test` 376 pass / 0 fail，`tsc --noEmit` 干净。

### 0.52.0 — 减法轮 R3：退役三层降级路由；模型路由收敛为切/不切二值

BREAKING CHANGE：0.46.0 引入的容量感知三层降级路由退役。依赖切换后 compaction guard 的消费方（ok 路径切换后的首次自动压缩不再取消 + 回退，改由链连续接管）与 tier3 停机换窗出口的消费方（已删除：不安全目标改为保持当前模型继续执行）需调整。证据门禁（铁律 3）：1,378 个 session 的触发率审计记录 tier2/3 可见触发 0 次；四轮 live 验收从未触发 guard；2026-12-15 事件模拟复现 guard/手动锁干扰缺陷（回退覆盖用户手动选择）；tier3 与 0.50.0 链连续裁决矛盾。裁决依据只锚定上述证据——模型能力走势不作为裁决输入。`bun test` 375 pass / 0 fail，`tsc --noEmit` 干净。9 文件净 −1,430 行。

- **二值路由**（`extensions/ce-core/utils/stage-routing.ts`）：容量判定只有两个结果——放得下（占用 + 预留 ≤ 声明 `contextWindow`）→ 正常切换；不安全（超窗或容量未知）→ 保持当前模型 + 一次性 warning（含目标模型 ref 与占用数字）+ 链继续。切不了就不切：模型路由是偏好，不是义务。
- **退役**（`context-pruning.ts` 删除；`validateHandoffForPruning` 从 context-handoff 移除）：tier2 确定性裁剪（turn 边界 `context_edit` 省略 + handoff 指针）、tier3 SKILL.md read block/terminate、一次性 compaction guard（含回退诚实报告）、四维 handoff 校验、阶段开始时间新鲜度基线、pending 状态机。`session_before_compact` 直连 `handleChainContinuity`（串行单 handler 语义保留；ADR-0002 不受影响）。
- **保留且有测试守门**：基础 `modelStrategy`/`thinkingStrategy` 路由、双触发（input hook + 模型自主 read SKILL.md）、`@file` carrier 解析、stderr 通知、手动 `/model` override 协议、链连续——既有测试零改动。
- **干扰重放锚**（`tests/ce-core-extension.unit3.test.ts`）：复现缺陷（guard 回退覆盖手动模型锁）转为永久回归测试——任何回退阀重引入都会变红。RED 证据对退役前代码捕获。
- **文档**：README/README_CN/pipeline-config 改写为二值语义；ADR-0003 记录裁决（ADR-0001 标记 superseded）；GLOSSARY 退役 Tiered fallback / Deterministic prune / Compaction guard，改立 Binary routing；证据归档于 `docs/solutions/architecture/2026-12-15-retire-tiered-fallback-routing.md`。
- **Live 验证**：隔离 `PI_CODING_AGENT_DIR` + stub provider 的 headless 探针——stay 探针（声明极小窗口 → 不切 + 一条 stderr warning JSON + 应答流完成 + 会话模型不变）与 ok 探针（常规窗口 → "Switched model" 通知 + 链完成）；无 guard/rollback 类 stderr 输出残留。探针细节见 solution 归档。

### 0.51.2 — 修复：ask_user_question 选项 label 的控制字符清洗

LLM 生成的选项 label 内嵌 `\r`，终端按 `\r` 回退光标，后续字符覆写行首——selector 行看起来像被截断，实际什么都没切。此前的归一化层只处理了 `\n`（取首行）与显示宽度截断，C0/C1/DEL 控制字符原样透传给 TUI。

- `toOptionDisplayLabel` 现在对每行 label 先清洗再 trim/计宽：剔除 C0 控制字符（除 `\n`）、DEL、C1；`\t` 折叠为单空格；截断宽度按清洗后文本计算。ESC 字节直接删除、不解析 ANSI 序列（payload 字符变为可见无害文本）。
- 答案回传不受影响：解析结果仍返回原始 option 原文；清洗仅作用于显示。
- 新增两测试（RED→GREEN）：纯函数控制字符剔除矩阵 + execute 层往返测试（selector 行无控制字符、答案保留原文）。
- 隔离评审 0 high / 0 moderate / 2 low——JSDoc 规则列表已补清洗条目；`question` 字符串同类缺口记入 bug 档跟进。
- `bun test` 415 pass / 0 fail，`tsc --noEmit` 干净。

### 0.51.1 — 减法轮 R2：正确性修复——workflow_state 导航、F1 判别锚、README 诚实化

第二轮减法，正确性批次（范围裁决：面向行为的工具移除缓议 R3，前置为调用点有效性分析）。隔离评审 0 high / 0 moderate / 2 low——两条 low 均已当轮修复（scanDir collector 参数化；Date.now 测试隔离）。`bun test` 413 pass / 0 fail，`tsc --noEmit` 干净。

- **workflow_state 导航修复**（`extensions/ce-core/tools/workflow-state.ts`）：`plans.latest`/`plans.count` 只扫描活跃计划——跳过 `archive/` 子树，文件须带 `YYYY-MM-DD` 日期前缀。此前字典序扫描在本仓把 `docs/plans/archive/README.md` 当最新计划（49 文件），污染 `06-next` 推荐。其余类目保持递归扫描（solution 子类目有意义）。新增四测试：混合归档+活跃、仅归档（latest 为 null）、多活跃取最新、噪音文件排除。
- **R1-F1 判别锚**（`tests/skill-contracts.test.ts`）：R1 措辞获得守护——正锚 `infer the mode` / `no mode-selection menu` / `Prefer a recommended answer`，负锚 `determine mode via` / `Skip question if mode` / `blocking violation`（01 与 02）。逐锚对 `bb3970a` 证伪（正锚 0 命中、负锚 ≥1）；mutation 抽查证实判别力（破坏措辞即变红）。证伪基线纠正已记录：计划原写 `cfbc40a`，但该提交已含 R1 措辞——真基线是 `bb3970a`（被守护变更进入之前的状态）。
- **README 诚实化**（`README.md`、`README_CN.md`）：自相矛盾的 token 数字（~4,200 vs ~4,130）统一为 ~4,130，显式标注「v0.24.0 测量、未重测；当时 14 个 CE 工具、现在 12 个」；详情链接改指 `./public/token-cost-evaluation.md`，替换 gitignored `docs/` 路径（GitHub 死链）。
- **评审文档**（`skills/04-review/references/reviewer-selection.md`）：spec-reviewer 移出「routed by review_router」节——review_router 工具没有 spec 规则；spec 轴由 04-review 工作流经 spec-source-detection 决定。内容原文保留。

### 0.51.0 — 减法轮 R1：brainstorm 模式默认推断；推荐答案降为建议式指引

连续五个吸收轮（0.44.0–0.50.0）后，首次对自有存量做删除轮。按铁律 3 以证据门禁：两臂 headless 探针组（基线 `bb3970a` vs 候选，12 次，固定模型）+ 既有全量测试；B 项（容量分层历史审计）以本地一次性报告交付，非运行时变更。

- **模式选择默认推断**（`skills/01-brainstorm/SKILL.md`）：退役默认四选一「你的目标是什么」选单。模式（Startup Diagnostic / Builder Mode / CE Brainstorm）改为按既有映射从请求推断；仅冲突信号（如创业验证 vs 功能规格交付）或证据不足时用 `ask_user_question` 追问一次——问目标，不问选单。模式参考文件、stop conditions、审批 gate、一次一问均不变。探针证据：明显请求在两臂都不出选单（基线已跳过）；可观察差异在模糊/冲突请求上——候选用聚焦的目标追问取代模式选单。
- **推荐答案改为建议，不再是门禁**（`skills/01-brainstorm/SKILL.md`、`skills/02-plan/SKILL.md`）：退役「无推荐即阻断违规」。推荐仍是首选格式（`✓ 推荐「X」：<理由>` 写在 question 文本、选项 ≤ 20 字——显示规则不变）。探针证据：两臂所有实际问询均带推荐——行为保留，门禁移除。
- **范围纪律**：产品 diff 恰两份 SKILL.md（+6/−10）；无扩展/测试/规则改动。隔离评审 0 high / 0 moderate / 1 low——low 项（新措辞缺判别性测试锚点，旧锚现只守护保留的格式示例）排入下轮，不在本轮零代码改动范围内。
- **验证**：`bun test` 409 pass / 0 fail、`tsc --noEmit` 干净、`git diff --check` 干净。声明 PARTIAL：headless 探针只证明首问生成——TUI 渲染与终端用户减负未在本轮验证。

### 0.50.0 — 链连续性（compact-and-continue）：链中压缩不再打断管线；确定性链状态块；新开窗口建议从链中退役

来源：PU 仓 live run 2026-12-14——03-work 在 85% 上下文（heavy）中途停机并以「建议新开窗口」交还用户（四层触发解剖见 `docs/brainstorms/2026-12-14-continuous-chain-context-continuity-requirements.md`，principal 裁决：链中换窗口废除）。显式取代 2026-04-24 token-context plan 的 new-session recommendation 规则（Unit 3 文案 + Unit 1 status 语义）；落地 `docs/pi-compaction-proposal.md` 的 ce-core 半边（问题 1-3：skill 块被 LLM 摘要折叠）。架构记录：`docs/adr/0002-session-before-compact-chain-state-block.md`。

- **阶段中压缩替换为确定性链状态块**（`extensions/ce-core/utils/chain-continuity.ts` + `context-pruning.ts` guard handler，pi `session_before_compact` 全权替换——唯一确定性通道；`session_compact` 是事后通知改不了压缩产物）：`context-state.json` 有效时绕过默认 LLM 摘要器，压缩摘要变为确定性块——当前/下一 stage、从 checkpoint 读回的单元进度（`loadCheckpointEntry`）、plan/handoff 路径、activeRules、四阀提示、显式「压缩后继续执行、链中永不停机」指令；`firstKeptEntryId`/`tokensBefore` 透传（近期上下文保留不动）；结构化证据入 `details.chainState`（live 验收锚）。诚实降级：state 无效 → `undefined`，pi 默认摘要照跑。所有权守卫：live session id 与 `state.sessionId` 均存在且不等（如共享仓库的 isolated reviewer 新会话）→ 让行；任一缺失 → 仍可注入（principal 裁决，Ownership asymmetry——ADR-0002 Decisions）。与 one-shot compaction guard 单 handler 串行互斥（cancel 优先，永不双发）。
- **新开窗口建议从链中退役**（`skills/references/pipeline-config.md` Chain continuity rule + `01/02/03-work` handoff 步骤 + `06-next` 链外标注）：链中 agent 永不停机、永不建议换窗口；Context Status 的 `New session:` 行保留为状态 footnote（给人看）；`06-next` 的链外咨询式推荐保留。`computeRecommendNewSession` 归一化 stage id（`utils/stage-ids.ts` 的 `normalizeStageId`）：`"03-work（U5 起）"` 这类 mid-work 边界不再误判跨阶段（PU 回归），终点 `05-learn → Completed` 保持 true——字段保留状态事实语义，不再是停机许可证。
- **checkpoint 保存刷新持久化链状态**（`session-checkpoint.ts` 的 `refreshContextStateAfterCheckpoint`，wrapper 接线）：阶段中 checkpoint 现在会更新 `context-state.json`（currentStage、plan/checkpoint 指针、会话所有权守卫），补上「两次 handoff 保存之间压缩找不到有效 state」的缺口（live 验收观察）。
- **`context-handoff.ts` 拆分**（961 → 608 + `utils/handoff-validation.ts` 399）：state 持久化与 validation 探针抽出，回到 800 行预算内；`readState`/`writeState` re-export 兼容。
- Live 验收（铁律 3，`docs/reports/2026-12-14-continuous-chain-live-acceptance.md`）：强制压缩全链跑（调阈值触发）——10 次 CompactionEntry、state 有效时 chainState 注入、无效时诚实回退、零人工介入、压缩后 TDD 纪律不劣化（突变验证的 RED→GREEN 证据 + 真实 isolated-review fix loop）、终态全绿。`bun test` 409 pass / `tsc --noEmit` 干净。

### 0.49.0 — 上游吸收（diff 级扫描轮）：behavior-first 测试哲学、reference-model 逃生舱、live check 打空档、worktree 清理守卫；复审上限 2→3

来源：六个大窗逐一 diff 扫描——[garrytan/gstack](https://github.com/garrytan/gstack) 369 commits（吸收 #5015 GST-4864 + #5363；#5069 确认为收敛非增量）、[obra/superpowers](https://github.com/obra/superpowers) v7.1.0（吸收 safer worktree cleanup）、[EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin) 39（吸收 #2106）、[alibaba/open-code-review](https://github.com/alibaba/open-code-review) 49 / [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) 52 / [mattpocock/skills](https://github.com/mattpocock/skills) 36（完整 diff 后拒绝，含 0.44.0 整体拒项的 L2 重拆）；ECC `rules/` tip `597d103e` 不变、ponytail 在已吸收基线 `5cc6136`、12-factor dormant；pi v1.10.0 仍最新 → 流程 A 跳过。用户裁决 2026-12-13（三问）：四项全收；AGENTS.md 覆盖率措辞同步；复审上限上调。完整留痕见 `docs/out-of-scope/2026-12-13-upstream-absorption-review-loop-cap.md`。

- **Behavior-first 测试哲学**（`rules/common/testing.md` 重写，源 gstack #5015）：「Coverage is a signal, not the goal」取代 80% 门禁——每个新用户可见行为都要有「修复前失败」的测试；post-hoc 白盒 mock 编舞（断言私有 helper 调用序列/次数）入反模式清单；multi-service API/webhook/CLI/worker 流走 headless programmatic E2E（contract-backed local twins），browser E2E 仅留给 UI 行为；新增 knock-out 咬合验证（stub 被测函数，确认套件变红）。涟漪（用户裁决）：`AGENTS.md` 审核 P1 条改为「可验证行为缺失对应测试（覆盖率作参考信号）」；`code-review.md`、`development-workflow.md`、rules README、rust/java/react-native 一行级同步；`tdd-guide` 悬空引用全 `rules/` 清零（负锚扫描测试）。
- **状态系统 reference-model 逃生舱**（`rules/common/testing.md` advisory 节 + `skills/03-work/references/debug-discipline.md` Phase 5 升级规则，源 gstack #5363）：stateful 变更（locks/leases/queues/retries/caches/persistence）先定义可观测不变量并考虑小型独立 reference model；覆盖确定性 interleaving（conflict + expiry、cancellation + retries、starvation、restart recovery）；同一不变量修复后再失败 → 停 spot fix，转模型对照。advisory——不加门禁。
- **Live 验证打在测试留下的空档**（`rules/common/testing.md`，源 compound #2106 ce-test-browser）：live/人工验证前先读项目自动化测试对受影响区域的实际断言——mock 标记覆盖停止处，未被断言的期望默认 open；live 交互花在 open 期望上；每个 live 发现附 regression test 建议。与 0.47.0 not-checked 声明、Iron Law 3 live 验收实践互补。
- **Worktree 清理拒删未提交内容**（`extensions/ce-core/tools/worktree-manager.ts` + `skills/07-worktree/SKILL.md` + lifecycle，源 superpowers v7.1.0）：`cleanup` 先跑 `git status --porcelain -uall`——任何未提交/未跟踪文件阻断删除并回报清单（`blocked: true`）；这些文件不存在于任何分支与历史，只有用户能决定去留（commit / 移回主仓 / 保留 worktree）；无应答 = 保留。替换了 lifecycle 里「失败建议手动 `git worktree remove`」的旧指引——那正是通向 force 删除数据丢失的路径（P0 类）。
- **复审 fix-loop 上限 2→3**（`skills/04-review/SKILL.md` + `references/handoff.md`；结构性变更，非上游驱动）：2026-12-13 记录的 re-open 条件（「≥3 次 session 证据证明 2 轮不够」）已满足——三个独立 session（09-17 HIGH-2 修复回归、12-12 F12 残留、12-13 R-1/R-2）均在第 2 轮仍有 P0/P1 且修复未经第三轮隔离复审验证。ceiling 非 quota、全绿早退、停线语义不变；10 轮（ponytail 值）否决——交互式环境每轮 spawn 2-5 分钟，代价过高。
- 契约锚测试守护（先 RED 后 GREEN；worktree 守卫与 behavior-first 锚均做突变验证）；`bun test` 393 pass / `tsc --noEmit` 干净。

### 0.48.0 — 上游吸收：guard 削弱裁决路由 + facts 完成判据（compound #2137 / mattpocock #1574）

来源：[EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin)（窗口 ee3695a24a → b1c12a3758，39 commits）+ [mattpocock/skills](https://github.com/mattpocock/skills) #1574（窗口内 L2 回收——2026-12-09 提交于 0.44.0 窗口内，被 pre-L2 的 grilling 整体拒掩埋；2026-12-13 形式化的 L2 协议将其回收）。用户裁决 2026-12-13：吸收 2、缓议 2（带 re-open 条件）、六个未扫大窗 commit-subject 级判定（完整 diff 扫描归下轮 minor——PARTIAL）。完整留痕见 `docs/out-of-scope/2026-12-13-upstream-absorption-guard-loosening-facts-completion.md`。

- **Guard 削弱不是修复**（`skills/04-review/SKILL.md` Fix loop + `references/findings-schema.md` autofixable 定义，源 compound #2137）：会削弱本次变更新增或收紧的安全/防护检查的修复（删断言让测试变绿、放松 diff 引入的 guard）永不 autofix，也永不由 agent 应用——削弱 diff 引入的 guard 是人的决策，随 finding 交用户（stop-the-line 语义）。外部证据：compound issue #2133——一次完整 `ce-code-review` 运行把此类修复标为 `gated_auto`；上游 eval 短探针曾掩盖该缺陷频率（探针预写好 finding+fix 喱给 agent，8/8 答 `manual`——是 masking 伪象，非误路由率）。
- **Facts 完成判据**（`skills/01-brainstorm/references/premise-challenge.md` interview discipline，源 mattpocock #1574）：发现阶段只有当每条事实都已查证才算完成——不得把未查事实停进「not verified」清单收尾。与 0.47.0 not-checked 声明构成同一失败家族的 brainstorm 侧补口：同一失败家族，管道另一端。
- **上游跟踪元数据**：README/README_CN 致谢行补齐（compound：guard 削弱路由；mattpocock：facts 完成判据）；upstream-sync 基线表新增 compound 行，mattpocock 基线推进到 `7dd7987c1`（2026-12-13）；本轮留痕携带九仓扫描基线（下轮起点）与发现盲区（无新上游发现步骤——下轮可一次性探查 fold 进扫描，零用户操作）。
- 契约锚测试守护（先 RED 后 GREEN；突变验证：删除被守护的 Fix-loop 规则 → 锚失效）；全量测试 + `tsc --noEmit` 干净。

### 0.47.0 — ponytail v5.4.0 吸收：边界值探测、裁决三分法、not-checked 声明（窗口 ebd8654c → 5cc6136）

来源：[DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) v5.4.0（23 commits / 65 files），按 upstream-sync 流程扫描；用户裁决方案 A+（2026-12-13）：`/ponytail-task-to-pr` skill 本体拒绝（子结构已由 07-worktree / 03-work / 04-review isolated+incremental+2 轮 cap+stop-the-line 承载；PR 发布端与 tracker 连接器先例 0.28.0/0.44.0 拒），吸收三项可独立移植的方法论；21 项 band/hooks/config/Windows platform 修复整类拒（0.45.x 先例）。完整留痕见 `docs/out-of-scope/2026-12-13-ponytail-5.4.0-absorption.md`。

- **Review 边界值探测**（`rules/common/code-review.md`，源 ponytail #1634）：变更触及 limit（页大小、超时、重试上限、数组边界、缓存 TTL）时，探测紧邻下值、等值、紧邻上值三点，并对照代码声明的规则（其遵循的 spec 或不变量）验证每个结果——不局限于 ticket 示例，也绝不照抄实现自身计算作为预期值。
- **裁决三分法**（`skills/04-review/SKILL.md` Handling findings + Fix loop、`references/findings-schema.md`，源 ponytail #1633 §4c）：每个已验证 finding 恰得一个裁决——`real`（真实缺陷，修复）/ `false-positive`（误报，必须用代码中的具体反例驳斥）/ `intended`（有意设计，必须引用依据来源：ticket、plan、repo 文档、早期 review 轮）——与 severity 及 fixed / pushed back / deferred 验证状态正交，不替换现有机制。不因 reviewer 写下就盲从，不因修复成本高就拒绝。已裁决项（含理由）传递至增量复审，无新具体证据不得重复提出；schema 新增 optional `verdict` 字段。
- **Not-checked 声明**（`skills/04-review/references/findings-schema.md` review summary + `skills/references/pipeline-config.md` completion checklist，重开 2026-10-10 扫描延期项 E）：review 与 stage 完成时必须声明未能验证的重要事项，逐项标注 `PARTIAL`（间接或不完整证据）或 `BLOCKED`（无法获得证据）；该字段存在时，全绿测试不得被当作完整验收。一切重要事项均已验证则省略——不强制每次回复固定尾注。重开依据：0.46.0 周期出现「全绿被误读为完整验收」（全绿后 live 运行发现三缺陷；修复后仍余三项 PARTIAL）。
- 新增 skill-contract 锚测试守护（先 RED 后 GREEN；突变验证：删除被守护内容 → 锚失效）；行为验证在本周期自身的 isolated review 中进行，其 findings artifact 必须实际使用 `verdict` 与 `not checked`。
- **上游跟踪元数据**：README/README_CN 致谢表补齐 ponytail 三项新吸收；upstream-sync skill 新增分上游基线速查表（真源仓库、窗口基线、结构性拒绝先例）与 L1 artifact / L2 methodology 两级判定协议，未来轮次按方法论粒度跟踪 ponytail（及全部 acknowledged 上游），不再盲目整拒。

### 0.46.0 — 容量感知三层模型路由（窗口 2026-12-13）

Stage routing 在每次切换前先检查上下文容量。验证：389 单测（tsc 0 错误）+ 四轮 live 链路 + 实机 TUI A/B 验收，覆盖降级提示可见性、ask_user_question 选择器交互、03-work TDD 链路与 03-work/05-learn 的 handoff 履约。

- **容量感知三层路由**（`extensions/ce-core/utils/stage-routing.ts` + 新增 `utils/context-pruning.ts`）：`setModel` 前，将实际 `ctx.getContextUsage()`（加预留）与目标模型声明的 `contextWindow` 比较（pi 对未声明窗口合成 128000，不做理论窗口推断）。三层按序：(1) 放得下 → 正常切换；(2) 放不下且有已验证的 stage handoff → turn 边界确定性裁剪——早期 stage 条目从模型可见上下文省略（会话文件保留全史，`/tree` 可恢复），注入 handoff 指针，同会话继续链路；(3) 无法安全切换（容量未知、handoff 无效/过期）→ stage SKILL.md read 在进入模型上下文前被拦截，agent 循环停下，提示换窗。默认路径零静默有损 compaction。
- **Compaction guard（一次性回退阀门）**：每次容量切换（tier 1 与 tier 2）都武装 guard：取消切换后第一次 pi 自动 compaction 并回退大窗口模型。手动 `/compact` 恒放行（用户意图优先）。cancel 决策在所有路径恒成立；回退失败诚实报告（`ROLLBACK FAILED` + 原因），不吞。
- **Stage 级手动 override**：internal model switch 标志区分扩展自身 `setModel` 与用户 `model_select` 事件；stage 中手动 `/model` 记录锁，hook 遵守到下个 stage 边界恢复 `modelStrategy`。手动切到装不下当前上下文的模型只给 advisory 警告，从不阻塞。
- **Handoff 校验加固**（`tools/context-handoff.ts`）：路由时记录 stage 开始时间（新鲜度基线）；tier 2 裁剪前验证存在性、新鲜度、stage 迁移一致性与完整性四维。跨 session 续跑无会话内源 stage 路由的，确定性落入 tier 3（不裁剪过期 handoff）。
- **tsc CI 门禁**：`typecheck` script + `typescript` devDependency + `.github/workflows/test.yml` 在 `bun test` 前加 `bun run typecheck`——类型错误拦在 CI，不只靠审查。
- **文档**：README/README_CN 路由段与 `skills/references/pipeline-config.md` 记录三层流程、override 语义与 `contextWindow` 声明要求。

已知限制（跟踪中，本次不扩面）：

1. Compaction guard live 触发依赖 pi 内部阈值调度——扩展侧无法确定性强制。
2. Terminate 进程级确定性无法仅从会话文件证明。
3. 01/02/04 履约率有单测覆盖但未 live 验证（03-work/05-learn 已验证）。

### 0.45.0 — ECC rules/ 同步第二轮（窗口 2026-08-29 → 2026-12-10）

来源：[affaan-m/ECC](https://github.com/affaan-m/ECC)（本包 `rules/` 树的源头），21 个 commit 筛出 5 处内容改进，覆盖 4 个 common 规则文件；拒绝项记录于 `docs/out-of-scope/2026-12-12-ecc-upstream-rules-sync.md`。审查第一轮发现其中两处改进的目标文件本身就是宿主专属文件——下方 BREAKING 覆盖之，原两条按中间态重写而非按中间态发布。

- **BREAKING（rules）：common 规则移除 Claude Code 专属内容**（2026-12-12 去 Claude 化）：删除 `rules/common/hooks.md`、`rules/common/agents.md` 及五个语言 `hooks.md`——100% 宿主专属内容（Claude Code hooks/权限/TodoWrite、`~/.claude/agents/` subagent 编排），源自 ECC 树——在 Claude 宿主语境里有归属，在本 pi-native 包里只是默认加载链上的噪音。`hooks` topic 从 language-detection 覆盖映射移除。`rules/common/performance.md` 瘦身为 provider 中立的 Context Window Management 节；模型选型与 extended-thinking/effort 指引（Haiku/Sonnet/Opus、`/effort`、`~/.claude/settings.json`、Plan Mode）删除——宿主 agent 配置归宿主 agent 自己的文档，变化太快不值得镜像（上游 11fdfb14/b95a4170/a8980776 的改进随删除内容一并作废）。宿主残留引用同轮清理：`git-workflow.md` attribution 注、`rules/README.md` 安装路径（改为 `<your-rules-root>` 占位；pi 安装自动拾取包内 rules）、`typescript/coding-style.md` 悬空 "See hooks" 行。common topics 12 → 10（README/rules README/language-detection 同步）。下游 fork 过这些文件的项目不受影响：项目级 `rules/` 始终优先，删包内文件不会破坏项目级副本。
- **投机抽象门槛具体化** (`rules/common/coding-style.md` YAGNI 节)："单实现不抽接口、单产品不建工厂、恒定值不加配置项——刻意边界不算投机"（含 repository interface 示例）。上游 1cf547bf/676f3f3d。
- **800 行硬上限软化为可维护性天花板** (`rules/common/coding-style.md` + `rules/common/code-review.md`)："200-400 常见，800 为软上限；测试/生成/第三方文件在其角色正当的时候可超出"。review 清单改为要求对刻意超限给出理由，而非自动标红。上游 676f3f3d。
- **common 层命名语言中立化** (`rules/common/coding-style.md`)：JS 专属 casing 清单（`camelCase`/`PascalCase`/`UPPER_SNAKE_CASE`）替换为语言无关命名原则 + language-note 覆盖说明——casing 归各语言规则。修复结构性矛盾（common 层写 JS casing）。上游 a0ecb793/013ed0a8/072e4684。
- **review 侧补根因指引** (`rules/common/code-review.md`)：症状级 bug 修复现以"共享函数里一处守卫胜过每处重复守卫"标记。上游 1cf547bf。

本地独有资产保留（非上游 drift）：`code-review.md` Precision Discipline 节（super-pi #14）、`coding-style.md` The Ladder + debt marker（ponytail 吸收 9ad3b35）。

- **common 删除的 casing 在 TypeScript 层承接** (`rules/typescript/coding-style.md` 新增 `Casing` 节)：从 common 层删掉的 JS 专属清单落到 ECC a0ecb793 指定的归属地——语言规则。`rules/common/naming.md` 加 TypeScript 语境 scope 声明（其 role 表是 TS 专属）。review "large files" 条目与软上限措辞对齐。审查第一轮 F1（P1）+ F2/F3（P2）已修，增量复审通过。
- **新增语言规则：PHP、Java、C++** (`rules/php/`、`rules/java/`、`rules/cpp/`，各 4 文件，按去 Claude 化先例无 `hooks.md`)：同步自 ECC 并清洗。悬空 "See skill" 引用（java：`springboot-*`/`quarkus-*`/`jpa-patterns`；php：`laravel-*`/`api-design`/`backend-patterns`/`tdd-workflow`；cpp：`cpp-coding-standards`/`cpp-testing`；**遗留波次：rust/python/golang 11 文件**——`rust-patterns`/`python-patterns`/`golang-patterns`/`django-security` 等，第一波吸收就带入）替换为本地 `../common/` 指引——2026-08-29 的拒绝理由（悬空引用）这次从源头修复，契约测试以大小写不敏感方式扫**全部** rules 目录（java/testing.md 曾因小写 "see skill" 逃逸一次）。部分反转 0.33.1 低频裁剪：内置语言按需回补，且 ECC 是有维护的上游而非冻结快照。检测标记接线：`composer.json`→PHP、`pom.xml`/`build.gradle`→Java、`CMakeLists.txt`/`.cpp`→C++；扩展名映射 `.php`/`.java`/`.cpp`/`.cc` 在 04-review 恢复（本版早前删掉的悬空 `.java`→java 映射重新合法）。
- **新增框架叠加协议 + React / React Native / Vue 叠加层** (`rules/react/`、`rules/react-native/`、`rules/vue/`；`language-detection.md` 新增 "Framework overlay" 节)：加载模型增加依赖门控的第二维度——当 `package.json` 声明 `react`、`react-native` 或 `vue` 时，叠加目录**在语言规则之上额外**加载（语言规则仍然适用）。React Native 同时加载 `react-native/` 与 `react/`。Vue/Svelte/无依赖 Angular 项目不多加载任何东西——无叠加层即无噪音（0.45.0 拒绝 fastapi 的担忧由此化解：按依赖存在门控，而非把框架规则塞进语言目录）。`Rules loaded:` manifest 在 03-work 与 04-review 增加 `framework=<react|react-native|vue|N/A>` 维度。

测试：329 passing（1465 assertions）——+1 契约测试，逐锚基线证伪——每个正锚验证 HEAD 0 命中、每个负锚验证 HEAD 命中后消失、零永真锚（每轮审查员复核）+ 突变判别。`tsc --noEmit` 干净。

### 0.44.0 — 上游吸收：永真测试 + mock 漂移反模式、debug 脱敏、ADR 决策变化流程、GLOSSARY.md 规范名
- **术语表惯例切换为 `GLOSSARY.md` 规范名** (`skills/references/domain-language.md`、四个 stage SKILL.md、`context-glossary.md`、`requirements-template.md`、README/README_CN)：完成 0.43.0 的半成品——那次只加了兼容**读**，新建默认仍是 `CONTEXT.md`。现在 `GLOSSARY.md` 为规范名（mattpocock 改名理由——"CONTEXT" 撞 `AGENTS.md`/`CLAUDE.md` 系 agent 上下文文件，且撞 pi 自身 `context_handoff`/context pointer 词汇），多 context 索引为 `GLOSSARY-MAP.md`，指向各 context 的 `GLOSSARY.md`。新建术语表用 `GLOSSARY.md`；两名并存时优先 `GLOSSARY.md` 并标记重复；既有 `CONTEXT.md`/`CONTEXT-MAP.md` 布局继续可读——原地更新，不强制迁移。来源：mattpocock `domain-modeling`/`wait-what`（GLOSSARY-MAP bounded context 索引 + 通用语言用法）。
- **testing 规则新增测试反模式** (`rules/common/testing.md`)：新增 `Test Antipatterns` 节，定义 **Tautological（永真测试）**（断言用被测实现同款算法重算期望值——构造即通过、永远无法与实现分歧；期望值必须来自独立真值源：已知字面量、手工算例、规格）与 **Mock drift（mock 漂移）**（边界 mock 返回/抛出/写入真实依赖不会有的行为——测试套件通过与不存在的行为；mock 行为同样须来自录制响应、依赖文档/类型、契约测试）。均含 GOOD/BAD 对照。来源：mattpocock/skills tdd `tests.md`/`mocking.md` + `tdd-mock-drift` changeset（2026-11-27+ 窗口）；此前 `testing.md` 仅一行裸句（"Verify mocks are correct"），无失效模式定义。
- **debug 纪律强制脱敏** (`skills/03-work/references/debug-discipline.md`)：Phase 1 之前新增 `Redact` 节——本纪律会把命令、输出、捕获工件 paste 进 session、commit 和 PR，且 Phase 1 完成判据要求 paste loop 调用 + 输出，未脱敏输出是真实泄漏路径。每个 secret 以 `<REDACTED>` 代替；loop 对 env var 构建，使凭据留在环境而非展示物；捕获工件带 auth 头，只引用带信号的行；脱敏后不足以诊断时明说并问用户。来源：mattpocock diagnosing-bugs 的 Redact 节。
- **ADR 模板定义决策变化处理** (`skills/02-plan/references/adr-template.md`)：新增 `When a decision changes` 节——代码是 what 的真值源，ADR 补充 why。代码演进时：写新 ADR、把旧法列入新 ADR 的 Considered Options（"we did this, and dropped it, because..."）、删除旧 ADR（Git 留史）。同时删除不再满足三条件的 ADR。来源：mattpocock 的 `adr-when-a-decision-changes` changeset；此前模板无替代流程，陈旧 ADR 会持续累积。
- **拒绝清单留痕** (`docs/out-of-scope/2026-12-11-upstream-absorption-rejections.md`)：mattpocock/skills@main 全仓扫描（42 个 skill，窗口 `70c7fbbbe3`→main，36 commits）——结构性拒绝附先例指针（issue tracker 依赖、router/beta 桶）、定位不符（teach/wait-what/chief-of-staff/prototype/wizard/research-skill 形态）、边际价值不足项含 re-open 条件（completion-criterion 理论、hitl 模板、PR body 惯例、retro 环境分类法、Design It Twice、fog-of-war）。三项已吸收条目列出以防重复评估。
- 测试：327 passing（1301 assertions）——+3 锚（testing 反模式含独立真值源要求 + GOOD/BAD 对照；debug-discipline 脱敏 token；ADR 决策变化流程）。TDD 判别力经突变证明：改写真值源短语、`<REDACTED>` token、Git-keeps-it 子句各使新锚 RED 后恢复。`tsc --noEmit` 干净。

### 0.43.2 — CI 验证目标升级到 pi 1.10.0
- **devDependencies 升级 `^1.10.0`** (`package.json`)：CI 验证目标升到 pi 1.10.x。审计 1.8.0 → 1.10.0 破坏性变更 — 1.10.0 codemode `reachesTools` 不再返回工具（super-pi 全部工具启动时 `registerTool`，无 `tool_call` 内延迟注册，无需 `pi.registerPendingNamespace()`）；system prompt `model` section 随模型切换（super-pi 无 `before_agent_start`/systemPrompt 构建器）。`tsc --noEmit` 干净，324 测试全绿。peer 下限保持 `>=0.85.0`，`MIN_PI_VERSION` 不变。
- **`--mode json` 流在 1.10.0 实弹复验**：isolated_review 聚合假设成立 — 真实 spawn 的 `message_end` 带 `message.role: "assistant"`、`message.provider`、`message.model`、`message.usage`；事件类型集合与 `aggregateAssistantUsage()` 消费的一致。1.9.0–1.10.0 无形状变更。
- **免代码吸收的免费收益**：1.10.0 修复经 symlink/Windows 大小写重复加载同一 `AGENTS.md`（#13004 — 每会话省 context）；1.10.0 codemode 脚本不再启动前等待 MCP server，04-review codemode 逃生通道（`tools.isolated_review(...)`）启动更快；1.9.0 codemode 任意大小写/标点都能解析工具名，逃生通道对模型笔误更鲁棒。
- **不适用，grep 验证**：GPT-6.3 Astra / llama.cpp thinking levels / Google AI Ultra / Radius / OpenRouter `POST /images`（无 provider 引用），`pi.getAllTools()` `outputSchema` 与 `pi.appendUsage()` 变化（sink 是特性探测，未变），渲染性能（pi 内部）。

### 0.43.1 — pi 1.8.0 对齐：reviewer 用量记账、全输出丢失可见、被放弃分支摘要
- **reviewer 子会话成本现在进入主会话统计**（`extensions/ce-core/tools/isolated-review.ts`、`extensions/ce-core/index.ts`）：spawn 出来的 04-review reviewer（2-5 分钟、十几万 token）此前烧的 token 对主会话 footer 和 `/session` 统计完全不可见。`aggregateAssistantUsage()` 对 reviewer `--mode json` 流逐行求和每条 assistant `message_end` 的 usage，按 (provider, model) 分组；`runIsolatedReview` 跨 timeout 重试累计（每次尝试的 token 都真实花掉）且所有终态（completed/degraded/aborted）携带 `reviewerUsage`。工具把每组路由进 `pi.appendUsage()` — pi >= 1.8.0 官方点名 subagent 场景的 API — 经 feature-detect sink（`typeof pi.appendUsage === "function"`），0.85 peer floor 保持可加载：旧 pi 静默维持旧行为，用量仍在工具结果里报告。对畸形流的非有限数守卫。
- **截断后全输出存不上时现在明说**（`extensions/ce-core/tools/bash-output-filter.ts`、`extensions/ce-core/index.ts`）：pi >= 1.6.1 在截断输出保存失败（如 temp 目录满）时上报 `fullOutputError` — 此时 `fullOutputPath` 缺席，过滤提示静默省略任何指引。提示现在显示 `Full output could not be saved: <原因>`；path 与 error 同时在时 path 优先（陈旧 error 不得暗示文件不存在）。
- **分支摘要保留被放弃分支的原始请求**（`extensions/ce-core/tools/compaction-optimizer.ts`）：`COMPACTION_FOCUS_INSTRUCTIONS` 新增第 8 条 — 原样保留原始请求加放弃原因，`/tree` 续跑永不再重问用户。pi 1.8.0 起生效（被放弃的 user/custom 消息进入 `preparation.entriesToSummarize`）；旧 pi 上为无害 no-op 指令。
- **devDependencies 升至 `^1.8.0`**（`package.json`）：CI 现按 pi 1.8.x 验证。1.6.0 → 1.8.0 breaking 已审计 — `getShellConfig()` env 传输（仅 Windows，未使用）、`SessionManager.open` sessionDir 默认（未使用）、OpenRouter image API 重命名（未使用）；pi 1.8.0 下 `tsc --noEmit` 干净、全套测试绿。peer floor 保持 `>=0.85.0`，`MIN_PI_VERSION` 不变。白損收益：skill 内存修复（#12649）、`!!` context 估算修复（#12513）、`/tree` 摘要修复（#12576）、cross-spawn/minimatch 安全更新。
- **isolated_review 直连派发失败的自愈指引**（`skills/04-review/SKILL.md`）：直连调用连续 2 次未发出（模型生成层退化为 no-op 工具调用，非扩展错误）→ 立即改走 codemode `tools.isolated_review`，禁止第三次直连重试。源自 2026-12-04 复盘：10 轮连续退化为 bash 占位后才切 codemode 成功；session 文件证据定位根因在模型生成层（76 bash / 0 isolated_review toolCalls），非 super-pi / pi 缺陷。
- 测试：324 passing（1287 assertions）— bash-filter fullOutputError +2 锚点、aggregateAssistantUsage +4 锚点、appendUsage sink +3 锚点（completed 路由 / 无 sink 兼容 / degrade 永不调用）、被放弃分支指令 +1 契约、派发自愈指引 +2 锚点。TDD 判别力用 mutation 证明：删 fullOutputError 分支、跳 sink 循环、删第 8 条、删自愈指引各自令新测试变红再还原变绿。`tsc --noEmit` 干净。隔离评审：0 high / 0 moderate / 3 low（enoent 重试后丢已累计 usage、内联类型 7 处重复、CHANGELOG 计数不准，均已修复后复绿）。

### 0.43.0 — 上游吸收：符号名引用、多守卫证明、词汇表定义内术语关系
- **Solution 文档按符号名引用代码，禁 `file:line`**（`skills/05-learn/SKILL.md`、`skills/05-learn/references/overlap-rules.md`）：solution 文档引用函数/类/config key + 文件路径；仅当行文明确标注 pre-fix 状态（如 bug 原始位置）时才允许行号。Retirement 判定按引用的符号名对照当前代码树 — 引用行号本身永不算漂移证据，因为无关编辑也会移动行。源自 [compound-engineering-plugin #2086](https://github.com/EveryInc/compound-engineering-plugin/pull/2086) + [#2088](https://github.com/EveryInc/compound-engineering-plugin/pull/2088)：上游每次 refresh 都因无关编辑改写行号，2 行文件上的 `:500` 引用静默通过校验。
- **调试纪律新增多守卫证明**（`skills/03-work/references/debug-discipline.md` Phase 5）：回归测试守护的性质依赖多个守卫时，逐个**单独**破坏每个守卫（破坏→看红→恢复→下一个）才能信任证明 — 一次红只证明一个守卫；单守卫性质维持一次破坏规则。与 0.41.0 的 mutation 落地证明同族同落点。源自 [compound-engineering-plugin #2078](https://github.com/EveryInc/compound-engineering-plugin/pull/2078) — 第二个守卫未被测试覆盖时，删掉它全部检查照样绿。
- **词汇表定义内术语关系**（`skills/01-brainstorm/references/context-glossary.md`）：定义内提到另一术语时加粗（`**Term2**`）并让句子说明两者关系；既有 `## Relationships` 节与 `CONTEXT-MAP.md` 多上下文约定原样保留。源自 [mattpocock/skills #1485](https://github.com/mattpocock/skills/pull/1485)，保持自包含词汇表副本与上游现行格式兼容。
- 扫描全部九个致谢上游仓库（窗口 2026-10-10 → 2026-11-28）。两项延期（含重开条件）与七项拒绝（含逐项理由）全部记录在 `docs/out-of-scope/2026-11-28-upstream-absorption-deferrals.md`：compound #2093 stale 标记（第三态 vs keep/delete 二态；上游自身 eval 实测增益小）、superpowers #2644 空问题判据（premise-challenge 的推荐答案机制已是结构化等价物）、superpowers v7.0.1 compaction 重构（针对 Claude Code 20k 截断，pi 无此机制）、compound #2101 stdin 提交（pipeline 不代执行 commit）、open-code-review 语言规则扩张（0.35.0 六语言裁剪）、gstack prompt-router 修复（0.42.2 首输入载体已覆盖同类）、agent-skills/ECC 自身机制修复、ponytail v5.3.x 平台修复。
- 测试：314 passing（1252 assertions）— 05-learn overlap 契约 +3 引用纪律锚点、debug-discipline 契约 +2 多守卫锚点、新增 context-glossary 契约测试（定义内关系 + Relationships 节保留断言）。`tsc --noEmit` 干净。隔离评审第 1 轮：0 high / 1 moderate（已修：U3 锚 `**Term2**` 命中 main 基线非真 RED，改锚为变更独有短语并经 `git show main:` 验证判别力）/ 0 low。

### 0.42.2 — 阶段路由兼容 pi `@file` 载体 + headless 路由诊断
- **`/skill:` 路由现在支持唯一 `pi -p @file` 载体**（`extensions/ce-core/utils/stage-routing.ts`、`extensions/ce-core/index.ts`）：pi 会把 `@file` 参数包装成 `<file name="...">` 加围栏正文的附件形态再作为首条 user 消息，input hook 的 `^/skill:` 前缀匹配对文件载体永不命中——某编排器（PU devloop daemon）全部阶段静默跑在启动默认模型上两天。现在仅当整条输入是单个完整单层包装且 body trim 后以 `/skill:` 开头时才剥一层包装解析；嵌套/多重/畸形包装、前后缀散文、参考附件内的 `/skill:` 示例文本全部拒绝（不做正文扫描）。载体解析 opt-in（`allowFileCarrier` 默认 `false`），input hook 仅在会话首条 user 输入时开启（`getBranch()` 无既有 user 消息），后续附件保持为数据。
- **路由通知在 headless 模式下可观测**（`stage-routing.ts`）：原 `shouldNotifyRouting` 只认 tui/rpc，print/json 吞掉所有警告——无效 modelStrategy、模型不存在、缺 API key、未知 thinking 档位——失效完全不可见（本 bug 隐藏两天的直接原因）。通知现按模式分流：tui/rpc 保持 `ui.notify`；print/json 每条通知写一行 JSON 到 stderr（source/event/stage/level/message 字段），stdout 保持应答流（pi headless 会经 `takeOverStdout` 把扩展 stdout 重定向到 stderr，stderr 是唯一正确诊断通道）。
- **已知限制已文档化**（README、README_CN、pipeline-config）：显式 `--model`/`--thinking` CLI 参数仍不会钉住会话以免受阶段路由影响；必须保持 flag 权威的编排器应去掉 `/skill:` 前缀或从 `modelStrategy` 移除该阶段。
- **文档同步 pi >= 1.5.1 默认值**：pi 1.5.1+ 的 `cacheWarming` 默认改为 `"idle"`——是此前推荐的 `"streaming"` 的超集（活跃运行期间保温 + run 间最长 30 分钟）——当前 pi 无需任何配置；README/README_CN/pipeline-config 的设置指引现仅针对更老版本。
- 测试：313 passing（1242 assertions）——新增 33 项 stage-routing 测试（包装正例、10 个畸形/参考负例、首条 user 守卫、steer/extension 跳过、幂等、stderr JSON schema 且 stdout 零写入、tui/rpc 不变、CRLF、安全默认值）。真实 pi 1.5.2 CLI 验证：10/10 smoke 矩阵（print/json × argv/单文件/参考文件/多文件/警告），隔离 `PI_CODING_AGENT_DIR` + 桩 provider，探针在 provider 请求前拦截。`tsc --noEmit` 干净。隔离评审：0 high / 1 moderate（文档缺失，已修）/ 3 low（已修：安全默认值、共享前缀谓词、CRLF 测试）。

### 0.42.1 — 评审第 1 轮修复：notice 路径转义 + 边界测试
- **过滤提示路径内嵌引号已转义**（`extensions/ce-core/tools/read-output-filter.ts`）：0.42.0 给恢复提示加了引号（`bash cat "docs/my settings.md"`）但未转义路径内的 `"`，名为 `docs/a"b.md` 的文件提示仍不可照用。现先转义再包引号（`bash cat "docs/a\"b.md"`）。此为隔离评审第 1 轮 LOW-1 发现在 tag 之后只落在 main、缺席已发布包——本 patch 即同步。
- **边界测试落地**（仅仓库，`tests/` 不进 npm 包）：0.42.0 测试套件缺的两条 plan 明列场景（MOD-1）— 未闭合 frontmatter 整文件保留、列表后 4 空格段落续行不误判为缩进代码 — 以及两个结构测试的 `filtered` 状态断言（LOW-3）。仓库测试 280 passing（1163 assertions）；`tsc --noEmit` 干净。
- LOW-2（filterMarkdown 长度 vs <50 行仓规）维持评审裁决延后。无其他行为变更；相对 0.42.0 的运行时差异仅转义一行。

### 0.42.0 — read 过滤器结构块保真：表格 / frontmatter / 缩进代码
- **Markdown 结构块不再被当段落截断**（`extensions/ce-core/tools/read-output-filter.ts`）：`filterMarkdown()` 把表格行、frontmatter、4 空格缩进代码块当普通段落，「段落」第 3 行之后全部静默丢弃。实测 11.5KB 配置表文档：120 行数据只剩 1 行（丢失 >97%），且省略标记严重低估损失 — 模型随后基于一份已不存在的配置表推理。三类结构现在识别为块并整块保留：`|` 开头的表格连续块、文件头 `---`…`---` frontmatter（未闭合则整文件保留）、空行后开始的缩进代码块（按 markdown 规范它不能打断段落或列表项，列表续行不受影响）。
- **大表格文件走既有 <20% gate 返回原文，而不是被摧毁**：表格保留后纯表格文件压缩不足，`filterReadOutput` 返回原文（`strategy: none (markdown: filtering insufficient, <20% reduction)`）— 兑底正确而非静默截断。混合文档（表格+散文）仍压缩，表格完整。
- **过滤提示路径加引号**（`appendFilterNotice`）：恢复提示原是 `bash cat docs/my settings.md` — 带空格路径不可用。现在输出 `bash cat "docs/my settings.md"`。
- **测试去空过化**（`tests/read-output-filter.test.ts`）：11 个测试中 9 个把断言包在 `if (result.filtered)` 里而 fixture 根本没跨过触发阈值 — 包括 2026-04-25 修复时加的两个列表保留测试，即该回归保护从未真正执行过。所有条件断言改为无条件，fixture 尺寸调整为真实触发各策略。调整过程中发现并记录两个隐性 fixture 陷阱：注释行 padding 永远不压缩（注释始终保留）；fixture body 里的字符串 `todo` 会命中 `\bTODO\b/i` 保留规则，两者都会让 <20% gate 静默接住。
- 已知相邻问题，本次不变更：`bash-output-filter.ts` 自己的提示（`Full output: ${fullOutputPath}`）存在同样的未引号路径模式；修复需另行验证后单独变更。
- 测试：277 passing（1150 assertions）；`tsc --noEmit` 干净。真实 pi 会话活体验证（本地构建，`pi -ne -e`）：9.6KB/120 行表格文档不过滤全行返回；18.7KB 散文文档仍正常过滤（18.3KB → 11.8KB）且提示正确引号带空格路径。

### 0.41.1 — CI 验证环境升级到 pi 1.4.0
- **devDependencies 升到 `^1.4.0`**（`package.json`）：CI 现在针对 pi 1.4.x 验证。1.0.3 → 1.4.0 全部变更已审计，确认不影响 super-pi：`tsc --noEmit` 干净，pi 1.4.0 实测 270 测试全绿。
- **审计过的 breaking，均不影响本项目**：1.0.3 Azure provider 改名（未使用）、1.2.0 `before_agent_start` messageType union（super-pi 未注册该 handler）、1.2.0 theme schema 迁移（未随包发 theme）、1.2.0 `pi mcp list --json` resources 形状（未使用）、system 消息 `replace` 字段移除（代码只用 `String.prototype.replace`）。
- **`--mode json` 事件流在 1.4.0 重新验证**：isolated_review 的假设成立 — `message_end` 带 `message.role`/`content[].type`、`tool_execution_start|end` 形状不变；`tool_execution_end` 新增 `durationMs`（纯新增，忽略即可）。bash/read 过滤器消费的 `tool_result` 形状（`content` 文本块、`input.command`、`details.fullOutputPath`）不变。`SessionBeforeTreeResult.customInstructions`/`replaceInstructions` 原样导出。
- **文档同步到 pi 1.4.0 语义**：`skills/references/pipeline-config.md` 说明 `compaction.modelOverrides.reserveTokens` 现在只决定自动 compaction 触发时机（summary 请求改用模型 output limit，长 summary 不再撞 token 上限 — 也消除了我们注入的 branch-summary focus instructions 的旧失败模式）；`docs/bug/ask-user-question-parallel-call-silent-failure.md` 上游状态更新为 pi 1.4.0 已修复（#11166）— 串行化队列保留，继续服务 pi ≥ 0.85 旧版与 `ctx.ui.select` fallback 路径。
- **pi 1.4.0 免费收益，零代码改动**：恢复 session 后 extension 工具保持激活（#11062 — super-pi 工具在 1.4.0 上 session 恢复后不再失效）；branch summary 不再因固定输出上限失败（#9512 — 利好 `session_before_tree` focus instructions）；并发 extension dialog 改为排队不再死锁（#11166）。
- 无运行时代码变更 — floor 保持 `pi ≥ 0.85.0`，`MIN_PI_VERSION` 不变。
- 测试：270 passing（1085 assertions）；针对 pi 1.4.0 `tsc --noEmit` 干净。

### 0.41.0 — 上游吸收：计划范围纪律、mutation 落地证明、GLOSSARY.md 兼容
- **计划范围纪律**（`skills/02-plan/SKILL.md`）：unit 只加需求点名的东西 — 不加没人要的 guards、retries、modes、kill switches、runbooks；不偷偷缩水用户点名的功能。源自 [compound-engineering-plugin #1800](https://github.com/EveryInc/compound-engineering-plugin/pull/1800) — 盲评实测 Claude 计划中 speculative mechanisms 减约 40%，功能缩水事故归零。
- **Mutation 落地证明**（`skills/03-work/references/debug-discipline.md` Phase 5）：通过修改代码/fixture 强制制造 RED 时，先 `diff` 对照未改副本证明 mutation 真的落地再信这个红。源自 [mattpocock/skills #1209](https://github.com/mattpocock/skills/pull/1209) — 真实事故：`sed -i ''` exit 0 但什么都没改，agent 仍报告已 mutation 验证。
- **GLOSSARY.md 兼容读取**（`skills/references/domain-language.md`，全部消费 stage）：mattpocock/skills 已全仓把 `CONTEXT.md` 约定改名 `GLOSSARY.md`，`CONTEXT-MAP.md` 同改 `GLOSSARY-MAP.md`（[#876](https://github.com/mattpocock/skills/pull/876)）— 用他们 skill 的仓库现在带着 super-pi 发现不了的词汇表。词汇表读取现在在 01/02/03/04 与多上下文 map 全部认双名（两者都存在时优先 `CONTEXT.md` 并标记重复）；新建仍默认 `CONTEXT.md`。不做改名 churn。被拒吸收的完整理由落在 `docs/out-of-scope/2026-10-10-upstream-absorption-rejections.md`，后续 02-plan 扫描可命中。
- 扫描了 0.40.1 以来全部九个致谢上游仓库；其余均按极简原则拒绝并记录理由：superpowers v7 重写 brainstorming（skip-offer 已由 skill 触发条件承担；builder check 与 CEO Review 重复；visual companion 与 token 成本方向冲突）、compound #1839 CODING_STANDARDS.md 与 mattpocock #1208 standards 文件搜索（super-pi 的 `rules/` 项目级覆盖机制已是同一理念的实现）、ponytail 5.0 重建（形态不匹配；其"每次回复以未检查项收尾"已记录但未采纳）、mattpocock #1193 问句措辞（premise-challenge 的推荐答案机制已是更结构化的等价实现）、zoom-out/caveman（feature 分支实验品，未进 main）。
- 测试：270 passing（1085 assertions）+8 contract 锚点（范围纪律、mutation 证明、GLOSSARY 兼容含逐 stage 覆盖）；`tsc --noEmit` 干净。隔离 review 第 1 轮（0 high / 1 moderate / 2 low）在条目定稿前驱动三处修复：逐 stage GLOSSARY 兼容（03-work/04-review + domain-language per-skill 清单）、`GLOSSARY-MAP.md` 多上下文兼容、被拒吸收理由从 CHANGELOG 散文移入可 grep 的 `docs/out-of-scope/` 条目。

### 0.40.1 — CI 验证环境升至 pi 1.0.2
- **devDependencies 升 `^1.0.2`**（`package.json`）：CI 改在 pi 1.0.x 上验证。0.86 以来的全部 breaking（0.87.0 的 `SessionManager` canonical context、`ContextEditEntry`、actionable `turn_end` 边界；0.99.0 的扩展包依赖告警）验证均不影响 super-pi：1.0.2 下 `tsc --noEmit` 干净、270 测试全绿。
- **`--mode json` 事件流在 1.0.2 实测复验**：isolated_review 依赖的假设（`message_end` 的 `message.role`/`content[].type`、`tool_execution_start|end`）在真实 spawn 下不变；bash/read 输出 filter 消费的 `tool_result` 事件形状（`content` 文本块、`input.command`、`details.fullOutputPath`）在发布类型中也未变。
- 无运行时代码变更 — floor 保持 `pi ≥ 0.85.0`，`MIN_PI_VERSION` 不变。
- 测试：270 passing（1077 assertions）；pi 1.0.2 下 `tsc --noEmit` 干净。

### 0.40.0 — 对齐 Pi 0.86：强制 pi ≥ 0.85 floor + context_handoff 实测 context usage
- **peer floor 提到 `>=0.85.0`**（`package.json`）：isolated_review 自 0.39.0 起就要求 pi ≥ 0.85（live progress 依赖 `--mode json` 的 `tool_execution` 事件流），但声明的 peer floor 仍允许 0.79.10+——老版 pi 能正常装、扩展正常加载，isolated_review 却永远 degraded（`spawn_error: version`）。现 floor 与运行时 gate 一致；新增回归测试 import `MIN_PI_VERSION`，floor 一旦落后 gate 即测试失败，并断言 `pi-tui` floor 与其保持 lockstep。README 已注明最低版本（`pi update` 升级）。
- **devDependencies 升 `^0.86.0`**：CI 改在最新 pi 上验证；0.86.0 的三个 breaking（`details` 限 JSON、`TranscriptContext`、`user_bash` fail-closed）已验证不影响 super-pi（0.86.0 下 `tsc --noEmit` + 全量测试绿）。
- **`context_handoff` 接入实测 context usage**（`extensions/ce-core/tools/context-handoff.ts`、`index.ts`）：`contextHealth` 原先纯靠 agent 自评。save 现在自动接收 `ctx.getContextUsage()`（新的可选 `contextUsage` 参数可覆盖）：agent 未传 `contextHealth` 时按实测百分比自动评级（<50 good / 50–75 watch / 75–90 heavy / ≥90 critical）；显式传入的 `contextHealth` 永远优先，实测值降级为 evidence 记录。`tokens: null`（刚 compact 完）回落 `watch` 默认而非瞎猜。新字段 `contextHealthSource`（`measured`/`explicit`/`default`）与 `contextUsage` 在 state 与所有读操作中 round-trip。
- **pi 推荐配置写入文档**（`skills/references/pipeline-config.md`、README 中英）：`cacheWarming: "streaming"` 在长工具执行与 2–5 分钟 isolated_review 阻塞期间保住 prompt cache（pi ≥ 0.86），附 per-model `compaction.modelOverrides` 示例。
- 测试：270 passing（1077 assertions）+10；pi 0.86.0 下 `tsc --noEmit` 干净。

### 0.39.2 — ask_user_question 选项不再被工具层预截断到 60 列
- **「选项仍被截断」的根因**：0.25.0 的缓解措施在工具层（`toOptionDisplayLabel`）把每个选项标签预截到 60 终端列，早于任何渲染器见到终端宽度——custom 可滚动选择器本应在 `render(width)` 按真实宽度截断，但文本在上游已被破坏，宽终端也只能显示约 60 列后接 `…`。
- **截断权移交给持有宽度的渲染层**（`extensions/ce-core/tools/ask-user-question.ts`、`extensions/ce-core/index.ts`）：`AskUserQuestionUi` adapter 现在声明可选 `maxLabelWidth`——内置 `ctx.ui.select()` 回退设为 60（其渲染器会折行、破坏一行一选项布局）；custom 可滚动选择器不设，标签完整到达、按实际终端宽度在绘制时截断。Label→原文映射在截断后计算，回退答案仍能映射回完整选项文本。
- **标签归一化在无 `maxWidth` 时保留完整首行**（`toOptionDisplayLabel(option, maxWidth?)`、`normalizeQuestionOptions(options, maxWidth?)`）；全部宽度测量语义（CJK/emoji = 2 列、grapheme 安全截断）不变，改为通过显式宽度测试覆盖。
- 测试：260 passing（1041 assertions）+5；`tsc --noEmit` 干净。

### 0.39.1 — isolated_review 进度覆盖工具执行阶段
- **纯工具执行段不再冻结 UI**（`extensions/ce-core/tools/isolated-review.ts`）：实时进度原先只认 assistant `message_end` 文本，spawn 出的 reviewer 花几分钟调工具（读 diff、rg、加载规则）期间零输出——主 TUI 中途看似卡死。现 `tool_execution_start` 流式推单行预览（`tool read: <path>`、`tool bash: <command>`），`tool_execution_end` 仅报失败；成功结束保持静默免噪。
- **Args 预览**：优先取主参数（`file_path`/`path`/`command`/`query`/`pattern`/`url`/`skill`），拍平单行，120 字符截断。
- 实跑验证：进度随 reviewer 工作实时落地（`tool bash: …` → `tool read: …` → 最终文本），不再只在消息边界跳动。
- 测试：256 通过（1026 断言）+6；`tsc --noEmit` 干净。

### 0.39.0 — 终端正确截断 + isolated_review 实时进度与 abort 证据
- **按终端列宽截断选项**（`extensions/ce-core/tools/ask-user-question.ts`）：`toOptionDisplayLabel` 原按 UTF-16 `.length` 计量，60 个汉字（120 列）直接冲破上限照旧溢出。现改用 pi-tui `visibleWidth` 按列宽计量（汉字/emoji = 2 列），并按 grapheme 粒度（`Intl.Segmenter`，无则回退 code point）切分——ZWJ emoji 家庭跨截断点时整存整弃，不再留悬空连接符。pi-tui 自带 `truncateToWidth` 弃用：输出包 ANSI 码，会污染兼作 map key 的 label。
- **Prompt 合同根治**（`skills/01-brainstorm/SKILL.md`、`skills/02-plan/SKILL.md`）：0.34.0 起规则*要求*把 `✓ 推荐` 前缀和一句理由塞进选项本身——模型照办，超长选项设计上必然产生，每问必截。现推荐及理由写入 `question` 正文另起一行（`✓ 推荐「X」：<理由>`），selector 完整换行渲染永不截断；选项保持短 label（≤ 20 字）。
- **isolated_review 实时进度**（`extensions/ce-core/tools/isolated-review.ts`、`index.ts`）：工具阻塞 2-5 分钟零可见输出，abort 是唯一不写 findings 不带原因的出口。`onUpdate` 现全链转发（registerTool → tool.execute → runIsolatedReview → runOnce）：spawn 即推带预期耗时的启动消息，reviewer 每条 assistant `message_end` 流式推单行预览到主 TUI。
- **Abort 证据落盘**：abort 后写入 findings 文件（`isolation: aborted` + 耗时 + reviewer stderr 尾部）；结果携带 `findingsWritten`/`elapsedMs`，summary 变为 `aborted after Ns (abort signal); evidence at <path>`。aborted 自动降级被有意否决——打断是用户的阀，不是重启第二个长时 review 的触发器。
- 测试：250 通过（1013 断言）+7（列宽/grapheme/混排截断、进度上报、abort 证据、onUpdate 转发与注册契约）；`tsc --noEmit` 干净。CHANGELOG.md 历史条目英文化。

### 0.38.0 — ask_user_question 选择器体验：数字键快选、transcript 回看、富选项
- **数字键 1-9 直选**：选项带 `1. ` `2. ` 前缀，按数字键立即选中（单键正则守卫），免去反复箭头导航。社区贡献 PR #16。
- **Ctrl+] transcript 回看**：折叠为单行提示（问题首行摘要），可回看终端里 agent 的前置分析再作答；Esc 恢复对话框而非取消（防误触丢上下文）；提示前置防窄终端截断。
- **富选项**：支持 `{ label, description }` 对象，渲染为 `label — description`，LLM 只收干净 label。字符串选项完全兼容。
- **Enter 兼容 `\r`**（部分终端发送 CR）。
- 测试：243 通过（992 断言）+7；`tsc --noEmit` 干净；merge 实测干净。

### 0.37.0 — 隔离审查：04-review 独立 session 执行，消除 author bias
- **隔离审查**（`isolated_review` 工具，ce-core）：04-review 先 spawn 零 author 上下文的 fresh pi session（`pi --mode json --no-session -p`）执行审查，阻塞等 findings artifact 回传主链。同 session 自审的 self-consistency 偏见从结构上消除，而非靠 prompt 纪律对抗。注册工具：11 → 12。
- **Reviewer 只审不修**：spawned reviewer 产 findings，修复责任在主链。身份约束在打包 prompt 资产：不修代码、findings 写指定路径、不链 05-learn、完整 rules 加载。
- **Fix loop 语义重写**：cap 2 轮为上限非配额（任一轮全绿提前终止）；重审触发 = 存在 P0 或上轮 P1 有待验修复 diff，纯 P2 不进 loop；重审为增量 spawn（上轮 findings + 修复 diff）；cap 耗尽仍有 P0/P1 → 停线交付末轮 findings + 完整 findings chain。
- **降级契约机器可读**：spawn 失败四分类（`cli_not_found` / `version` / `timeout` / `child_failed`）降级为同 session 审查，findings frontmatter 写 `isolation: degraded` + `spawn_error`——下游可辨识低置信证据；确定性失败直接降级，超时重试 1 次再降级；degraded 下 loop 语义不变。
- **Live 验收**：埋雷 diff（off-by-one）隔离审 89.1s 抓到 P0；本 feature 自审 3 轮实证全部机制——round 1 抓 6 findings、round 2 增量审抓到修复引入的回归（Bun 专属 `import.meta.dir` 在 pi Node+jiti 运行时全灭 12 工具、bun test 全绿掩盖）、cap 停线 valve 触发、round 3 全绿提前终止。修复：`import.meta.dirname`（三运行时安全）、stderr tail 诊断、AbortSignal 透传。
- 测试：236 通过（967 断言）+19；`tsc --noEmit` 干净；pi 真实加载验证通过。

### 0.36.0 — pipeline 自动串联：一个入口直达 05-learn，worktree 移出主流程
- **自动串联**：stage 过 gate 后同 session 自动执行下一 stage（read 下一 SKILL.md 并执行）：01→02→…→05，四阀全链沿用。仅两处确认：01→02 requirements 批准（既有）、02→03 work gate（review 选项折叠，预选 ✓ 开工）。05-learn 为 terminus，输出终局 summary。
- **修复闭环**：04-review P0/P1 findings 当轮就地修复 + 复审；连续 2 轮仍有 P0/P1 阀停问人（取代原 max 3 iterations，全仓 cap 唯一）。
- **worktree 出清主流程**：02-plan advisory、03-work worktree 规则、06-next 推荐链及 references 全部移除；`07-worktree` 保留为纯独立 skill，仅显式 `/skill:07-worktree` 触发。
- **铁律固化**（AGENTS.md）：铁律 1 减负不增负；铁律 2 极简非必要不增溢；验收以实测为准（未实测即未实现）。
- 测试：217 通过（904 断言），新增 3 个契约测试（串联指令存在性、worktree 缺席性、共享条款）防静默回退。

### 0.35.0 — 极简减法：rules 语言层砍至 6 层，移除 pattern_extractor（破坏性变更）
- **BREAKING：移除 8 个低频语言规则**（`rules/`）：删除 dart、java、kotlin、swift、csharp、cpp、perl、php 目录（约 3400 行）。内置层收敛为 common + TypeScript、Python、Go、Rust、Web。需要其他语言的项目：在项目级 `rules/language-detection.md` 标记表加一行 + 自带规则目录（追加 + 同名覆盖；加载行为不变）。文档已同步：README/README_CN 语言列表、`rules/README.md` 结构图、03-work SKILL 内置检测表。
- **BREAKING：移除 `pattern_extractor` 工具**（ce-core）：extract/categorize 两步仪式重复了 LLM 的原生能力——05-learn 现在直接读既有 solution 文档扫描（两个工具调用 → 一个流程步骤）。注册工具：12 → 11。
- **去重**：`solution-search.md` 在 02-plan 与 04-review 的 references 下逐字节相同——移入共享层 `skills/references/`，两个 skill 统一指向。
- **审核修复**：README/README_CN skill 表不再列 `pattern_extractor`；测试数快照更新；`public/token-cost-evaluation.md` 保持 0.24.0 基线快照原状（未动）。
- 测试：214 通过（892 断言），0 回归；`tsc --noEmit` 干净；npm pack 115.2 kB / 108 文件。

### 0.34.0 — 交互不对称：前端问得准，后端不问
- **每问必带推荐答案**（`skills/01-brainstorm/SKILL.md`、`skills/02-plan/SKILL.md`）：两 skill 现在要求每次 `ask_user_question` 有且仅有一个 `✓ 推荐` 前缀选项外加一句推荐理由——缺失推荐属阻断违规。此前该纪律只存在于 `premise-challenge.md`（0.28.0 起），主流程提问（模式选择、CEO Review）无推荐。
- **CEO Review 按变更规模推荐**（`skills/02-plan/SKILL.md`）：小/安全变更 → A（Just go），跨切面/高风险变更 → C（Strict Review）。
- **03-work 连续执行**（`skills/03-work/SKILL.md`）：units 之间不停顿——进度入 `session_checkpoint`，结束时一次性报告。仅四个枚举安全阀可停问：(1) 无法自愈的 stop-the-line 失败，(2) 同一单元 3 次失败上限，(3) 破坏性/不可逆操作（delete、overwrite、force-push、无 undo 路径），(4) spec 歧义/plan 缺口——记 blocker、问人、绝不猜。设计哲学：前端（01/02）问得少而准；后端（03）不问——除非硬阀触发。
- **大任务 worktree advisory 前移至决策点**（`skills/02-plan/SKILL.md`）：定稿 units ≥ 5 或 files ≥ 8 的 plan 时，02-plan 追加一行提示——"Large task — recommended: run `/skill:07-worktree` first for isolation, then `/skill:03-work`." 提示恰好落在用户决定是否启动 03-work 的位置，操作时间无限，且明确给出推荐动作序列。（初版放在 03-work 内 task_splitter 之后，显示与执行同一口气——没有操作时间的提示等于噪音；已前移到用户必经的 gate 上。plan 产物常未提交，自动路由进新建 worktree 仍然不做。）
- **100 行护栏触发且未被放宽**：加规则使 03-work SKILL.md 触及 ≤100 行契约上限；Error compaction 节 4 条压 2 行，四点语义全保留。护栏未放松。
- **CEO Review 证明价值**：抓到一次真实转写丢失——brainstorm 的第 4 阀在 plan 里漏掉。已沉淀为 solution artifact（`docs/solutions/workflow/…`，本地 docs 不随包发布）。
- **worktree git 前置检测**（`skills/07-worktree/SKILL.md`）：`create` 依赖 git——用 `git rev-parse --is-inside-work-tree` 验证；失败则告知用户原因并停止。
- **测试**（`tests/skill-contracts.test.ts`）：+14 条契约断言，锚定推荐答案规则、四阀枚举、advisory 阈值。219 tests passing，904 assertions，0 回归。

### 0.33.2 — 发布 0.33.1 内容 + out-of-scope 惯例文档入包
- v0.33.1 从未发布到 npm：tag 推送后 CI 才抓到回归——`docs/` 已取消跟踪，但 contract test 仍读取 `docs/out-of-scope/README.md`，干净 checkout 上该文件不存在。本版发布相同内容外加：
- **out-of-scope 惯例文档入包**（`skills/05-learn/assets/out-of-scope-convention.md`）：05-learn 引用的惯例文档从 `docs/out-of-scope/`（现已完全本地化/取消跟踪）移入 skill 的 assets——随 npm 安装分发，contract test 改从产品归属地读取。实例决策记录仍留本地。
- 测试：同一套件，干净 checkout 上恢复绿色。219 tests passing，890 assertions，0 回归。

### 0.33.1 — 05-learn 兑底 Close + public/ 资产拆分
- **05-learn 兑底 Close**（`skills/05-learn/SKILL.md`）：跳过 04-review 的路径（纯文档工作、小修直提、review 中断）会让 plan 卡在 `executing`——非终态、消费端门禁不可见，直到周期性 WARN 才被发现。05-learn 现将这类 plan 翻 `done` 并移入 `docs/plans/archive/`——与 04-review 第 6 步 Close 同语义，幂等（已归档的 plan 不在 `docs/plans/`，自然空操作）。双层关单：正常路径 04-review 主责，跳过路径 05-learn 兑底。
- **public/ 白名单目录**（仓布局）：刻意公开的资产（logo webp/png、token 成本评估）移入 `public/`；`docs/` 完全本地化（brainstorms/plans/solutions/reports/out-of-scope）并取消跟踪。README logo 路径已更新。npm 包内容不变（`files` 从未包含 docs/）。
- **测试**：+2 contract 断言（兑底句 + 归档路径），突变验证。219 tests passing，890 assertions，0 回归。

### 0.33.0 — plan 状态头：跨 02/03/04 的机器可读生命周期
- **每个 plan 出生即带状态头**（`skills/02-plan/references/plan-template.md`）：模板自带 `> Status: draft` + 封闭词表注释（draft → ready → executing → done → deprecated）。此前 plan 状态全靠 agent 临场发挥——野外四种方言并存，完成的 plan 没有机器可 grep 的完成信号（下游仓曾积压 91 份完成 plan 无归档触发）。
- **生命周期规则，每 skill 一句话**：02-plan 创建写 `draft`、定稿翻 `ready`（Core rule 5）；03-work 执行前翻 `executing`（Core rule 6）；04-review findings 全清+测试绿时翻 `done` 并移入 `docs/plans/archive/`（Handling findings 第 6 步 "Close"）。`deprecated` 由人裁决。无新文件、无新流程步骤、无新 artifact 类型。
- **done 落在 04-review，不是 05-learn**：plan 生命周期止于实施验收；05-learn 的 solution artifact 是旁路知识沉淀。04-review 在强制 handoff 链上（03 → 04），05-learn 可整段跳过——把归档挂在可跳环节正是 91 份积压的成因。返工自洽：03-work 执行时自动翻回 `executing`。
- **Architecture decisions 标题强制保留**（`plan-template.md`）：无决策时须在原标题下写 "No ADR-worthy decisions" 而非删除标题——存量 32 份 plan 中 28 份静默删了标题，破坏 grep 式 ADR 审计。
- **测试**（`tests/skill-contracts.test.ts`）：+4 断言锚定状态头与封闭词表（跨 02-plan/03-work/04-review）。突变验证（还原 02-plan 改动会使套件变红）。219 tests passing，888 assertions，0 回归。

### 0.32.0 — rules 加载强制化：blocking 步骤 + manifest + 项目级语言扩展
- **Rules 加载成为可见的 blocking 步骤**（`skills/03-work/`、`skills/04-review/`）：原先 "加载项目 rules" 只写在 Core rules 散文区，实际执行中常被静默跳过——agent 直接开始实现/评审，没读任何 rule 文件。现改为编号 blocking 步骤（"无 manifest 不实现/不出 findings"），内联语言映射（砍二跳引用），且必须在产出任何代码/finding 前输出单行 manifest（`Rules loaded: language=… (via …), common=…, lang=…, web=…`）。用户终于能看到 rules 是否真的加载了。
- **同会话重复进入不再重读**：transcript 中已有同语言 `Rules loaded:` manifest 时跳过重读——同一对话内多轮 03-work/04-review 不再重复支付 token 成本。跨会话仍需重读（新上下文无 manifest，必要成本）。
- **悬空引用修复**（`skills/references/pipeline-config.md`）：两个 skill 都引用了 "pipeline-config.md 里的 completion checklist"，但该段落从未存在。现已补上（rules manifest / workflow 步骤 / artifacts / 验证证据 / status blocks 五项），并对无 rules 加载步骤的阶段豁免首项。新增 contract test 锁定引用完整性——该悬空引用存活多个版本，正是因为没有任何断言。
- **项目级语言扩展点**（`skills/references/language-detection.md` + 两个 skill）：项目可支持内置 13 语言之外的语言——加 `{repo-root}/rules/<lang>/` 目录 + 在 `{repo-root}/rules/language-detection.md` 加一行标记映射。合并语义：追加 + 同名覆盖，与现有 rules 覆盖链一致。损坏的行可见回退（manifest 显示映射来源；rules 目录缺失标记为 `lang: missing`）——绝不静默。
- **新增 `rules/typescript/review-checklist.md`**：TS/JS 特有缺陷模式供 04-review 使用（null/undefined、类型安全、floating promise、async forEach、事件监听器泄漏、stale closure、NaN/相等比较），与 python/golang checklist 结构一致。04-review 对缺失的语言 checklist 显式标记 `missing (fell back to common)` 而非静默跳过。
- **文档同步**：`rules/README.md`（补全 13 个语言目录、删除不存在的 install.sh 引用、补充终端用户项目级路径）、双 README（12 个通用主题、扩展点、测试统计）。上游 ECC `rules/` 已 diff 评估：无可吸收项（框架级 fastapi.md 与整目录加载机制冲突；quarkus 引用本地悬空）——决策记录在 `docs/out-of-scope/`，含重开条件。
- **测试**（`tests/skill-contracts.test.ts`）：+3 contract test——manifest 要求 + blocking 步骤 + TS checklist 存在性、项目级扩展文档、skill 接线。全部 RED 验证（破坏目标段落会使测试套件失败）。219 tests passing，0 回归。

### 0.31.0 — 双触发模型路由：skill 读取 hook + 辅助 stage 键集
- **模型自主调用 skill 现在也触发路由**（`extensions/ce-core/`）：modelStrategy 此前仅靠 `input` hook 匹配显式 `/skill:` 命令。用户用自然语言描述任务、模型自行 read 阶段 `SKILL.md` 时——最常见的调用方式——路由静默跳过。新增 `tool_call` hook，read 路径命中 `skills/<stage>/SKILL.md`（支持绝对、`./` 前缀、裸相对、Windows 路径）即触发同一路由逻辑。`setModel` 在 read 结果返回后的下一次 LLM 请求生效，skill 执行全程运行在目标模型上。同模型重复 read 幂等（不重复切换/通知）。
- **辅助 stage 可路由**（`extensions/ce-core/utils/stage-routing.ts`）：`PIPELINE_STAGE_KEYS` 补全至全部 7 个 stage（01-05 主线 + 06-next/07-worktree）——此前为它们配置 `modelStrategy`/`thinkingStrategy` 无任何效果。
- **路由逻辑抽取**至 `extensions/ce-core/utils/stage-routing.ts`（228 行）；`index.ts` 从 860 行降至 718 行（回到 800 行文件上限内）。文档同步（`skills/references/pipeline-config.md`、双 README）；solution artifact 更新双触发模式（`docs/solutions/tooling/2026-04-24-pi-extension-terminate-and-model-routing.md`）。
- **测试**（`tests/ce-core-extension.test.ts`）：+4 —— 06/07 stage 切换、SKILL.md read 路由（绝对 + 裸相对）、非 skill 路径负例。正则边界经 9 种路径形态验证。216 测试通过，零回归。

### 0.30.6 — solution retirement + rationalization table：吸收 CE #1540 与 superpowers v6.2
- **Solution retirement**（`skills/05-learn/references/overlap-rules.md` + `SKILL.md`）：`docs/solutions/` 只有入口门槛（necessity check）没有出口 —— 描述已不存在代码/API 的 artifact 持续污染后续每次 solution search。发现过时时的三个出口：**superseded** → 折叠进替代 artifact（旧 tags 保留可搜）并删除；**dead reference** → 直接删（git 即归档，不留墓碑）；**scope narrowed** → 改 `applies_when` 而非删除。源自 [compound-engineering-plugin #1540](https://github.com/EveryInc/compound-engineering-plugin/pull/1540) —— 实测其 glossary 25 个 commit +380/−11 行，只增不减。
- **Rationalization table**（`skills/03-work/SKILL.md`）：一句式 anti-rationalization 规则（“不要合理化、降级或解释掉失败”）背后补上 4 行 Excuse → Reality 对照表：“差不多就行” → gate fail 即未完成；“再试一次就收敛” → 过 3 次上限后失败是结构性的；“改动很小跳过验证” → 未验证修复是回归入口；“这次是特例” → 无证据不例外。源自 [superpowers](https://github.com/obra/superpowers) v6.2 SDD（Common Rationalizations），裁剪至 03-work 非 subagent 语境。
- **README 死链修复**：`everything-claude-code` 致谢链接 404 —— 仓库已改名 [ECC](https://github.com/affaan-m/ECC)。双 README 更新；扫描 ECC 近期更新（installer 加固、宿主适配器、TasteForge/Nasiko 垂直 skill）—— 无进一步可吸收内容，方向与极简原则相悖。superpowers 与 compound-engineering-plugin 致谢行同步补记两项新吸收。
- 极简排除：CE STRATEGY.md（项目治理）、CE #1537（skill 编辑复述规则）、superpowers five-round breaker + ruling ledger（subagent 专属；3 次上限 + ask user 已覆盖）、agent-skills Phase 0 capability map（task_splitter 已按文件依赖分组）。5 文件 +26/−7，零新增 skill/tool/command。211 测试通过。

### 0.30.5 — 吸收 ponytail：The Ladder、债务标记、依赖轴 review 标签
- **The Ladder**（`rules/common/coding-style.md`）：写码前依次判判的 7 级决策链 —— (1) 需要存在吗（YAGNI）→ (2) 代码库已有 → (3) stdlib → (4) 平台原生 → (5) 已装依赖 → (6) 一行 → (7) 才写最小可行代码。两条元规则锢定：ladder 在理解问题**之后**运行（懒于写，不懒于读）；bug 修复走**根因**（通常 diff 更小）。永不砍清单（信任边界校验、防数据丢失、安全、无障碍）显式隔离。
- **债务标记**（同文件）：刻意砍掉有已知上限的东西（全局锁、O(n²) 扫描）时留 `// debt: <上限>, upgrade when <触发条件>`。无升级条件的标记是腐烂风险而非极简。可用 `rg 'debt:'` 审计。
- **依赖轴 review 标签**（`rules/common/code-smells.md`）：Fowler 12 smells 之外新增三标签 —— `stdlib:`（手写了标准库已有的东西）、`native:`（代码/依赖做了平台原生已有的事）、`dependency:`（为几行代码新增包）。继承 baseline 两条绑定规则（repo 覆盖、judgement call、默认 P2），并经 04-review 既有的文件加载链自动流入 Standards 轴 —— 零 SKILL.md 改动。
- 源自 [ponytail](https://github.com/DietrichGebert/ponytail)（113k star；实测 -54% LOC / -20% cost / 100% 安全）。极简原则排除：三档强度、hooks/MCP 分发、独立 debt/audit skill、台账工具化。同步更新 README / README_CN 致谢表。
- 测试覆盖（`tests/skill-contracts.test.ts`）：新增两个契约测试断言 ladder 阶梯、元规则、债务约定与三标签 —— 211 测试通过，0 回归。3 文件 +70 行，零 SKILL.md 改动。

### 0.30.4 — thinkingStrategy `max` 档位修复 + 未知值告警
- **Bug 修复（中等严重度，静默降级）**：`extensions/ce-core/index.ts`（input hook 思考档切换）里硬编码的 `levelMap` 缺 `max` 键。任何 `"max"` 的 `thinkingStrategy` 值（如 `{"02-plan": "max"}`）都被 `?? "medium"` 兜底静默降为 `medium` —— 无报错无警告。pi 核心完全支持 `max`（`EXTENDED_THINKING_LEVELS` 含之；GLM-5.3 / DeepSeek V4 Pro 复杂 agent 场景官方推荐 `max`），这些模型的用户经 super-pi 始终触达不了目标档位。
- **未知值改为告警而非静默降级**：拼写错误如 `"ultra"` 仍回落 `medium`（行为保留），但现在会通过 `ctx.ui.notify` 发出 `Unknown thinking level for <stage>: <value>, falling back to medium`（warning 级，仅 TUI/RPC 模式，与现有 notify 守卫一致）。
- **类型层安全**：`max: "max"` 对 `ReturnType<ExtensionAPI["getThinkingLevel"]>`（即 `ModelThinkingLevel`，含 `max`）合法 —— 映射表漏键是唯一缺口。
- **测试覆盖**（`tests/ce-core-extension.test.ts`）：新增三个测试 —— (1) `max` 正确映射并 notify `Switched thinking level for 02-plan: max`；(2) 未知值 `"ultra"` 依次产生警告 + medium 回落；(3) 全档位矩阵回归（off/minimal/low/medium/high/xhigh/max + 大小写不敏感 `MAX` + 数字别名 `"0"/"1"/"2"`）。未知值测试的 mock 用 `getThinkingLevel() → "high"`，确保回落切换真实触发（矩阵测试用独立哨兵值验证）。
- 209 测试通过，0 回归。无 `max` 档的模型（GPT-5.x、Claude）不受影响：pi 核心 `clampThinkingLevel` 照旧把 `max` 向下映射到最近支持档。

### 0.30.3 — 移除 premise-challenge 中残留的 `grilling` 词法标记
- **词法治理（P2）**：`skills/01-brainstorm/references/premise-challenge.md` 的标题 `## Interview discipline (from grilling)` 引用了 `grilling` —— 一个从未作为独立 skill 存在、且已完全吸收进 Interview discipline 小节的方法论名。该残留 token 导致非 brainstorm 会话（如 `03-work`）中的 LLM 把 "grilling" 幻觉为可调用的 skill/动作（如"选哪个走 grilling？"）。移除 `(from grilling)` 注记；三条纪律规则本身不变。
- 全仓库 `rg -i grill` 现已零命中。无行为变更，无测试影响。

### 0.30.2 — skill 级 reference 的 self-contained 回归网
- **填补测试缺口（P2）**：现有 self-contained 扫描只覆盖顶层 `skills/references/`。各 skill 自己的 references/ 与 assets/ 没有回归网，未来混入 `~/.pi/...` 外部路径或 `/Users/...` 绝对路径会静默通过。
- **新增契约测试**（`tests/skill-contracts.test.ts`）：扫描每个 skill 的 references/ 与 assets/ 下的所有 `.md`。采用**白名单**而非一律禁止——允许 `~/.pi/agent/docs/solutions/`（全局 solution 库约定，4 个 solution-search 文件合法使用），其他任何 `~/.pi` 路径或 `/Users/` 绝对路径均判违规。失败信息精确定位到文件。
- **反向验证**：注入一个非白名单的 `~/.pi` 路径，确认测试能捕获并报出精确的 `non-whitelisted ~/.pi path` 信息，随后删除注入。回归网不是摆设。
- 206 测试通过，0 回归。

### 0.30.1 — 将 Spec 轴探测链抽到 spec-source-detection reference
- **重构（P2）**：四级 spec 来源探测链（plan → brainstorm → commit issue ref → skip）此前以内联密集单行写在 `skills/04-review/SKILL.md` Core rule 第 8 条，并与 Workflow step 4 重复。抽取为 `skills/04-review/references/spec-source-detection.md`（35 行）：含完整探测顺序、artifact-driven 守卫（不自动拉取的理由）、单独调用场景覆盖说明、以及 Spec 轴三类输出（missing / scope creep / wrong implementation）。
- **SKILL.md 瘦身**：Core rule 第 8 条与 Workflow step 4 现均以单行链接指向该 reference，消除重复。SKILL.md 仍 87 行（远低于 100 行预算）。行为不变。
- **测试覆盖**（`tests/skill-contracts.test.ts`）：新增契约测试断言 reference 存在且含四级探测与 no-auto-fetch 守卫，并断言 SKILL.md 链接到它。既有的 `trace back` 断言从检查 SKILL.md 迁移到检查 reference（该表述现已位于 reference）。
- 205 测试通过，0 回归。

### 0.30.0 — 04-review Spec 轴 issue-ref 探测 + handoff Git Context
- **04-review Spec 轴来源链**（`skills/04-review/SKILL.md`）：Spec 轴此前只对照 plan artifact，无 plan 时直接 skip。在单独调用场景（无 brainstorm、无 plan）下 Spec 轴完全失效。新增四级 spec 来源探测：(a) plan artifact → (b) brainstorm artifact（回溯原始表述）→ (c) commit message 里的 issue 引用，用 `git log <base>..HEAD --oneline` 扫描 `#123` / `Closes #45` / `!67`——识别后**询问用户**是否作为 spec 来源，**不自动拉取** → (d) 都没有则 skip。
- **坚守 artifact-driven**：issue-ref 探测只用本地 `git log`（无 `gh issue view`、无网络、不把 tracker 当 source of truth）——与 solution `2026-07-22-absorbing-external-skill-repos` 的四过滤器一致。是否采纳 ref 作为 spec 由用户决定。
- **Workflow 接线**：第 2 步（diff scope）优先读 handoff 的 `branch`/`base`，其次显式 target，最后问用户；第 4 步（读 plan）在无 plan artifact 时回落到 commit-issue-ref 探测。
- **Handoff schema 扩展**（`skills/references/pipeline-config.md`）：handoff-lite 模板新增 `## Git Context` 区块（`branch` + `base`），让 diff scope 跨 stage 传递而无需重新推导。可选字段，`N/A` 兑底——向后兼容。
- **测试覆盖**（`tests/context-handoff.test.ts`）：handoff-lite 模板测试新增对 `## Git Context` 和 `- branch:` 的契约断言，锁住新字段防静默删除。
- 204 测试通过，0 回归。

### 0.29.0 — 为 review Standards 轴新增 Fowler smell baseline
- **审查 Standards 轴 baseline**（新文件 `rules/common/code-smells.md`）：04-review 的 Standards 轴此前只有严重度阶梯（P0/P1/P2）和 precision gate，却**没有检查清单**——agent 全凭模型常识 review。新增 12 条 diff-friendly Fowler code smell（《Refactoring》第 3 章）作为固定 baseline：Mysterious Name、Duplicated Code、Feature Envy、Data Clumps、Primitive Obsession、Repeated Switches、Shotgun Surgery、Divergent Change、Speculative Generality、Message Chains、Middle Man、Refused Bequest。每条按 *是什么 → 怎么修* 编写。
- **两条约束规则**保证 baseline 安全：(1) 仓库文档标准 override baseline；(2) 每条 smell 都是 judgement call（"possible Feature Envy"），绝不作为硬性违规。严重度映射到既有 P0/P1/P2 阶梯——默认 P2，仓库文档认可或损害数据流/可测性时升级。
- **不新增第三轴**：刻意折叠进既有 Standards 轴（Matt Pocock 的设计警告轴膨胀）。文件级 smell（Long Method、Large Class、Long Parameter List、Dead Code）排除在 diff 视角的 review baseline 之外，改走 architecture 轴，用 `module-design.md` 词汇（shallow module、missing seam）表达。
- **04-review 接线**：`SKILL.md` Core rules 第 3 条引用 baseline；规则加载步骤同时加载 `code-review.md` 与 `code-smells.md`；修复了步骤编号冲突。
- **tsc 卫生**：修复 `ce-core-extension.test.ts` 中一个预存的 `tsc --noEmit` 错误（闭包赋值变量的控制流窄化）——`bunx tsc --noEmit` 现已干净。
- 204 测试通过，0 回归。

### 0.28.0 — 以极简原则吸收 mattpocock 洞见到 references（不新增技能）
- **极简原则**：评估了将 mattpocock/skills 碎接为独立技能的方案后**反转**——super-pi 现有 01-brainstorm（brainstorm_dialog + Premise Challenge + ask_user_question）已覆盖 `grilling`；04-review 的 architecture 轴 + module-design.md 已覆盖 `improve-codebase-architecture` 的 diff 场景。不新增 3 个技能，而是把真正的增量吸收进现有 `skills/references/` 内容。
- **`module-design.md` 补强**：合并 `codebase-design` 词汇——新增 Relationships 段、Rejected framings（驳斥 Ousterhout 行数比、TS `interface` 关键字、"boundary"）、internal seams 概念、测试代码示例。无悬空引用（Going deeper 对 DEEPENING.md/DESIGN-IT-TWICE.md 的引用删除——这两个文件未自包含）。
- **`domain-language.md` 补强**：ADR 段新增具体模板 + "What qualifies" 清单（架构形状、上下文间集成模式、锁死技术、边界决策、刻意偏离、不可见约束、非显然的拒绝项）。
- **`premise-challenge.md` 补强**：吸收 grilling 的拷问纪律——事实 vs 决策（事实查环境、决策问用户）、一次一问、逐分支走决策树并给推荐答案、达成共识前不行动。
- **不碎接（避免技能膨胀）**：`grilling`（01-brainstorm 子集）、`domain-modeling`（主动纪律 prose 合进 domain-language.md；FORMAT 文件与 context-glossary.md 重复）、`improve-codebase-architecture`（项目级周期任务，非流水线环节——独立安装更合适）、`grill-with-docs`（7 行路由壳）、`codebase-design`（合进 module-design.md）。
- 204 测试通过，0 回归。评估轨迹保留在 `docs/reports/super-pi-vs-mattpocock-evaluation.md` + `docs/integrate-mattpocock-skills-plan.md`（均含 2025-07-30 事实修订说明）。

### 0.27.0 — precision-over-recall 审查纪律 + learn 必要性门禁
- **审查哲学**（`rules/common/code-review.md`、`04-review/SKILL.md`）：新增 **Precision Discipline** 节——精度优先于召回，含 5 条门禁规则（先验证再断言、不重复确定性工具已覆盖的问题、上下文不清时保持沉默、区分阻断与非阻断、不盲从最佳实践）。灵感来自 [alibaba/open-code-review](https://github.com/alibaba/open-code-review) 经实战验证的设计。
- **审查清单**（新文件类型）：`rules/golang/review-checklist.md` 和 `rules/python/review-checklist.md` 收录精确的语言专属缺陷模式，每条均附明确的“不报”边界。与 `patterns.md`（可复用设计模式）职责分离。`rules/README.md` 同步更新文件类型说明。
- **Learn 必要性门禁**（`05-learn/SKILL.md`）：新增 **Necessity gate** 作为第一道决策——多数已解决的问题不值得沉淀为 artifact。值得沉淀的标准（非平凡 + 可复用 + 未已在别处记录）与一票否决红线（一次性问题、常识、已记录、琐碎重构、无根因洞见）。“沉默可接受，噪音不行。”
- 204 测试通过，0 回归。

### 0.26.0 — 吸纳 Matt Pocock skills 方法论 + 外部资源核实门禁
- **方法论吸纳**：以四过滤器（自包含 / artifact-driven / SKILL.md 行数预算 / 可测试性）评估 [Matt Pocock skills](https://github.com/mattpocock/skills)，6 项通过、3 项排除（wayfinder、tracer-bullet ticket 化、triage——均依赖 issue tracker）。
- **新增共享 references**（均自包含，无外部路径依赖）：
  - `skills/references/domain-language.md` — `CONTEXT.md` 词汇表 + ADR 三条件门槛 + 单/多 context 消费契约。
  - `skills/references/module-design.md` — deep-module 词汇表（module / interface / depth / seam / adapter / leverage / locality）+ 删除测试 + interface-is-test-surface。
- **调试纪律强化**（`03-work/references/debug-discipline.md`，53→123 行）：完整诊断环，含 10 种反馈环构造策略、Phase 1 完成标准（red-capable / deterministic / fast / agent-runnable）、非确定性 bug 复现率策略、minimise 步骤、Phase 6 post-mortem 闭环交接 `05-learn`。
- **Review Spec 轴**：`04-review` 新增第六轴——spec-reviewer persona 对比 diff 与原始 plan（missing / scope creep / wrong implementation），并回溯用户原始措辞（brainstorm scope）以捕获 plan 自身编码的方向性误解。
- **Out-of-scope 知识库**：`05-learn` 可记录被拒或已实现需求到 `docs/out-of-scope/`，供 `01-brainstorm` 和 `02-plan` 消费以防重复提出。模板位于 `skills/05-learn/assets/out-of-scope-template.md`；约定 README 纳入版本控制（静态），运行时实例 gitignore。
- **外部资源核实门禁**（`01-brainstorm/references/premise-challenge.md` rule 5）：用户提及已有资源时，scoping 前反向核实意图（纳入 vs 已解决）。防止误解信号贯穿全部 pipeline 阶段、仅在 merge 时暴露的失败模式。
- **测试**：196 → 204（+8 内容契约测试，含自包含路径扫描与 SKILL.md 行数守护）。
- **gitignore**：`docs/` 排除细化为 `docs/*` + 显式例外，使静态约定文档（out-of-scope/README）可追踪，运行时 artifact 仍忽略。

### 0.25.3 — 跟进 pi 0.79–0.80：CONFIG_DIR_NAME、修正 compaction hook 文档、peerDep 下限
- **pi 适配**：`readSettings` 改用 pi 导出的 `CONFIG_DIR_NAME`（默认 `.pi`，pi 0.79.7 起可用户自定义）替代硬编码 `.pi` 路径，当项目配置目录被自定义时也能正确读取 `settings.json`。
- **修复（死代码 + 注释误导）**：`compaction-optimizer` 此前注释声称 hook `session_before_compact`，实际 hook 的是 `session_before_tree`。注释现准确描述哪个 hook 消费 `COMPACTION_FOCUS_INSTRUCTIONS`（`session_before_tree`，其 `customInstructions` 返回值在 `/tree` 导航时被 pi 消费），以及为何常规上下文压缩未覆盖（pi 的 `SessionBeforeCompactResult` 只接受 `cancel` 或完整 `compaction` 替换——无 prompt-only 注入字段）。移除了一个无效的 `session_before_compact` handler（徒增 `emit()` 开销却零收益）。
- **peer 依赖**：下限从 `>=0.74.0` 提升至 `>=0.79.10`，匹配实际用到的 API（`CONFIG_DIR_NAME` + `session_before_compact` 的 `reason`/`willRetry`）。devDependencies 升至 `^0.80.0`。
- **文档**：README / README_CN 新增 project-trust 说明（pi 0.79+），提示首次运行需批准项目信任，非交互运行用 `pi --approve`。
- 196 个测试通过，0 回归。

### 0.25.2 — ask_user_question 选项长度规范
- `rules/common/development-workflow.md` 新增 `Tool Usage Constraints`：`ask_user_question` 选项 label 控制在 30 字符内，避免 pi TUI `truncateToWidth` 截断。

### 0.25.1 — 修复 ask_user_question 崩溃：绑定 fg 到 this.theme
- **Bug 修复**：`AskUserQuestionSelector.render()` 将 `this.theme.fg` 提取为裸函数，丢失 `this` 绑定。调用 `fg("accent", ...)` 时抛出 `TypeError: Cannot read properties of undefined (reading 'fgColors')`，导致 `ask_user_question` 触发 Pi 崩溃。修复方式：添加 `.bind(this.theme)`。
- 193 个测试通过，0 回归。

### 0.25.0 — ask_user_question 加固：串行化提问、选项归一化、可滚动 TUI、prompt 元数据
- **Bug 修复（并行静默失败）**：`ask_user_question` 通过 module-level Promise 队列（`runAskUserQuestionExclusive`）串行化交互 UI 调用，避免 Pi 单例 selector 竞态导致并行 `ask_user_question` 静默返回 `No result provided`。详见 `docs/bug/ask-user-question-parallel-call-silent-failure.md`。
- **Bug 修复（长选项截断）**：选项归一化为单行短 label（`normalizeQuestionOptions`），返回给 agent 的仍是完整原始 option。重复 label 以 `(#n)` 后缀去重；`Other` 自定义哨兵永不与用户选项冲突。详见 `docs/bug/ask-user-question-long-options-truncated.md`。
- **新功能（可滚动 TUI）**：`tui` 模式且 `ctx.ui.custom` 可用时，`ask_user_question` 渲染可滚动的自定义 selector（`AskUserQuestionSelector`），长问题换行 + 长选项列表滚动。否则 fallback 到 `ctx.ui.select()`。详见 `docs/bug/ask-user-question-long-text-not-scrollable.md`。
- **Prompt 元数据**：为 `ask_user_question` 注册 `promptSnippet` 和 `promptGuidelines`，明确警告不要并行调用。
- **文档**：更新全部 4 个 bug 状态；`ceo-review-mode.md` 补充一次一个 `ask_user_question` 的提示。
- 192 个测试通过（+13），0 回归。

### 0.24.0 — 移除内置 subagent 工具，适配 pi 0.78.x ctx.mode/streamingBehavior
- **Breaking**：移除 `ce_subagent` 和 `ce_parallel_subagent` 工具及全部 subagent 基础设施（runner、events、renderer、depth guard、6 个工具模块、5 个测试文件）。净减 3,660 行。
- **Pi 0.78.x 适配**：`ctx.mode` 替代 `ctx.hasUI` 做通知守卫；`streamingBehavior === "steer"` 跳过流式中断期间的模型/思考切换。
- **Breaking**：移除 `08-help` skill（README 已覆盖相同信息）。管线 skill 从 8 个减至 7 个。
- **文档**：`03-work` 回归 inline-first；README/README_CN 中所有 `pi-subagents` 引用已移除（极简主义）。
- **移除的导出**：`createSubagentTool`、`createParallelSubagentTool`、`createJsonRunner`、`checkSubagentDepth`、`getChildDepthEnv`、`DEFAULT_MAX_SUBAGENT_DEPTH`、`AsyncMutex`、`renderSubagentCall`、`renderSubagentResult`、`formatToolCall`、事件解析类型。

### 0.23.13 — 修复并行 subagent inheritSkills 默认值与 ce_subagent 不一致
- **Bug 修复**：`ce_parallel_subagent` 的 `inheritSkills` 默认值改为 `true`（与 `ce_subagent` 一致）。此前省略该参数会传入 `--no-skills`，导致并行子进程静默丢失 skill 继承。
- 同步更新工具 schema 描述、接口注释和测试用例。

### 0.23.12 — 引入 CONTEXT 词汇表/ADR/调试纪律 + tsc 类型修复 + 并行进度总数
- **Skills（融合 mattpocock/skills）**：`01-brainstorm` 可选 CONTEXT.md 词汇表，`02-plan` 轻量 ADR 模板，`03-work` 反馈环优先调试纪律。零新 skill/tool。
- **类型修复**：解决 5 处 tsc 类型错误。
- **并行 TUI**：进度条显示总数（`1/3✓` 替代 `1✓`）。

### 0.23.11 — 紧凑型并行 subagent TUI：进度条 + 摘要卡片
- **调用阶段**：展示全部 agent 编号列表，不再折叠到只显示 3 个。
- **运行阶段**：实时进度条（█░）+ 已完成/运行中计数。
- **完成折叠**：每个 agent 一行摘要（图标 + 名称 + 结论）。
- **完成展开（Ctrl+O）**：每个 agent 的完整 Markdown 输出。
- **内容文本**：紧凑摘要替代完整输出拼接，减少 LLM 上下文浪费。
- 新增 6 个渲染器测试。285 个测试全部通过，0 回归。

### 0.23.10 — subagent TUI 实时状态：spawn JSON runner 架构
- **新架构**：`ce_subagent` 和 `ce_parallel_subagent` 改用 `pi --mode json` 子进程 + per-process 环境变量，替代 `pi.exec()` + 全局 `process.env` 改写。
- **实时 TUI 更新**：执行过程中实时渲染工具调用、状态图标（⏳/✓/✗）、用量统计和 Markdown 输出。
- **折叠/展开视图**：折叠显示 agent + 状态 + 最近工具调用；Ctrl+O 展开查看完整输出和用量。
- **并行垂直布局**：`ce_parallel_subagent` 每个任务独立显示在各自的框中。
- **并发控制**：`mapWithConcurrencyLimit`（来自 pi 官方示例）限制并行 spawn 数量为 4。
- **共享事件模型**：`subagent-events.ts` 提供 `parseJsonEvent`、`applyEventToResult`、`invokeRunner`、`isSingleResult`，两个工具共用。
- **per-process env**：不再需要 `AsyncMutex` 或 `process.env` 改写；通过 `spawn({ env })` 传递环境变量。
- **渲染器**：`subagent-renderer.ts`，`formatToolCall`（适配自 pi 官方示例）支持 bash/read/write/edit/ls/find/grep 格式化。
- 284 项测试通过，新增 72 项，0 回归。

### 0.23.9 — 上下文卫生规则
- 新增 Phase 1 共享上下文卫生指引：压缩已解决错误、预取明显前置数据、限制重复失败重试、保存 handoff 前裁剪无关内容。
- 新增 `03-work` 恢复后处理规则：用 `ERROR(resolved): <root cause>` 替代已解决 stop-the-line 完整 trace，并在同一工具、命令或 unit 连续失败 3 次后停止重试。
- 在 Design Philosophy & Acknowledgements / 设计哲学与致谢中加入 `humanlayer/12-factor-agents`，作为上下文卫生规则的灵感来源。
- 升级 package 版本到 `0.23.9`，便于 npm 发布和本地升级识别。
- 212 个测试通过，0 回归。

### 0.23.8 — 收窄 CE subagent 的主流程阶段委托
- `ce_subagent` 现在会拒绝调用主流程 stage skill（`01-brainstorm` 到 `05-learn`），并提示直接使用 `/skill:<stage>` 执行。
- `ce_parallel_subagent` 在启动并行任务前应用同样 guard。
- `03-work` 现在明确为 inline 优先，CE subagents 仅用于有明确边界、无需交互、容易验证的叶子任务。
- README 和 README_CN 明确 Super Pi 是 Pi-native 工程 workflow 层，不是通用 multi-agent 执行器。
- 212 个测试通过，0 回归。

### 0.23.5 — Agent-skills 微模式吸收：嵌入式行为门禁、技能路由、仓库整理
- **Skill 描述强化** — 8 个技能的 frontmatter description 均加入 "Use when" 触发条件，提升自动技能路由准确性。
- **Source-driven 门禁** — 嵌入 3 处：`rules/common/development-workflow.md`（规则）+ `02-plan` workflow step + `03-work` workflow step。当实现依赖框架/库 API 或版本特定行为时，先查官方文档再实现。
- **Stop-the-line 规则（Hard gate）** — 嵌入 `03-work` Hard gates。遇到意外失败：STOP → 保留证据 → 诊断根因 → 修复 → 加回归测试 → 恢复。
- **Anti-rationalization** — 当 gate 失败或证据缺失时：不要合理化、降级或解释失败。停下来，带着证据报告阻塞点。
- **Review 五轴基准** — 加入 `04-review` reviewer-selection：所有 reviewer 按 correctness、readability、architecture、security、performance 五轴评估。
- **Typo 修复** — `performan04-reviewer` → `performance-reviewer`。
- **仓库整理** — `docs/` 不再追踪；`bun.lock` 不再追踪。
- 采用 Approach B：所有改动为现有文件编辑，不新增技能/工具/命令。新增约 410 tokens。
- 209 个测试通过，0 回归。

### 0.23.4 — 记忆优化 Phase 2：activeRules、context-first 技能、handoff 生命周期
- `context_handoff` 新增 `activeRules?: string[]` 字段，用于跨 session 保存 1-5 条续接关键规则。
- `activeRules` 持久化到 state，通过 load/latest/status 返回，在默认 handoff 模板中渲染。
- 向后兼容：旧 state 文件缺少 `activeRules` 时归一化为 `[]`。
- 软约束：>5 条规则不会导致失败。
- 更新 `pipeline-config.md`，增加「启动时加载 context」指引（handoff 优先于广泛读取）和「结束时保存 handoff」生命周期。
- 更新 `02-plan`、`03-work`、`04-review` SKILL.md，将加载 handoff 作为工作流第一步。
- 重写 `06-next` 推荐逻辑，采用 context-first 优先级链：health → blocker → recommendNewSession → nextStage → mismatch → artifact-count 回退。
- 6 个新测试覆盖 activeRules（round-trip、模板、默认值、软约束、向后兼容、自定义 markdown）。
- 209 测试通过，0 回归。

### 0.23.3 — Context handoff 确定性验证探针（Route B-lite）
- `context_handoff` 新增 `operation: "validate"`，用于确定性续接就绪性验证。
- 4 个探针：`recall`、`continuation`、`artifact`、`decision`。
- `ok` 仅要求 `recall` + `continuation` 通过；`artifact` / `decision` 缺失为 warnings。
- 可解释 `checks` 数组，每个探针包含 name、passed、reason。
- 占位符过滤：`N/A`、`- N/A`、`Not run` 不计入 markdown 或结构化状态中的证据。
- 所有公开输出路径归一化为仓库相对路径。
- 收紧续接判定：`verification` / `blocker` 单独不能让 continuation 通过。
- 203 测试通过，0 回归。

### 0.23.2 — Context handoff 结构化运行态内存锚点
- `context_handoff` 新增 5 个可选结构化字段：`currentTruth`、`invalidatedAssumptions`、`openDecisions`、`recentlyAccessedFiles`、`compressionRisk`。
- 新字段持久化到 `.context/compound-engineering/context-state.json`，支持机器可读的运行态状态。
- 扩展默认 handoff-lite markdown 模板，增加对应 sections。
- 新增 `workflow_state.context`，从 `context-state.json` 读取结构化状态并返回安全默认值。
- 增加状态归一化层（`normalizeStateEntry`、`toStringArray`），确保与旧版状态文件向后兼容。
- 修复 `workflow_state` 对 context state 中非字符串数组元素的过滤。
- 更新 `pipeline-config.md` handoff-lite 模板，增加 5 个新 sections。
- 191 测试通过，0 回归。

### 0.23.1 — SKILL.md 精简 + thinkingStrategy 支持
- 8 个 SKILL.md 文件从 28KB 精简到 18KB（-35%），将详细规则、模板、示例移至 `references/` 按需加载。
- 新建 reference 文件：
  - `ce-brainstorm-mode.md`（01-brainstorm）：标准 CE 模式工作流
  - `solution-search.md`（02-plan, 04-review）：grep 优先的 solution 搜索策略
  - `completion-report.md`（03-work）：完成报告模板
- 扩展已有 references：
  - `workflow-sequence.md`（08-help）：详细 CE pipeline 指南
  - `recommendation-logic.md`（06-next）：合并 skill-registry
- 新增 `thinkingStrategy` 支持，按 skill 控制思考深度。
- 扩展配置加载，支持全局 `~/.pi/agent/settings.json` 作为项目级 `.pi/settings.json` 的 fallback。
- 简化 README.md 和 README_CN.md 为核心内容。
- 更新 `.gitignore`，排除所有 `docs/` 内容，仅保留 `token-cost-evaluation.md`。

### 0.23.0 — CE 扩展工具命名空间隔离，兼容第三方扩展
- 将 `ce-core` 的 subagent 工具从 `subagent`/`parallel_subagent` 重命名为 `ce_subagent`/`ce_parallel_subagent`，避免与第三方扩展（如 `pi-subagents`）发生运行时工具名冲突。
- 同步更新 `03-work` skill 文档和 `README.md`/`README_CN.md` 中的工具名称引用。
- 新增 TDD 测试，验证工具名正确且 runtime registration guard 有效（不注册裸 `subagent`/`parallel_subagent`）。
- README 新增兼容性说明，明确 `ce_subagent`/`ce_parallel_subagent` 与通用 `pi-subagents` 可共存。
- 新增 `05-learn` solution artifact，记录三种扩展工具重叠处理方案： delegation、source integration、namespace isolation。
- 修复 `ce_parallel_subagent` 用户可见错误消息中的工具名。

### Unreleased — 工作流简化与规则加载清理
- 将 `08-status` 合并进 `06-next`；`06-next` 现在同时支持下一步推荐和 verbose 完整状态报告。
- 移除独立的 `10-rules`；`02-plan`、`03-work`、`04-review` 现在直接加载项目规则，并共享 `skills/references/language-detection.md`。
- 将 `09-help` 重命名为 `08-help`，删除 `08-status` 后仍保持 skill 编号连续。
- 新增 `rules/common/naming.md`，提供简单、日常、低歧义的命名规范。
- 将 `context_handoff` 注册为正式 ce-core tool 并导出。
- 明确 `07-worktree` 是可选隔离工具，create/merge/cleanup 前需要用户确认。
- 明确 `subagent` 是用于有价值依赖串行链的低层工具；小任务默认 inline，独立任务使用 `parallel_subagent`。
- 将 changelog 历史从 README 拆分到 `CHANGELOG.md` 和 `CHANGELOG_CN.md`。

### 0.19.5 — Plan/Work/Review 规则加载一致性修复
- 修复 `02-plan` 在计划阶段不加载语言特定规则（如 `rules/typescript/`）的问题——仅加载了 `common/` 规则。
- 修复 `03-work` Core rules 缺少显式 `common/` 加载和 `web/` 条件加载（10-rules 定义了但 skill 自身指令未包含）。
- 修复 `04-review` Core rules 缺少显式语言检测方法和 `web/` 条件加载。
- 统一三个 skill 为相同的 4 步渐进式加载策略（common → 语言检测 → 语言规则 → web 规则）。
- 更新 `10-rules` SKILL.md Pre-flight 为三个阶段都包含完整的语言检测映射。
- 同步 `README.md` 和 `README_CN.md` 的 skill 表格描述。

### 0.19.4 — Read output filter markdown 截断修复
- 修复 `read-output-filter` 对 markdown 文件过度截断：markdown 过滤阈值从 2KB 提升至 8KB。
- 改进 `filterMarkdown()`：完整保留列表项（`-`、`*`、编号列表），段落保留前 3 行（原来只保留 1 行）。
- 过滤提示现包含实际文件路径的可行动指引（`bash cat <path>`）。
- 新增 5 个测试，覆盖列表保留、markdown 阈值门控和路径提示。
- 175 个测试全部通过。

### 0.19.3 — terminate 修复 + 运行时模型路由 + autoContinue 移除
- 修复 6 个 ce-core 工具（`brainstorm_dialog`、`workflow_state`、`review_router`、`session_checkpoint`、`session_history`、`pattern_extractor`）错误返回 `terminate: true`，导致 agent turn 提前结束（brainstorm 问题不显示、"输入继续才能继续"中断）。
- 实现运行时分阶段模型路由：通过 ce-core 扩展 `input` hook，读取 `.pi/settings.json` 的 `modelStrategy`，在 skill 执行前自动切换模型。支持完整格式（`anthropic/claude-opus-4-1`）和简写格式（`claude-opus-4-1`）。
- 移除 `pipeline.autoContinue` 配置（从未有运行时实现；Pi 缺少 `skill_end` 事件，无法自动续跑）。
- 更新 `skills/references/pipeline-config.md`、`README.md`、`README_CN.md` 以反映运行时模型路由行为。
- 新增 4 个测试，覆盖 terminate 回归、input hook 模型路由和裸模型 id 解析。

### 0.19.2 — evidence-first handoff-lite + docs 追踪规则
- 新增 `context_handoff`，在未传 markdown 时自动生成 evidence-first 默认 handoff-lite。
- 通过 `skills/references/pipeline-config.md` 把 01-05 阶段的共享 handoff-lite 模板统一起来。
- 新增测试，保护默认 handoff 生成行为以及共享 handoff 文档契约。
- 更新 docs 追踪规则：Git 只上传 `docs/token-cost-evaluation.md`，其余 `docs/` 工件保留本地。

### 0.19.1 — 流水线配置 + 类型检查基线修复
- 新增共享流水线配置（`skills/references/pipeline-config.md`），支持通过 `.pi/settings.json` 做分阶段模型路由。
- 新增运行时分阶段模型路由（通过 ce-core 扩展的 `input` hook 实现，读取 `.pi/settings.json` 的 `modelStrategy`，在 skill 执行前自动切换模型）。
- 修复 TypeScript 基线问题，`bunx tsc --noEmit` 可通过。

### 0.19.0 — 0.69.0 对齐 + 沉淀重命名
- TypeBox 迁移：`@sinclair/typebox` → `typebox`（零旧路径残留）
- Peer/dev 依赖升级：pi-coding-agent `0.67.6` → `0.69.0`
- 工具终结优化：6 个纯查询工具添加 `terminate: true`，减少多余 LLM 轮次
- Skill 重命名：`05-compound` → `05-learn`，更易理解

### 0.18.0 — 渐进式规则
- 内置 `rules/` 目录，含 13 个语言层 + common + web（78 个 Markdown 文件）
- 新增 `10-rules` skill：渐进式按需加载，零浪费
- `02-plan`、`03-work`、`04-review` 在入口处自动触发规则加载
- 用户可自由增减语言、编辑规则——纯 Markdown，零配置
- 10 个 skills、15 个 tools、162 个测试全部通过

### 0.17.0 — Subagent 安全
- 递归深度守卫（`PI_SUBAGENT_DEPTH` / `PI_SUBAGENT_MAX_DEPTH`）防止失控嵌套
- Async mutex 保障并行 subagent 执行时 `process.env` 的并发安全
- 上下文裁剪：`inheritSkills` 参数，并行 worker 默认窄上下文（`--no-skills`）
- 共享 `createSubagentRunner` 工厂函数（消除重复闭包）
- 162 个测试全部通过

### 0.16.0 — 上下文优化
- Read 输出过滤器：大代码文件结构化压缩、lock 文件摘要、markdown 压缩
- Compaction 优化器：session 压缩时的聚焦摘要指令
- Bash 输出过滤器改进

### 0.15.0 — 输出过滤
- Bash 输出过滤器：按命令类型智能截断（install、test、build）
- Read 输出过滤器：保留结构的同时降低冗余

### 0.14.0 — 结构化 solution 检索
- YAML frontmatter 标签体系 + grep-first 两级搜索
- 95 个测试全部通过

### 0.13.0 — Superpowers 工程纪律
- 严格 TDD 红线、设计检查清单、YAGNI 检查

### 0.12.0 — 错误恢复
- session_checkpoint 支持 fail/retry 操作

### 0.11.0 — 模式提取
- 新增 pattern_extractor tool

### 0.10.0 — 持续学习
- 新增 session_history tool

### 0.9.0 — 增量计划
- 新增 plan_diff tool

### 0.8.0 — 多轮对话
- 新增 brainstorm_dialog tool

### 0.7.0 — 并行分组
- Union-Find 算法的 task_splitter

### 0.6.0 — 断点续传
- 新增 session_checkpoint tool

### 0.5.0 — 并行执行
- 新增 parallel_subagent tool

### 0.4.0 — 智能审查
- 新增 review_router tool

### 0.3.0 — 隔离开发
- 新增 worktree_manager + 07-worktree

### 0.2.0 — 状态感知
- 新增 workflow_state + 06-next

### 0.1.0 — 初始发布
- 7 个 skills、3 个 tools
