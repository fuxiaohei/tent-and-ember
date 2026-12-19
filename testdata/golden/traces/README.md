# P2.6 对拍 trace 语料（TS 侧生成）

## 生成命令

```sh
cd tiny-town-go
node scripts/trace.mjs            # 写入 testdata/golden/traces/
node scripts/trace.mjs <outdir>   # 也可指定输出目录
```

- 生成器：`scripts/trace.mjs`（纯 Node ESM，经 vite SSR 加载 TS 源码执行；不向 `../tiny-town` 写任何文件）。
- `tsRev` = 生成时 `git -C ../tiny-town rev-parse --short HEAD` = **354c5b9**（P9.0 参考已升 v0.4.16 `a6b4819`；语料未重生成前本值保持 354c5b9，P9.6 换代）。
- 网格帧 `frame` = `{"cols": 32, "rows": 40}`（GRID_COLS/GRID_ROWS）。

## 语义摘要（P26-CONTRACT 要点）

- **步进语义 = Go `internal/simtest.Run`**：checkpoint step=0 是初始态；每步先按数组序填 `at == step-1` 的命令，再 `input.realSeconds = realSecondsPerStep; world.tick()`；checkpoint step ∈ [0, steps] 严格升序。
- **命令**是扁平对象 `{at, kind, ...args}`，`tile` 恒为具体 `{"col","row"}`（生成器内部的 auto/ref 挑格已解析落盘，Go 侧零挑格逻辑）。
- **checkpoint state**：`save` = `JSON.parse(JSON.stringify(world.save()))`（step>0 删 `props` 键，树石基底只在 step 0 校验一次）；`readings` = `world.view()` 去掉 `grid/tiles/props/fish` 四键后原样。形状以 TS 为权威侧。
- **realSecondsPerStep**：30d 家族 = 2.4（1440 游戏秒/步 × 1800 步 = 30 整天）；fine 家族 = 0.1（60 游戏秒/步 × 4320 步 = 3 天）。
- **变速变体**（`-speed`，2 个 seed）含 speed 命令（含一段 speed=0 暂停），步数按变速段折算加大到最终游戏秒 ≥ 30 整天、取 60 的倍数步。fine 家族的变速段 2× 与暂停对冲，总游戏秒仍是 3 整天。
- **挑格规则**（镜像 TS `test/world/harness.ts`）：camp = 能落 base-camp 里「六邻空地最多」的一格；freeSpot = `grid.cells` 顺序第一个能落的格子（`placeBlock==null`，费用/田格/旗标一并放行）。
- **两遍法**：pass1 闭环试探拿确定性事实（挑格、商队在场窗口、科技买得起/建成的时刻），pass2 按解析后的命令回放采样。生成器跑两遍输出逐字节一致（确定性自证）。
- **v0.4.8 命令词表**：在 v0.4.0 基础上新增 `upgradeQuarry` / `upgradeResidence` / `weatherPin`（`weather` 为 `snow`/`sunny`/`cloudy`/`rain` 或 `null` 松开），并新增 AGE III 完整线与雪/趋势场景。
- **确定性随机**：TS 侧唯一 `Math.random` 消费点（`RefreshOffer → techCardSlots`）由生成器按「本期行程 `startAt` + 当前纪元」播种 `mulberry32(mixSeed(startAt, age, 7919))`；Go 侧 `RefreshOffer` 同式，语料不再依赖机器随机数。
- **拒绝路径也是语料**：商队不在场的 trade、买不起的 buyTech、条件不齐的 upgradeCamp/upgradeLumberCamp/plantationCrop 照发不误（合同允许空转），Go 侧必须同样「当没点」。

## 场景一览

> 场景定位（v0.4.8）：`seed-999-45d` / `seed-7777-45d-hoard` 是 45 游戏日 AGE I/II 长局，覆盖交易/买科技/客人/换茬与拒绝路径；建镇（great-camp）、节庆确认、订单交割、AGE III 完整线由 `seed-999-age3-220d` 覆盖，雪/趋势由 `seed-42-snow-20d` 覆盖。

| 场景 | seed | realSecondsPerStep | steps | commands | checkpoints | 末游戏秒数 |
| --- | --- | --- | --- | --- | --- | --- |
| `seed-999-45d.json` | 999 | 2.4 | 2700 | 110 | 31 | 3888000 |
| `seed-7777-45d-hoard.json` | 7777 | 2.4 | 2700 | 54 | 31 | 3888000 |
| `seed-20261113-30d.json` | 20261113 | 2.4 | 1800 | 54 | 31 | 2592000 |
| `seed-1-30d.json` | 1 | 2.4 | 1800 | 57 | 31 | 2592000 |
| `seed-7777-30d.json` | 7777 | 2.4 | 1800 | 65 | 31 | 2592000 |
| `seed-42-30d.json` | 42 | 2.4 | 1800 | 46 | 31 | 2592000 |
| `seed-12345-30d.json` | 12345 | 2.4 | 1800 | 55 | 31 | 2592000 |
| `seed-999-30d.json` | 999 | 2.4 | 1800 | 52 | 31 | 2592000 |
| `seed-31337-30d.json` | 31337 | 2.4 | 1800 | 50 | 31 | 2592000 |
| `seed-271828-30d.json` | 271828 | 2.4 | 1800 | 27 | 31 | 2592000 |
| `seed-8675309-30d-speed.json` | 8675309 | 2.4 | 1860 | 57 | 32 | 2635200 |
| `seed-1000000-30d-speed.json` | 1000000 | 2.4 | 1860 | 59 | 32 | 2635200 |
| `fine-42-3d.json` | 42 | 0.1 | 4320 | 28 | 7 | 259200 |
| `fine-20261113-3d.json` | 20261113 | 0.1 | 4320 | 27 | 7 | 259200 |
| `seed-999-age3-220d.json` | 999 | 2.4 | 13200 | 774 | 45 | 19008000 |
| `seed-42-snow-20d.json` | 42 | 2.4 | 1200 | 21 | 61 | 1728000 |

