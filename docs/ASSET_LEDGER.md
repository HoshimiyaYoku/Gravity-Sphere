# 依赖与资源台账

> 2026-12-17 更新。代码采用 [AGPL-3.0-only](../LICENSE)，原创美术、音乐、音效和剧情采用 [CC BY-SA 4.0](../LICENSES/CC-BY-SA-4.0.txt)。[授权说明](OPEN_SOURCE_AND_ASSETS.md)列出具体范围和署名示例。

## 直接代码依赖

| 资源 ID | 版本 | 用途 | 来源 | 包声明许可证 | 修改/再分发 | 状态 |
|---|---:|---|---|---|---|---|
| `@dimforge/rapier3d-compat` | 0.21.0 | 3D 物理/WASM 兼容包 | npm / Dimforge Rapier | Apache-2.0 | 未修改，WASM 编码在 JS 包内 | 试玩版随附 LICENSE，包内无独立 NOTICE |
| `three` | 0.187.0 | WebGL 渲染 | npm / three.js | MIT | 未修改，构建时打包 | 试玩版随附 LICENSE |
| `@types/three` | 0.187.0 | Three.js 类型 | npm / DefinitelyTyped | MIT | 仅开发时 | 内部原型可用 |
| `typescript` | 7.0.2 | 类型检查 | npm / Microsoft | Apache-2.0 | 仅开发时 | 内部原型可用 |
| `vite` | 8.4.0 | 开发/构建 | npm / Vite | MIT | 构建时注入模块预加载代码 | 试玩版随附 LICENSE.md |
| `vitest` | 5.1.2 | 自动测试 | npm / Vitest | MIT | 仅开发时 | 内部原型可用 |
| `@rolldown/binding-wasm32-wasi` | 1.3.4 | 签名桌面运行时的构建回退 | npm / Rolldown | MIT | 仅开发时 | 内部原型可用 |

详见按 `pnpm-lock.yaml` 核对的[依赖许可清单](DEPENDENCY_LICENSES.md)。试玩版随附 Three.js、Rapier 和 Vite 的许可文件。此清单记录包的许可声明，尚未逐个审计其内嵌资源。

## 美术、字体与音频

第十一轮的后场、竖盘、行星与星图、孔牌和拖尾使用项目原创 Three.js 及 Canvas 代码。小步舞曲与金属落球为原创 Web Audio 程序合成，代码随 AGPL-3.0-only。复用现有 SVG 徽记，无新增外部素材或依赖。`docs/screens/jp11-*.png` 为本项目实机渲染截图，署名 Gravity Sphere contributors，按 CC BY-SA 4.0 发布。

第九轮中，`JackpotStage.ts`、`JackpotGlass.ts` 的星球纹理、机械、光环和屏幕用项目原创 Three.js 与 Canvas 代码生成。跑灯用 CSS，庆典乐句与配器用项目原创 Web Audio 代码生成，随程序采用 AGPL-3.0-only。复用项目自有余烬、星轨、星炉徽记与原有音效。文档 `docs/screens/jp9-*.png` 为本项目试玩截图，署名 Gravity Sphere contributors，按 CC BY-SA 4.0 提供。本轮未导入第三方素材。

标题旁的四段修复线路、菱形节点与光晕是本项目原创 CSS 图形。引水轮、传动轴、定星环与日曜镜的修复提示为原创试作文本。

当前无外部模型、纹理、图标、网络字体、音效或音乐。场景由 Three.js 程序几何、CSS 和操作系统字体构成。

### 暂定实验 · 遗迹星仪机台

