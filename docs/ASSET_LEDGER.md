# 依赖与资源台账

> 记录日期：2026-11-30。本表是当前内部实验的直接依赖盘点，不等于发布前的完整许可证审计。

## 直接代码依赖

| 资源 ID | 版本 | 用途 | 来源 | 包声明许可证 | 修改/再分发 | 状态 |
|---|---:|---|---|---|---|---|
| `@dimforge/rapier3d-compat` | 0.21.0 | 3D 物理/WASM 兼容包 | npm / Dimforge Rapier | Apache-2.0 | 未修改；WASM 编码在 JS 包内 | 内部原型可用，发布前补 NOTICE 审核 |
| `three` | 0.187.0 | WebGL 渲染 | npm / three.js | MIT | 未修改；构建时打包 | 内部原型可用 |
| `@types/three` | 0.187.0 | Three.js 类型 | npm / DefinitelyTyped | MIT | 仅开发时 | 内部原型可用 |
| `typescript` | 7.0.2 | 类型检查 | npm / Microsoft | Apache-2.0 | 仅开发时 | 内部原型可用 |
| `vite` | 8.4.0 | 开发/构建 | npm / Vite | MIT | 仅开发时 | 内部原型可用 |
| `vitest` | 5.1.2 | 自动测试 | npm / Vitest | MIT | 仅开发时 | 内部原型可用 |
| `@rolldown/binding-wasm32-wasi` | 1.3.4 | 签名桌面运行时的构建回退 | npm / Rolldown | MIT | 仅开发时 | 内部原型可用 |

`pnpm-lock.yaml` 锁定了完整传递依赖图。公开发布前还需由锁文件生成完整依赖许可证报告，本表不替代该步骤。

## 美术、字体与音频

当前无外部模型、纹理、图标、网络字体、音效或音乐。场景由 Three.js 程序几何、CSS 和操作系统字体构成。

### 暂定实验 · 遗迹星仪机台

| 原创资源 | 来源与工具 | 用途 |
|---|---|---|
| 铸铜拉痕、星芒铭牌 | 本仓库 `src/art/observatory.ts`，Canvas 2D 绘制 | 立柱铸件、台前铭牌 |
| 双塔铸架、子午铜环、侧盘轴座、接球盘嵌线 | 本仓库 `src/art/ObservatoryCabinet.ts`，Three.js 程序建模 | 星仪机身 |
| 遗迹地平线星图 | 同上，程序绘制山脊、柱廊、穹顶、星点与分度线 | 主屏底图 |
| 七枚印记与活动分度环 | 同上，单张八格透明图集 | 待机、复燃、冷却、配重、球塔与双 JP 演出 |

以上素材由本项目使用 Codex 编写生成代码，随源码复现，文字使用系统字体。未导入外部底图、字体或模型。项目素材的公开授权仍待决定。

### 暂定实验 · 遗迹星仪 UI 图标与合成音效

以下均为本项目原创，由本仓库 Codex 手工编写。图标借用机台上的铭牌切角、铜环分度和星芒，音效直接编写音高、时间和音量包络。两组资源均可随源码复现，署名与公开再分发条件随项目素材许可证待决定。

| 原创资源 | 用途 | 路径与格式 |
|---|---|---|
| `token`、`sphere`、`jackpot-star`、`tower`、`meridian-ring` | 代币、球体、JP 星、球塔与子午环标识 | `src/art/icons/`，每项一个同名 SVG |
| `play`、`pause`、`settings`、`volume-on`、`volume-off`、`camera` | 播放、暂停、星盘设置、音量开关与机台近景 | 同上 |
| `info`、`close`、`refresh`、`back`、`check` | 信息铭牌、关闭、刷新、返回与确认 | 同上 |
| `click`、`coin`、`pocket`、`wheelTick` | 按钮轻响、投币双音、落袋回响与轮齿短音 | `src/audio/sfx.ts`，Web Audio 振荡器与增益包络 |
| `jackpotFanfare`、`chargeTick`、`towerFall`、`error` | JP 短乐句、蓄能升音、倒塔低音与轻声否定 | 同上 |

16 个 SVG 均使用 24 × 24 视框和 `currentColor`，单个 290–526 字节，原文件合计 5,705 字节，无字体或外部引用。`src/art/icons.ts` 按文件名提供 SVG 字符串。八种音效共用约 5.2 KiB 的 TypeScript 源码，音频文件为 0 字节。本轮两组资源均保留独立入口，尚未接入游戏。

## 发布前阻塞项

- 项目代码总许可证尚未确定，当前不添加推测性 `LICENSE`。
- 传递依赖的版权声明和再分发条件尚未生成完整报告。
- 若后续加入任何字体、模型、纹理、音频或生成式资源，必须在进入仓库的同一变更中先更新本台账。
