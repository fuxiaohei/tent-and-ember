# tools/export-gltf

P3 资产烘焙脚本（TS `src/game/models` → glTF）：把 tiny-town 的模型源资产烘焙成
`cmd/tiny-town/resources/models/*.glb` + 按 kind 分文件的索引 JSON（直接产出到运行时目录，
约定见 [assets/README.md](../../assets/README.md)），运行时装载见 `internal/assets`。

- 几何导出规范：计划 §7.2；格式决策：[ADR-002](../../docs/ADR-002-资产烘焙.md)；
  树 / 石 / 路 / 村民这四类「按实例现算」的资产：[ADR-003](../../docs/ADR-003-实例化资产.md)；
  换季色与透明层混合：[ADR-004](../../docs/ADR-004-换季与透明层混合.md)。
- 文件：`export.mjs` 入口；`bake.mjs` 公共件（几何 → 部件、写 GLB + 读回对账、索引条目、陈旧产物清理）；
  `glb.mjs` 最小 GLB 读写；`buildings.mjs` / `fields.mjs` / `nature.mjs` / `villagers.mjs` 各 kind；
  `terrain.mjs` 地面换季色板（不烘网格，只落常量与对拍基准）。

## 用法

```sh
node tools/export-gltf/export.mjs [outdir]
```

- 缺省写 `<tiny-town-go>/cmd/tiny-town/resources/models`，并同时写对拍基准 `testdata/golden/models/`
  与 `testdata/golden/render/`；给了 `outdir` 就是试烘，不动 testdata。
- `TINY_TOWN_TS_ROOT` 可覆盖 TS 参考仓（缺省上两级 `../tiny-town`，v0.4.16 @a6b4819 冻结拷贝）。
- 经 vite SSR 加载 TS 源码执行（同 `scripts/trace.mjs`），**不向 TS 仓写任何文件**。
- 同一份 TS 源码重复烘焙逐字节一致；输出目录里本轮没写到的 `*.glb` / `*.json` 会被清掉。

## 产物

| kind | GLB | 索引 | 内容 |
| --- | --- | --- | --- |
| 建筑 | `building.<id>.<stage>.glb` × 28 + `building.foundation.glb` | `building.json` | 一建筑一阶段（foundation / construction / finished），部件各一节点；共用夯土台一份 |
| 田地 | `field.<id>.<stage>.glb` × 8 | `field.json` | 莓田 / 玉米田 × 四茬（sown / growing / ripe / harvested） |
| 树 | `tree.<variant>.<tone>.glb` × 6 | `nature.json` | 单位树套件（variant 0/1/2 × tone 0/1），Go 侧按实例摆放（见下） |
| 影圆盘 | `shadow.disc-8.glb` · `shadow.disc-12.glb` | `nature.json` | 单位半径贴地影（石影 8 边、树影 12 边），Go 侧缩放平移 |
| 石 | —— | `nature.json` | icosphere 模板（42 顶点 / 80 面）+ 常量；Go 侧照 `rockModel.ts` 移植 |
| 村民套件 | `villager.<role>[.<选项>].glb` × 31 + `villager.shadow.<build>.glb` × 3 | `villager.json` | 骨头 × 选项的部件，带调色板槽位（见下） |
| 工具 / 车 | `villager-tool.<action>.glb` × 5 · `villager-cart.glb` | `villager.json` | 工具挂 `foreArmR`（以肘关节为原点）；车以村民脚下为原点 |
| 驴 | `donkey.<seed>.glb` × 2 | `villager.json` | 每根骨头一个节点 + 影；骨架 / 笼头点在索引里 |
| 商队 | `caravan.rope.<rest\|walk>.glb` × 2 · `caravan-camp.glb` | `villager.json` | 站位 / 牵绳 / 驻扎营地（人由村民套件按种子拼） |
| 对拍基准 | —— | `testdata/golden/models/*.json` | 树（四季色）/ 石 / 路 / 村民配方的 TS 原样输出 |
| 地面换季色板 | —— | `testdata/golden/render/terrain-seasons.json` | `terrainPalette.ts` 的常量（盐值 / 季节变换表从源码抠出）+ `colorOf` / `groundJitter` / `lakePairSum` 的原样输出 |

## 通用约定（Go 侧装载必读）

1. **坐标**：Y-up，1 单位 = 1 格（`HEX_SIZE = 1`）；建筑 / 田以主格格心为原点，双格建筑的第二格在 +x 方向
   `TILE_STEP_X`。节点变换恒为单位阵——锚点（flame `at`、smoke `at`、flag `anchor`/`yaw`、驴的骨架）
   都在索引 JSON 里。
2. **几何形态**：非索引三角形汤；一个 accessor 一个 bufferView；float32、非归一化；无材质、无贴图、无压缩。
3. **顶点色**：`COLOR_0` 是线性空间浮点，假光照增益会让它超过 1.0（实测最大 1.19）——**不要截断 / 归一化**。
   `glow` 是 VEC4，第四位是透明度。
4. **自定义语义**：three 属性名转大写加下划线前缀（`flagFlex → _FLAGFLEX`、`flameH → _FLAMEH`、
   `flameCore → _FLAMECORE`、`smokeT → _SMOKET`）。**属性集合因件而异**，以索引里的 `attributes` 为准；
   缺的属性按 0 处理。
5. **逐实例属性不进 GLB**：`flameBase` 由 TS 渲染层按每簇火的落点回写，Go 合批时自己写。
6. **空几何不写节点**（渔场地基的 `shadow` 是 0 顶点）；**节点名**不含 `.` 等会被加载器 sanitize 的字符。