| 原创资源 | 来源与工具 | 用途 |
|---|---|---|
| 星炉九槽铸盘、球体、主屏计分与节拍 | 本仓库 `src/jpc/ForgeView.ts` 和 `src/audio/ObservatoryScore.ts`，Three.js、Canvas 与 Web Audio 合成 | 星炉 JP，沿用机台原有音效，无新增外部资源 |
| 铸铜拉痕、星芒灯箱招牌 | 本仓库 `src/art/observatory.ts`，Canvas 2D 绘制 | 柜体包边、顶部灯箱 |
| 矩形玻璃柜、检修门、侧仓台架、接球盘嵌线 | 本仓库 `src/art/ObservatoryCabinet.ts`，Three.js 程序建模 | 星仪机身 |
| 遗迹地平线星图 | 同上，程序绘制山脊、柱廊、穹顶、星点与分度线 | 主屏底图 |
| 七枚印记与活动分度环 | 同上，单张八格透明图集 | 待机、复燃、冷却、配重、球塔与双 JP 演出 |
| 特殊球推出提示、星环球标 | 本仓库 `src/draw/FrontDropBanner.ts`，Canvas 2D 绘制 | 主屏左上角的正面回收提示 |
| 翼形机械宝箱、发光星石与锁芯、七座星桥、双星轨道、金线和翻倍徽章 | 本仓库 `src/art/relics.ts`，自绘 Canvas 几何与渐变 | 待机、落球、蓄能、开盖、多轮实体抽选及倍率指示 |
| WIN 立体字、派彩进度条、奖励星芒 | 本仓库 `src/draw/SupplyReceipt.ts`，Canvas 2D 与系统字体，复用项目原创 SVG | 补给揭晓与上轨真实出球计数 |
| 抽选碗和 JP 追光、孔沿色环、推台灯带 | 本仓库 `src/art/CabinetShow.ts`、`src/jpc/JackpotWheelView.ts`，共享光晕贴图和实例化几何 | 指示实体球位置、当段目标孔与抽选进度 |
| 台缘、内壁、推块、接球槽和抽选台灯带 | 本仓库 `src/art/PlayfieldLights.ts`，原创 GLSL 灯芯、光晕及台面受光，沿用 Three.js 标准材质 | 抽选、发球和派奖时让邻近球面、金球与台面同步着色 |
| 抽选乐段与合成鼓组 | 本仓库 `src/audio/ObservatoryScore.ts`，Web Audio 合成铜管、贝斯、琶音及鼓组 | 八小节原创旋律，按贴孔、JP 类型和机械制动变化，无外部采样 |

以上素材由本项目使用 Codex 编写生成代码，随源码复现，文字使用系统字体。未导入外部底图、字体或模型。

### 暂定实验 · 机台音效

2026-12-02，本项目用 Codex 编写 `tools/generate-cabinet-sounds.py`，以 Python 标准库合成钢轨、铜器和玻璃的短促共鸣。原创样本存放在 `src/audio/clips/`，均为 22.05 kHz 单声道 PCM WAV，可用该脚本重新生成。

| 样本 | 对应动作 |
|---|---|
| `sector.wav` | 主屏指针跨格，155 毫秒原创合成的铜管五度、低鼓与弦乐起音 |
| `rail.wav` | 手投球实际进入钢轨 |
| `impact.wav` | 已停用的球间碰撞声试样，保留源文件 |
| `catch.wav` | 球从正面落入接球槽 |
| `charge.wav` | 蓄能满格开奖 |
| `reveal.wav` | 轮盘揭晓、火种抽选或 JP 类型锁定 |
| `award.wav` | 核心复燃、JP 派奖或球塔入账 |
| `spark.wav` | 单格蓄能 |
| `launch.wav` | 抽选装置发球 |
| `rim.wav` | 实体球首次贴近孔沿 |
| `lock.wav` | 单孔停盘与 JP 落孔 |
| `cascade.wav` | 塔身散开 |
| `grand.wav` | 余烬大奖与星轨满塔的庆典乐句 |

2026-12-15，本仓库 Codex 原创八小节星仪主题曲，音符、节奏与配器在 `src/audio/ObservatoryScore.ts`，以 Web Audio 实时合成。机柜灯阵、星云底图、双彗星光冠与星屑由 Canvas 和 Three.js 生成。沿用项目原创资源的授权状态。

声音由谐振分音、敲击时序和衰减包络合成。全部波形由本项目生成，无第三方录音。原创音效采用 CC BY-SA 4.0，生成脚本采用 AGPL-3.0-only。

### 街机侧护板和按钮铭刻

