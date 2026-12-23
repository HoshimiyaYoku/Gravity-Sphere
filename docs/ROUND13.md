# 第十三轮 · 自选发球与固定火印

2026-12-23。优先让玩家决定抽选球何时离轨，左右普通投球、自动投球与修复任务沿用原操作。发球时限和绿印助力形式为试玩参数。

[单盘](https://hoshimiyayoku.github.io/gravity-sphere-playtest/?camera=auto#test-ring) · [三盘共振](https://hoshimiyayoku.github.io/gravity-sphere-playtest/?camera=auto#test-triple) · [配重天秤](https://hoshimiyayoku.github.io/gravity-sphere-playtest/?camera=auto#test-balance) · [熔芯追击](https://hoshimiyayoku.github.io/gravity-sphere-playtest/?camera=auto#test-ember) · [调整时限](https://hoshimiyayoku.github.io/gravity-sphere-playtest/#bowl-wait)

| 单孔待发 | 一球三盘 | 固定三印 |
|---|---|---|
| ![发球按钮](screens/jp13-release.png) | ![共振](screens/jp13-trio.png) | ![熔芯追击](screens/jp13-ember.png) |

## 自选发球

单孔碗装好一颗实体球，盘面先转。金色按钮显示剩余时间。点击立即发射，等到零也会发射，不消耗持有球。倒计时可在设置里选 3、5、7 或 10 秒，默认 7 秒，修改下次待发生效，浏览器支持时本地保存。

紫球多盘共用一次发球。配重天秤、金球航向、星桥寻宝和双星共鸣每轮都可选择发球时刻。金球仍要实际推过正面。后场三个 JP、星泉瀑布和潮汐迷宫的机械发射沿用既有程序。

待发时只转盘面，球在原轨道静候。发射时不重新抽初速、方向、盘面或初相。角度取初相加上待发时间与实际滚动时间对应的转角，远征沿用变速映射。只有真实穿孔才能定格。普通盘每秒 1 弧度，晚按约 0.785 秒，在相同球路下可移动一个八格盘的格距。不同发射的球路仍有随机性。减少动态效果时待发位置分步更新。

## 熔芯追击

24 格从头到尾保留第 1、11、21 格三处火印，可重复命中。初始 5 球，累计三印得 JP，两个青色续球位各限一次。绿印助力改为第二印时续投一次，末球取得第二印也能续投。旧版三段试玩独立运行，不再使用绿印。两枚外侧弹钉的横向距离从中心 1.16 移到 1.20，渲染与碰撞共用位置，避免与相邻固定钉夹球。

## 复测

- TypeScript 检查、生产构建、`node_modules/.bin/vitest run --maxWorkers=3` 通过。38 文件 268 项覆盖同球路不同按键时刻、超时与连按、三盘共用、升塔暂停、远征续轮、重置、金球航向和固定印格。
- `node tools/ember-check.mjs 128` 无助力 694 次真实落球，3 局 JP，前版同一组 128 局中 9 局。单局时长中位 54.58 秒。
- `node tools/ember-check.mjs 128 --assist` 每局带绿印，711 次真实落球，6 局 JP。单局时长中位 55.60 秒。两组均未触发 60 秒未落槽告警。结果只用于对照，不能作为长期命中率。
- 卡球复现用连续种子 3601641187、1961109652、320578117、2975013878。调整前第四球停在约 (1.055, 0.311) 超过 120 秒，调整后四次都自然落槽。
- 桌面 Chrome 模拟 320×660、390×844 及桌面 1280×800。核对按钮位置、暂停恢复、设置持久化、自动发射、手动三盘穿孔一次结算三奖。下一轮检验频繁等待和多盘排队的影响，未重跑本版手机真机或 30 分钟验收。

2026-12-23 线上复核通过。[试玩 e7fdaaf](https://hoshimiyayoku.github.io/gravity-sphere-playtest/?v=e7fdaaf&camera=auto#test-triple) 对应[源码 30dad55](https://github.com/HoshimiyaYoku/Gravity-Sphere/tree/30dad55f7ba5ebc86a3f4d92afbbef91b96b700a)。隔离 Chrome 在默认时限下对发球按钮连按两次，单次穿孔结算点火 +1、20 球和 50 球。另将时限改为 3 秒并刷新页面，天秤自动发球。三种 JP、旧三段、两个水道入口与图解正常，21 个发布文件与构建逐字节一致，未捕获页面异常。