索引条目同形：`{ file, bytes, sha256, parts: { <节点名>: { node, name, vertices, triangles, attributes, bbox, at? } } }`；
建筑的旗另归 `flags`（带 `anchor` / `yaw`），建成态另有 `trees`（TS `TreeItem` 原样）。

## 树套件（`nature.json` → `trees`）

一棵单位树 = 模型坐标（y 从 0 起，`baseY` 加在摆放时）+ 四季色 + 风摆柔度 + 裙边标记：

| 属性 | 含义 |
| --- | --- |
| `POSITION` | 模型坐标（原点、不弯、不转、scale 1） |
| `_COLOR_SPRING` / `_SUMMER` / `_AUTUMN` / `_WINTER` | 该季的烘焙色（含假光照），换季直接换这一份 |
| `_SWAYFLEX` | 风摆柔度（按模型高度归一，与 `scale` 无关） |
| `_BOUGH` | 1 = 裙边顶点，模型空间里要再跟着 `yaw` 转一次；0 = 树干 / 圆冠 / 裙尖 |

按 `TreeItem` 摆一棵（`recomposeTrees` 是参考实现，Go 侧照写）：

1. `kit = kits[variant][clamp(round(tone), 0, 1)]`；
2. 逐顶点：`_BOUGH = 1` 的先绕 y 轴转 `yaw`；再 `bx = x + bendX·y`、`bz = z + bendZ·y`；
   `wx = item.x + (bx·cos − bz·sin)·scale`，`wy = baseY + y·scale`，`wz = item.z + (bx·sin + bz·cos)·scale`；
3. 颜色：每个三角形按「实例姿态」与「套件姿态」各算一次假光照（常量在 `trees.shading`），
   `color = _COLOR_<季> × (实例明暗 ÷ 套件明暗)`；当前季与下一季各一份，交给材质按 `seasonBlend` 混；
4. 风摆：`flex = _SWAYFLEX`、`phase = item.swayPhase`、`amp = item.swayAmp × scale`、`rate = item.swayRate`；
5. 树影：`shadow.disc-12` 缩到 `0.46 × scale`，平移到 `(item.x + 0.06·scale, shadow.y, item.z + 0.045·scale)`。

**这是近似**：TS 的裙边半径带 `1 + 0.06·sin(i·2.3 + 5.1·phase)`，相位跟着 `yaw` 走，
套件只能还原「角度」还原不了「半径」。实测 40 棵随机实例：位置最大偏差 0.038 世界单位（默认正交视角 ≈ 0.6 px）、
颜色分量偏差 > 4/255 的占 0.23%，风摆柔度与树影逐位一致——在计划允许的 ≤2% 视觉差异内。
要精确只能把 `pushBough` 移植进 Go（`TREE_SHAPES` 未导出，得抄表）。

## 村民套件（`villager.json`）

村民种子随地图变，整只烘不出来；烘的是「骨头 × 选项」的部件：

| 属性 | 含义 |
| --- | --- |
| `POSITION` | 骨头局部坐标（原点 = 关节；未按体型缩放） |
| `_SLOT` | 0 = 固定色；1..6 = skin / hair / hat / shirt / pants / shoe（取色下标见 `slots[].field`） |
| `_BASE` | 基色（`_SLOT = 0` 时即最终色；否则是烘焙时用的那个色板色） |
| `_SHADE` | 假光照乘子（烘焙色 ÷ 基色） |

拼一只（`assemble` 是参考实现）：`recipe = villagerRecipe(seed)`（移植 `mulberry32` + 固定抽取顺序）→
`shape = skeleton.builds[recipe.build]` → 逐块挑 `options` 全匹配的部件（值可以是允许值数组，如髋骨的
`pack: ["none", "basket"]`）→ 顶点 `x/z × girth`、`y × height`，关节 pivot 同比 → 颜色
`(_SLOT = 0 ? _BASE : palettes[slot][recipe[field]]) × _SHADE`（帽色色板按 `recipe.hat` 取）→ 影用 `shadows[build]`。
工具挂 `foreArmR`；推车挂脚下。骨架每根骨头只挂一件几何，等价刚性蒙皮，不需要 skinning。

## 石 / 路（Go 侧移植）

石头几何由 `RockPlacement.variant` 播种（抖动 / 倾斜 / 平顶 / 脚边碎石），土路几何由整张路网 + 地图种子决定，
都没有可烘的静态网格。`nature.json` 给了 icosphere 模板与常量（抄自 `rockModel.ts`，含模块私有的那些），
算法照 TS 源移植；`testdata/golden/models/` 里的 `rocks.json` / `roads.json` 是对拍基准。

## 地面换季色板（`terrain.mjs` → `testdata/golden/render/terrain-seasons.json`）

地面 / 湖面的换季色没有可烘的网格，是 `render/terrainPalette.ts` 的几个纯函数。脚本做两件事：

1. 把它的**输入**从源码里抠出来落盘：9 个十六进制色、`FLAT_EARTH_SALT` / `LAKE_DEEPEN_SALT` 两个模块私有的盐值、
   四季的 `{ hue, saturation, lift }` 变换表、石头权重——**抠不到就炸**，Go 侧不要再手抄；
2. 落**输出**：`colorOf` 在 15 个采样格 × 8 地形 × 4 季上的结果（两个盐值各命中两支，脚本断言）、
   `groundJitter`、`lakePairSum`。

落盘前先用抠出的常量把 `colorOf` 重写一遍与 TS 比，偏差必须为 0（`terrain.mjs` 里的 `colorOfMine` 就是
Go 移植的参考实现）。Go 侧移植与对拍在 [spike/season/terrain.go](../../spike/season/terrain.go)，
两个色彩空间的坑见 ADR-004。

## 待补

- P3.5：Go 加载器与索引 JSON 的 schema。