单孔装置的搪瓷回球板使用本项目原创的 Canvas 星纹、黄铜边框和导向刻线。冷暖仓灯复用机柜合批几何，均由代码生成。

V 形前窗、透明接球护罩、侧翼、黄铜包边与夹件由本项目在 Three.js 中按碰撞几何生成。操纵台采用 `art-study` 分支提交 `f56d9db` 的十二枚原创手绘 SVG，位于 `src/art/icons/`。投球、补球、推块与暂停、重置、音效开关、近景与返回、资格环、JP 和球塔各使用对应图形。原始文件随源码保留，页面以文字颜色绘制。图标由本项目使用 Codex 制作，采用 CC BY-SA 4.0。

### 潮汐迷宫

2026-12-16，本项目用 Canvas 和 Three.js 绘制水位刻度、罗盘、金属摆杆、槽牌、橙色抽选球与轨迹。绘图代码见 `src/draw/TideMazeView.ts`，复用 `src/art/relics.ts` 的宝石画法、星环及球体 SVG、现有发球与落槽音效。未引入外部素材。代码沿用 AGPL-3.0-only，原创画面与声音沿用 CC BY-SA 4.0。

### 星泉瀑布

2026-12-16，本项目原创星泉水道、双水轮、七槽铭牌、水滴计分图和流光，见 `src/draw/WaterfallView.ts`。沿用宝石、现有星徽 SVG、发球、闪光与锁定音效。迷宫和瀑布共用 `src/art/displayPlate.ts` 生成机件贴图。代码采用 AGPL-3.0-only，原创画面和音效采用 CC BY-SA 4.0。未新增第三方资源。

## 后续发布核对

- 依赖更新后重新核对锁文件、许可清单和随包的第三方版权声明。
- 若后续加入任何字体、模型、纹理、音频或生成式资源，必须在进入仓库的同一变更中先更新本台账。

轮盘奖格与炉芯补给揭晓复用上述原创 SVG 中的球体、代币、星环、塔与 JP 星徽。盘面按奖项烘入图标，选中格与底盘取用同一张纹理。

2026-12-17 观测站升级。项目原创的 `StarAtlas.ts` 生成星图、推块嵌花和灯箱反射，`ObservatoryCabinet.ts` 与 `JackpotWheelView.ts` 绘制浑天仪、机壳和两色盘面。无外部贴图、截帧、模型或字体。程序 AGPL-3.0-only，独立美术按本项目 CC BY-SA 4.0 署名及相同方式共享。

### 观测站仪表和奖章 · 2026-12-17

