# GRAVITY SPHERE — Codex 项目启动包

> 状态：阶段 2 推台物理实验与阶段 3 小型 JPC 试作
>
> 目标设备：Apple Silicon Mac（当前已知设备：M1 / 8GB）  
> 当前实验技术栈：Three.js + Rapier 3D + TypeScript（仍属暂定，未冻结为最终方案）

## 项目定位

GRAVITY SPHERE 是一款原创、免费、无真钱交易的网页 3D 物理街机游戏设想。核心体验融合推币、真实球体物理、机械抽选、小游戏、JPC（Jackpot Chance）和冒险式世界探索。

项目已从设计交接进入最小物理实验。当前可运行内容用来验证往复推台、球体碰撞、落球传感、唯一结算与性能基线；它不是完整游戏，数值也不是最终设计。

## 当前可运行内容

- 主推台 60 Hz 固定物理步进及最大追帧限制。独立抽选装置保留 120 Hz。
- 固定种子的三级水平台面。三块 40:20:4 的扁长方体推块有可承接投放球的移动顶面，前缘各自推进至台面中点。球群把前排物件挤出正面或末段侧口。
- 可选球体、勒洛四面体、椭球、三棱锥与混合投放。调试面板可调接触摩擦和滚动阻力，并统计侧漏占比。
- 开局 144 件，推板待机。千颗压力测试重开后，从开局球群继续分批投放，可查看同屏峰值、出口计数和越界回收。
- 点「投放 JPC 测试资格球」，再启动推块。金球从正面被挤落后进入单孔抽选。独立抽选球以随机角度和初速度进入无障碍环形轨道，实际穿孔时锁定 JP 类型。对应轮盘原地发球，约一分钟后由实体穿孔决定 JP 或 100、200、300 颗普通奖。奖球会分批落到主推台。
- 「物理调试」可启用固定长方体球塔。塔内球为实例化显示，台上运动的球与容器整体碰撞。
- 落球唯一 ID 结算、越界回收分流和最大活跃球数。
- 暂停、加球、同种子重置、物理碰撞体调试线和事件流。
- 窗口自适应的桌面/移动端实验 UI。

## 本地运行

要求 Node.js 22.12+ 和 pnpm 11。当前机器默认 Node.js 18.16.1 不满足 Vite 8 要求，请先通过任一 Node 版本管理器切换版本；`.nvmrc` 提供了建议版本。

```bash
pnpm install
pnpm dev
```

浏览器打开终端显示的本地地址。验证命令：

```bash
pnpm typecheck
pnpm test
pnpm build
```

## 先读什么

1. `AGENTS.md`：所有 Codex 任务必须遵守的边界。
2. `docs/REQUIREMENTS_STATUS.md`：唯一的需求状态索引。
3. `docs/LEGACY_SOURCE_AUDIT.md`：旧版源码可用性结论。
4. `docs/GAME_DESIGN.md`：玩法框架。
5. `docs/PHYSICS_DESIGN.md` 与 `docs/JPC_DESIGN.md`：物理和奖励挑战设计。
6. `docs/MAC_M1_8GB_GUIDE.md`：在当前 Mac 上开始工作的建议。

## 文档清单

| 文件 | 用途 |
|---|---|
| `AGENTS.md` | AI 开发规则、范围和验收原则 |
| `docs/REQUIREMENTS_STATUS.md` | 已确认、暂定、待决定、弃用内容 |
| `docs/GAME_DESIGN.md` | 核心循环、系统与边界 |
| `docs/PHYSICS_DESIGN.md` | 推台、球体、机械装置与验证方式 |
| `docs/JPC_DESIGN.md` | JPC 获取、保底、JP 流程 |
| `docs/ART_DESIGN.md` | 世界观、3D 与角色美术方向 |
| `docs/KNOWN_ISSUES.md` | 已知问题和风险 |
| `docs/ROADMAP.md` | 从文档到原型的阶段路线 |
| `docs/OPEN_SOURCE_AND_ASSETS.md` | 开源、版权、专利和资源授权计划 |
| `docs/MAC_M1_8GB_GUIDE.md` | 本地环境与性能预算建议 |
| `docs/LEGACY_SOURCE_AUDIT.md` | 旧版材料检查结果 |
| `docs/PROTOTYPE_SCOPE.md` | 当前最小物理实验的包含/排除范围 |
| `docs/TEST_PLAN.md` | 自动门禁、人工检查与 M1 / 8GB 基线方法 |
| `docs/ASSET_LEDGER.md` | 直接依赖、资源来源和授权状态 |

## 当前结论

- M1 / 8GB 足以开始小规模网页 3D 原型，但性能目标必须通过实机测量确认。
- 启动包中没有可复用的旧版源码、模型、贴图、音频或试玩 HTML；当前代码是新建实验。
- 所以旧版不可在当前材料下运行或复用；若以后找回文件，需重新审计。
- 2026-11-30 用户已批准开始初步策划和开发，当前仅执行 `docs/PROTOTYPE_SCOPE.md` 定义的可逆物理实验。

## 下一步（尚未自动进入）

先在目标 M1 / 8GB 上执行 `docs/TEST_PLAN.md` 并记录基线。进入竖直切片前，仍需确认小游戏、JPC 物理装置和许可证方案。
