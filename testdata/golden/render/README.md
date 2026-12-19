# testdata/golden/render

渲染层「按季现算」的颜色的对拍基准：`node tools/export-gltf/export.mjs` 在缺省输出目录时写。
没有可烘的网格，落的是 TS 侧纯函数的**输入（常量）与原样输出**，供 Go 渲染层移植后逐 float 对拍
（方案见 [ADR-004](../../../docs/ADR-004-换季与透明层混合.md)）。

| 文件 | 内容 | Go 侧对拍对象 |
| --- | --- | --- |
| `terrain-seasons.json` | `render/terrainPalette.ts` 的常量（盐值 / 季节变换表从源码抠出）+ `colorOf` × 15 格 × 8 地形 × 4 季、`groundJitter`、`lakePairSum` | 地面 / 湖面的换季色（P4.2；移植在 [spike/season/terrain.go](../../../spike/season/terrain.go)） |
| `camera-anchors.json` | TS `CameraRig` 按固定脚本（resize / pan / rotate / zoomByWheel / reset）驱动后的视角状态、相机位置、正交高度与格心投影锚点 | 正交相机（P4.1；`internal/render/camera.go` 重放同一脚本逐状态比）；`node scripts/camera-anchors.mjs` 生成 |

约定同 [`models/`](../models/README.md)：数值是 float32 / float64 的精确值；**禁止单侧修改**，要改先改 TS
参考实现再重烘（`../tiny-town` 现为 v0.4.16 @a6b4819 冻结拷贝；本目录金样生成自 v0.4.8 @354c5b9，P9.6 换代）。截图基线另在 `spike/season/ref/`。
