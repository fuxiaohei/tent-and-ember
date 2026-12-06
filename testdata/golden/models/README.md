# testdata/golden/models

P3.2 烘焙时顺带落的对拍基准：`node tools/export-gltf/export.mjs` 在缺省输出目录时写（地面 / 湖面的换季色板在
上一级的 [`render/`](../render/README.md)）。
内容是 TS 侧「按实例 / 按整张地图现算」的四类资产的**原样输出**，供 Go 侧装配 / 移植后逐 float 对拍
（背景见 [ADR-003](../../../docs/ADR-003-实例化资产.md)）。

| 文件 | 内容 | Go 侧对拍对象 |
| --- | --- | --- |
| `trees.json` | `buildTreeBatch(items, spring)` 的几何 / 风摆 / 影 + `collectTreeColors(items, 四季)` 的顶点色 | 树批次器（套件重摆放 + 光照比 + 四季色） |
| `rocks.json` | `pushRock` + `pushRockShadow`（6 种摆放） | 石头移植（模板与常量见 `resources/models/nature.json`） |
| `roads.json` | `buildRoadBatch(roads, yards, seed)`（直链 / 有院子 / 三岔口 / 混合） | 土路移植 |
| `villager-recipes.json` | `villagerRecipe` / `villagerSwatch` × 256 个种子 | 村民配方与头像色移植 |

约定：

- 数值是 float32 的精确值（JSON 里写成最短可还原的十进制）；纯数字数组压成一行，其余缩进 2 格。
  `trees.json` 的 `colorsBySeason` 取的是写进 `Float32Array` 之后的值（TS 渲染用的就是它；
  P3.3 之前 `colorsNext` 记的是取整前的 float64，与现在差 ≤ 3e-8）。
- **禁止单侧修改**：要改先改 TS 参考实现再重烘（`../tiny-town` 是 v0.2.16 冻结拷贝）。