## 丰富度核对（30d 家族）

- **seed-20261113-30d**：建筑种类 9 种 [base-camp/lumber-camp/quarry/residence/plantation/market/warehouse/sawmill/smokehouse]；trade 成交 10 次（共发 12 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 1 次、金币买入✓；buyTech 成功 0 次；sitePause 开 4 / 关 4；upgradeLumberCamp 未成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、buyTech 成功 0、upgradeLumberCamp 未成功、plantationCrop→corn 未成功**
- **seed-1-30d**：建筑种类 9 种 [base-camp/lumber-camp/quarry/residence/plantation/market/warehouse/sawmill/smokehouse]；trade 成交 10 次（共发 13 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 1 次、金币买入✓；buyTech 成功 1 次；sitePause 开 4 / 关 4；upgradeLumberCamp 成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、plantationCrop→corn 未成功**
- **seed-7777-30d**：建筑种类 9 种 [base-camp/lumber-camp/quarry/residence/plantation/market/warehouse/sawmill/smokehouse]；trade 成交 17 次（共发 19 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 1 次、金币买入✓；buyTech 成功 1 次；sitePause 开 5 / 关 5；upgradeLumberCamp 成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、plantationCrop→corn 未成功**
- **seed-42-30d**：建筑种类 7 种 [base-camp/lumber-camp/quarry/residence/plantation/market/sawmill]；trade 成交 8 次（共发 10 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 0 次、金币买入✓；buyTech 成功 1 次；sitePause 开 3 / 关 3；upgradeLumberCamp 成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 成功；**未满足：缺 warehouse、upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、guests 未答复、plantationCrop→corn 未成功**
- **seed-12345-30d**：建筑种类 9 种 [base-camp/lumber-camp/residence/quarry/plantation/market/warehouse/sawmill/smokehouse]；trade 成交 5 次（共发 8 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 0 次、金币买入✓；buyTech 成功 0 次；sitePause 开 7 / 关 7；upgradeLumberCamp 未成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、guests 未答复、buyTech 成功 0、upgradeLumberCamp 未成功、plantationCrop→corn 未成功**
- **seed-999-30d**：建筑种类 9 种 [base-camp/lumber-camp/quarry/residence/plantation/market/warehouse/sawmill/smokehouse]；trade 成交 8 次（共发 10 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 1 次、金币买入✓；buyTech 成功 1 次；sitePause 开 3 / 关 3；upgradeLumberCamp 成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、plantationCrop→corn 未成功**
- **seed-31337-30d**：建筑种类 9 种 [base-camp/lumber-camp/quarry/residence/plantation/market/warehouse/sawmill/smokehouse]；trade 成交 7 次（共发 9 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 0 次、金币买入✓；buyTech 成功 1 次；sitePause 开 3 / 关 3；upgradeLumberCamp 成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、guests 未答复、plantationCrop→corn 未成功**
- **seed-271828-30d**：建筑种类 3 种 [base-camp/lumber-camp/residence]；trade 成交 0 次（共发 3 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 0 次、金币买入✗；buyTech 成功 0 次；sitePause 开 1 / 关 1；upgradeLumberCamp 未成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：建筑种类 <6、缺 market、缺 warehouse、缺 sawmill、缺 plantation、缺 quarry/smokehouse、trade 成交 0、upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、guests 未答复、buy 未成交、buyTech 成功 0、upgradeLumberCamp 未成功、plantationCrop→corn 未成功**
- **seed-8675309-30d-speed**：建筑种类 8 种 [base-camp/lumber-camp/quarry/residence/plantation/market/warehouse/sawmill]；trade 成交 11 次（共发 13 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 0 次、金币买入✓；buyTech 成功 1 次；sitePause 开 3 / 关 3；upgradeLumberCamp 成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、guests 未答复、plantationCrop→corn 未成功**
- **seed-1000000-30d-speed**：建筑种类 9 种 [base-camp/lumber-camp/quarry/residence/plantation/market/warehouse/sawmill/smokehouse]；trade 成交 8 次（共发 11 单）；v0.4.0：建镇未成功、节庆确认✗、订单交割✗、客人答复 1 次、金币买入✓；buyTech 成功 0 次；sitePause 开 5 / 关 5；upgradeLumberCamp 未成功；plantationCrop→corn 未成功；mealChoices 改动 4 次；upgradeCamp 空转；**未满足：upgradeGreatCamp 未成功、confirmFestival 未确认、deliverOrder 未交割、buyTech 成功 0、upgradeLumberCamp 未成功、plantationCrop→corn 未成功**

## v0.4.8 新特性覆盖（跨场景）

- 新建筑/升级：`migrant-camp`、`clay-pit`、`iron-mine`、`brick-kiln`、`workshop`、`stone-yard`、`stone-residence`、`great-camp` 全部出现
- AGE III 科技：`land1`、`cabbage-head`、`wheat-ear`、`stone-residence`、`bricks`、`dig-stone`、`tool-forge`、`machinery`、`stone-roads` 全部买下
- 建城收尾 ✓ · 工具架填货 ✓ · 雪覆盖峰值 0.20 · 趋势方向 up/down
- 新命令：`upgradeQuarry`×1 · `upgradeResidence`×1 · `weatherPin`×4

checkpoint 节奏：30d 家族 step 0、每 60 步、末步；fine 家族每 720 步（含末步）；AGE III 家族每 300 步；雪/趋势家族每 20 步。
