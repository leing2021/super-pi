# Super Pi

## Language

**Stage**: 管线中的一个固定环节（01-brainstorm → 02-plan → 03-work → 04-review → 05-learn），是模型路由与 handoff 契约的边界单位。
_Avoid_: phase（与 pi 内部 turn phase 混淆）、step

**Stage routing**: ce-core 扩展在 stage 边界按 `modelStrategy` 自动切换模型与 thinking level 的机制；由 `input` hook（显式 `/skill:` 命令）与 `tool_call` hook（模型自主 read SKILL.md）双触发。
_Avoid_: model routing（同义，文档中两者混用属可接受，但代码与配置键一律 stage routing / `modelStrategy`）

**Capacity check**: 切换前将实际 `ctx.getContextUsage()`（加预留）与目标模型声明的 `contextWindow` 比较的判定；未声明窗口的模型按 pi 合成的 128000 处理，不做理论窗口推断。
_Avoid_: window check、size check

**Tiered fallback**: 容量判定的三层降级序：Fit → 正常切换；overflow 且有有效 handoff → 确定性裁剪；无法安全切换 → block SKILL.md read 并停下换窗。默认路径零静默有损压缩。
_Avoid_: graceful degradation、降级策略（泛称）

**Deterministic prune**: tier 2 中在 turn 边界从模型可见上下文省略早期 stage 条目（session 文件保留全史，`/tree` 可恢复）并注入 handoff 指针的确定性裁剪；裁剪后复检不 fit 则降 tier 3。
_Avoid_: compaction（pi 自动压缩是另一机制，语义不同）、summarize

**Compaction guard**: 每次容量切换（tier 1 和 tier 2）后武装的一次性阀门：取消切换后的第一次 pi 自动 compaction 并回退大窗口模型；`/compact` 用户指令恒放行。回退失败必须诚实报告（`ROLLBACK FAILED` + 原因），cancel 决策在所有路径恒成立。
_Avoid_: rollback guard（口语可，文档首选 compaction guard）、silent guard

**Manual override**: 用户 stage 中 `/model` 手动切换后记录的锁：该 stage 内 hook 不覆盖，下个 stage 边界自动过期并恢复 `modelStrategy`。
_Avoid_: pin、lock（泛称）、session override（未实现的作用域）

**Internal model switch**: 路由自身 `setModel` 前后设置的内存标志；用于在 `model_select` 事件到达时区分「扩展自己切」与「用户手动切」，是 override 记账的所有权依据。
_Avoid_: ownership flag（同义可，首选 internal model switch）

**Handoff**: stage 完成时保存的跨阶段交接工件（`.context/compound-engineering/handoffs/`，含 currentStage/nextStage/activeFiles/currentTruth）；tier 2 裁剪与跨 session 续跑依赖其存在性、新鲜度、stage 迁移一致性与完整性四维校验。
_Avoid_: context dump、summary（与 pi compaction summary 混淆）

**Carrier form**: `pi -p @file` 参数首行含 `/skill:` 的触发形态；仅 session 首个用户输入被采纳，后续附件中的 `/skill:` 文本不触发路由。
_Avoid_: implicit trigger

**TDD gate**: 03-work 的 RED→GREEN→REFACTOR 强制顺序与 stop-the-line 规则（失败即停，不得带病添加功能）。
_Avoid_: test-first（泛称）

**Findings**: 04-review 产出的证据优先审核发现工件，按 P0/P1/P2 分级，引用具体代码行并给出修复方案。
_Avoid_: review comments（泛称）

**Public stream（公开流）**: github origin 上可见的 git 追踪面（代码/测试/README/skills），靠 gitignore 隔离过程资产实现最小披露；npm 发布链路所在。
_Avoid_: 主仓、公开仓（泛称）

**Internal mirror（内部镜像）**: gitea 私有仓 `super-pi-internal`（分支 full），由本机 `git push-internal` 幂等推送含 docs/.context 的全量树，提供过程资产版本控制与异地备份；不参与 npm 发布。
_Avoid_: 备份仓（口语可）、私有仓（泛称）

## Relationships

- **Internal mirror** 收编 **Handoff** 与全部过程资产（docs/.context）；**Public stream** 永不见其内容
- **Stage routing** 在每个 **Stage** 边界执行 **Capacity check**，按结果进入 **Tiered fallback** 的一层
- **Tiered fallback** 的 tier 1/2 均武装 **Compaction guard**；tier 2 依赖源 stage 的 **Handoff**
- **Internal model switch** 决定 `model_select` 是否记为 **Manual override**
- **Manual override** 的作用域是单个 **Stage**

## Example

> 用户："/skill:03-work 执行 plan" → **Stage routing** 触发 → **Capacity check** 发现目标窗口不够且 handoff 有效 → **Tiered fallback** 走 tier 2 **Deterministic prune** → 切换后 **Compaction guard** 武装。
