# Super Pi

[![MITNC Pulse](https://mitncpulse.dev/badges/1213576725.svg)](https://mitncpulse.dev/#repo/leing2021/super-pi)



![Super Pi Workflow](public/super-pi.webp)



[中文](README_CN.md) | [English](README.md) 



**让 AI 编程 agent 从「写代码的工具」变成「靠谱的工程师」。**

Super Pi 是 Pi-native 的工程 workflow 层：它给 coding agent 加上阶段纪律、持久化 artifacts、TDD gates、checkpoint、review 和学习闭环。

安装后,告诉 Pi 你想做什么,然后不断说「继续」——它会自己走完 

**想清楚 → 计划好 → 写代码 → 审查 → 沉淀经验** 的完整循环。

```bash
pi install npm:@leing2021/super-pi
```

> **要求 pi ≥ 0.85.0**（isolated review 依赖 `--mode json` 的 `tool_execution` 事件流）。升级命令 `pi update`。
>
> **项目信任 (pi ≥ 0.79)：** Pi 加载项目本地 settings、resources 和 packages 前会询问。首次使用时批准项目信任提示，让 Super Pi 能读取 `.pi/settings.json` 并加载其 skills/extensions。非交互运行用 `pi --approve`。

## 五步核心循环

```
01-brainstorm → 02-plan → 03-work → 04-review → 05-learn
  想清楚          计划好      写代码       审查         沉淀
```

| Skill | 功能 | 核心工具 |
|-------|------|----------|
| **01-brainstorm** | YC 风格追问,三种模式(Startup/Builder/CE),领域词汇持久化 | `brainstorm_dialog` |
| **02-plan** | RED→GREEN→REFACTOR,增量更新,可选 CEO Review | `plan_diff` |
| **03-work** | inline 执行,断点续传,严格 TDD | `session_checkpoint`, `task_splitter` |
| **04-review** | 隔离 spawn 审查,六轴发现,主链修复循环(增量重审, cap 上限制) | `isolated_review`, `review_router` |
| **05-learn** | 分别沉淀可复用技术方案与有证据、可改进的工程摩擦（`docs/frictions/`） | — |
| **06-next** | 下一步推荐 + 完整状态报告 | `workflow_state` |
| **07-worktree** | 隔离 git worktree 开发 | `worktree_manager` |

> **自动串联**：以显式 `/skill:` 命令进入——stage 过 gate 后同 session 自动执行，仅两处确认（01→02 需求批准、02→03 开工确认），05-learn 输出终局 summary 收尾。所有 pipeline skill 不再经自动模型选择加载（ADR-0004）；`07-worktree` 仅显式 `/skill:07-worktree` 调用。

### 模型与思考深度路由

在 `.pi/settings.json` 中配置:

```json
{
  "modelStrategy": {
    "01-brainstorm": "anthropic/claude-sonnet-4-20250514",
    "02-plan": "anthropic/claude-opus-4-20250115"
  },
  "thinkingStrategy": {
    "01-brainstorm": "high",
    "02-plan": "high",
    "03-work": "medium"
  }
}
```

模型和思考深度自动切换——无需手动 `/model`。

**二值路由**（0.52.0 起，替代 0.46.0 的容量感知三层降级，裁决见 ADR-0003）：切换前，扩展将实际上下文占用 + 预留与目标模型声明的 `contextWindow` 比较（自定义 provider 需在 `models.json` 声明；未声明 = 容量未知）。判定只有两个结果：

- **放得下**（占用 + 预留 ≤ 窗口）→ 正常切换。
- **放不下或容量未知** → 不切：保持当前模型，发一次性 warning（含目标模型与占用数字），链继续。不为切换而裁剪上下文、不停机换窗、不干预已发生的压缩——上下文压力由链连续机制（compact-and-continue）接管。

切不了就不切：模型路由是偏好，不是义务。

阶段内手动 `/model` 锁定该阶段（hook 不会覆盖）；下一个 stage 边界恢复 `modelStrategy`。手动切到装不下当前上下文的模型只产生建议性警告，永不 block。

路由在两种情况下触发：显式 `/skill:` 命令，以及 session 内阶段读取——链内衔接读取下一阶段 `SKILL.md` 是唯一无提示的读取路径（pipeline skill 已对自动模型选择隐藏，`disable-model-invocation: true`，ADR-0004）。直接键入的命令，与作为唯一 `pi -p @file` 参数首行的同一命令，都会触发路由；该载体形态只在会话首条 user 输入时生效，后续附件（含 `/skill:` 示例文本的文档）永远不路由。若未配置策略，路由不做任何事——不会碰当前会话模型。项目级配置优先；缺失的键回退到全局 `~/.pi/agent/settings.json`。

headless 模式（`pi -p`、`--mode json`）下，路由通知与警告（无效策略引用、模型不存在、缺 API key、未知 thinking 档位）以每行一个 JSON 对象写入 **stderr**——stdout 保持应答流：

```json
{"source":"ce-core","event":"stage-routing","stage":"03-work","level":"info","message":"Switched model for 03-work: provider/model"}
```

已知限制：显式 `--model`/`--thinking` CLI 参数不会钉住会话以免受阶段路由影响——input hook 的切换仍可能覆盖它。必须保持 flag 权威的编排器应在传 prompt 时去掉 `/skill:` 前缀，或从 `modelStrategy` 移除该阶段。

**缓存保温：** pi ≥ 1.5.1 默认 `"cacheWarming": "idle"`，已覆盖 Super Pi 的长工具执行与 2–5 分钟 `isolated_review` 阻塞（并在 run 间保温最长 30 分钟）——无需任何配置。更老的 pi 版本才需要在同一 settings 文件（项目 `.pi/settings.json`，或全局 `~/.pi/agent/settings.json`）加 `"cacheWarming": "streaming"`，避免下次调用重付全价输入。含 per-model compaction 预算的完整示例见 [pipeline config](skills/references/pipeline-config.md)。

## 设计哲学与致谢

**80% 规划和审查，20% 执行。**

目标不是让 AI 更快地写代码，而是让 AI 写之前先想清楚、写之后认真审查，并把解决过的问题沉淀下来。

Super Pi 不是 fork，也不是 wrapper。它从下面这些项目中提取有价值的方法，并用 Pi 原生的 skills、tools、artifacts、checkpoints 和 handoffs 重新实现。

| 项目 | Super Pi 借鉴的核心内容 |
|------|--------------------------|
| [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | “Use when” 技能触发条件、source-driven verification、stop-the-line hard gate、anti-rationalization、五轴 review baseline。仅作为嵌入式微模式吸收，不新增 skills/tools/commands/agents。 |
| [everything-claude-code (ECC)](https://github.com/affaan-m/ECC) | Checkpoint 断点续传、持续学习循环、token-conscious agent workflow 设计。（仓库已改名，原链接失效。） |
| [humanlayer/12-factor-agents](https://github.com/humanlayer/12-factor-agents) | context window ownership、压缩已解决错误、限制重复重试、预取明显前置数据。作为轻量上下文卫生规则吸收到现有 Phase 1 pipeline 中。 |
| [superpowers](https://github.com/obra/superpowers) | 严格 TDD gates、设计检查清单、review discipline、rationalization table（借口 → 现实对照表），以及“agent 需要硬门禁而不是温和建议”的理念。 |
| [compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin) | think → plan → build → review → learn 五步循环、knowledge compounding 骨架，solution retirement（知识须能退出，而非只增不减），以及 guard 削弱裁决路由（会削弱本次变更新增或收紧的安全/防护检查的修复归人裁决——永不 autofix）。 |
| [gstack](https://github.com/garrytan/gstack) | YC 式 forcing questions、CEO Review 认知框架、Browser QA 模式、failure maps、evidence-first validation。 |
| [mattpocock/skills](https://github.com/mattpocock/skills) | 领域词汇表（`GLOSSARY.md` 为规范名，`CONTEXT.md` 兼容读）、轻量 ADR（三条件门槛 + "What qualifies" 清单）、反馈环优先调试纪律、deep-module 词汇（含 internal seams/rejected framings）、拷问纪律（事实 vs 决策、一次一问、发现阶段以「每条事实已查证」为完成判据）、review Spec 轴、out-of-scope 知识库。以自包含 `skills/references/` 内容形式吸收——无外部路径依赖、无 issue tracker 依赖，不碎接独立技能（super-pi 现有 01-brainstorm/domain-language/module-design 已覆盖主动纪律）。 |
| [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | The Ladder（7 级极简决策链：需要存在吗 → 代码库复用 → stdlib → 平台原生 → 已装依赖 → 一行 → 最小实现）、`debt:` 债务标记约定（指名上限与升级触发条件）、依赖轴 review 标签（`stdlib:` / `native:` / `dependency:`，流入 04-review Standards 轴）、review 边界值探测（对变更触及的每个 limit 探测紧邻下值/等值/紧邻上值，对照代码声明的规则验证）、裁决三分法（`real` / `false-positive` / `intended`，与 severity 正交，传递至增量复审）、not-checked 声明（review summary 与完成清单中的 `PARTIAL`/`BLOCKED`）。嵌入 `rules/common/` 与 04-review 工作流——不吸收三档强度、hooks/MCP、band/ledger、独立技能（task-to-pr 拒绝；其方法论按 L2 粒度吸收）。 |

---

## 快速开始

```
你: 我想做一个帮助独立开发者找到用户的工具

→ 01-brainstorm: YC 风格追问 → docs/brainstorms/requirements.md
→ 02-plan: RED→GREEN→REFACTOR 单元 → docs/plans/plan.md
→ 03-work: inline 执行,断点续传
→ 04-review: 结构化发现,可选浏览器 QA
→ 05-learn: 沉淀技术方案与工程摩擦

你: 继续
→ /skill:06-next 自动推荐下一个步骤
```

**中断后恢复:**
```
你: /skill:03-work docs/plans/plan.md
→ 自动加载 checkpoint,跳过已完成单元,从断点继续
```

---

## Token 消耗

新对话开销: **~4,130 tokens** (200K 上下文的 2.1%)。测量基于 v0.24.0，此后未重测——当前构建为 12 个 CE 工具（测量时 14 个），该数字应作数量级参考而非当前精确值。

| 组件 | Tokens |
|------|--------|
| 17 个 skill 注册 | ~1,710 |
| 22 个 tool schemas | ~2,420 |
| Skill 内联 (每次调用) | ~300–1,200 |

按需加载:只加载当前需要的 skills。

详细评估 → [public/token-cost-evaluation.md](./public/token-cost-evaluation.md)（包含 per-skill 详细分解和测量方法）

---

## 生成的结构

```
your-project/
├── docs/
│   ├── brainstorms/      # 需求文档
│   ├── plans/             # 执行计划
│   ├── adr/               # 架构决策记录（按需创建）
│   └── solutions/         # 知识卡片
└── .context/
    └── compound-engineering/
        ├── checkpoints/  # 断点文件
        ├── dialogs/      # 对话状态
        └── history/       # 执行历史
```

**把所有文件提交到 git** ——这些文件是项目的可追溯记忆。

---

## 技术架构

- **7 个 skills** 配专用工具
- **12 CE + 10 Pi 内置工具**
- **~4,900 行** TypeScript, **329 个测试** (1465 assertions)
- **渐进式规则加载** ——只加载当前任务需要的

规则放在 `rules/`（10 个通用 + 语言特定：TypeScript、Python、Go、Rust、Web、PHP、Java、C++，外加框架叠加层 React、React Native、Vue——当 `package.json` 声明依赖时叠加到语言规则之上）。项目级规则优先；项目还可通过项目级 `rules/language-detection.md` 标记表 + 自带规则目录新增其他语言（追加 + 同名覆盖）。

---

## 更新日志

- **0.55.1** — `05-learn` 将上下文浪费和用户介入列为已观察到的工程摩擦影响示例。
- **0.55.0** — `05-learn` 独立沉淀工程摩擦到 `docs/frictions/`（证据准入、同一发生实例去重）；隔离评审未产出 findings 时改为降级，不再误报完成。
- **0.54.1** — `tool_result` 过滤现在保留 `structuredContent` 且不过滤嵌套调用，codemode 脚本重新拿到 `exit_code` 与完整输出。
- **0.54.0** — 新版默认许可证改为 MITNC-1.0。

完整版本历史请查看 [CHANGELOG_CN.md](./CHANGELOG_CN.md)。

## 仓库

- **GitHub**: https://github.com/leing2021/super-pi
- **npm**: https://www.npmjs.com/package/@leing2021/super-pi

## 许可证

从 0.54.0 起，Super Pi 自有内容采用 [MITNC-1.0（MIT + NO CLAUDE）](./LICENSE)。此许可证允许查看源码，但不符合 OSI 开源定义；第 2 节排除 Anthropic 等指定主体。[第三方及保留 MIT 的内容](./THIRD-PARTY-NOTICES.md)仍适用所列许可。变更不影响已按 MIT 授出的权利。