- 所有新美术均由 Gravity Sphere 贡献者为本仓库原创，© 2026 Gravity Sphere 贡献者。署名、修改说明及相同方式共享见[许可说明](OPEN_SOURCE_AND_ASSETS.md)。素材按 CC BY-SA 4.0 发布。
- `src/art/icons/` 新绘星仪、余烬、星轨、星炉、瀑布、潮汐和设置七枚 SVG。重绘球、代币、星环、球塔和星徽五枚已有项目奖格，保留原路径。JP 航向盘和外部奖池用同一套图形。
- `src/art/observatoire.ttf` 为项目自绘的 Observatoire GS 数字字体，覆盖 0–9、正负号、逗号和小数点。轮廓坐标和构造程序在 `tools/dial-numerals.py`，运行 `python3 tools/dial-numerals.py` 即可重建。未使用外部字形。字体内嵌作者与许可。
- 工具 [FontTools 4.69.1](https://github.com/fonttools/fonttools) 由 FontTools 贡献者提供，来自 PyPI，MIT。仅在本地将原创轮廓写入字体，未修改，未随仓库或试玩包分发。程序脚本沿用 AGPL-3.0-only。游戏构建与运行不依赖 Python。

`docs/screens/` 内四张截图来自本项目三色试玩版的隔离测试存档。桌面为 1366×850，三张竖图为 390×844 模拟视口。© 2026 Gravity Sphere 贡献者，按 CC BY-SA 4.0 分享。仅用于说明与复测，不打包进游戏。

### 第四轮 · 实况与演出 · 2026-12-17

- [蓝金奖牌边框](../src/art/icons/prize-frame.svg)、修复章节的水轮、齿轮、星环、日曜镜、金球插画、孔位光环和星屑均为 © 2026 Gravity Sphere 贡献者原创，按 CC BY-SA 4.0 共享。沿用本项目运镜样片的演出节奏和已有奖章。未导入外部录像、字体或图片。
- [机内摄像](../src/art/DrawCamera.ts)、[修复与启程](../src/art/RelicShow.ts)、[玩家视野演出](../src/art/PlayerShow.ts)的绘制和投影代码随程序采用 AGPL-3.0-only。机内实况取自当前三维场景，无外部摄像设备、录制或媒体流。

本轮新增 `docs/screens/live.png`、`rail.png`、`repair.png` 和 `jp-award.png`。来自隔离存档的 Chrome 实机画面，使用 1180×758、1120×730 和 390×844 视口。© 2026 Gravity Sphere 贡献者，CC BY-SA 4.0，仅收录在说明文档。

### 第五轮 · 观测站配乐与升塔 · 2026-12-17

原创配乐沿用并扩写待机与单孔旋律。余烬行进曲、星轨六八拍、星炉切分乐句、升塔上行与揭晓乐段见 [Arrangements.ts](../src/audio/Arrangements.ts)。[ObservatoryScore.ts](../src/audio/ObservatoryScore.ts) 通过 Web Audio 合成铜管、弓弦、敲击音与鼓组，未使用外部音源。升塔铭牌沿用原创球塔图标。© 2026 Gravity Sphere 贡献者。旋律、录音与美术 CC BY-SA 4.0，合成与编排程序 AGPL-3.0-only。

[双轨、珐琅斜导轨与星核舱](../src/art/Railworks.ts)使用程序生成的几何体、顶点颜色和实例灯。[升塔星辉](../src/art/TowerAura.ts)由程序着色器生成，未导入第三方机柜、图标、纹理或影片。© 2026 Gravity Sphere 贡献者，原创造型与画面 CC BY-SA 4.0，程序 AGPL-3.0-only。

本轮隔离存档截图 `docs/screens/magazine.png`、`lift.png` 和 `lift-small.png` 来自 390×844 Chrome 视口，© 2026 Gravity Sphere 贡献者，CC BY-SA 4.0，仅收录在文档中。

### 第七轮实景与验证图

机芯、日曜镜、星图、水道纹章及孔沿弧光均由项目内代码生成，未新增模型或外部资源。六格盘和提示复用自有 tide.svg 与 cascade.svg。docs/session7 的四张 PNG 为 Gravity Sphere 贡献者在本轮本地测试中直接截取的原创游戏画面，按 CC BY-SA 4.0 分享，未引入第三方图像。复用时保留作者、项目名、项目链接、许可和改动说明。截图仅存放在开发文档中。

### 第十二轮 · 天秤、水道与星港配乐 · 2026-12-19

[机关与演出](ROUND12.md)由 Gravity Sphere 贡献者原创。Aqueduct、RelicDelivery、JackpotStage、JackpotHall 使用程序几何与 Canvas 图形，机旁图解复用原仓库 SVG，并在 HTML 内新增原创宝箱图形。Arrangements、ObservatoryScore、MetalFoley 使用项目自编旋律和合成模型，无外部录音、音色库或新依赖。程序代码采用 AGPL-3.0-only。独立原创美术、曲谱、音效与本轮 Chrome 截图 `docs/screens/jp12-*.png` 采用 CC BY-SA 4.0，署名 © 2026 Gravity Sphere 贡献者，保留许可链接、标注修改，改编后按相同方式共享。既有第三方依赖保留原许可。

### 第十三轮 · 2026-12-23

[单孔待发](ROUND13.md)复用项目自有球体图标和 CSS 绘制计时条。浏览器截图 `docs/screens/jp13-*.png` 为 © 2026 Gravity Sphere 贡献者原创，适用 CC BY-SA 4.0，署名并附许可、注明修改、按相同方式共享。程序代码依旧为 AGPL-3.0-only。未引入外部素材或运行时依赖。
