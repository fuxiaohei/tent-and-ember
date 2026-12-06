# tools/export-gltf

P3 资产烘焙脚本（TS `src/game/models` → glTF）：把 tiny-town 的模型源资产烘焙成
`cmd/tiny-town/resources/models/*.glb` + 索引 JSON（直接产出到运行时目录，
约定见 [assets/README.md](../../assets/README.md)），运行时装载见 `internal/assets`。

- 几何导出规范：计划 §7.2；烘焙决策：[docs/ADR-002-资产烘焙.md](../../docs/ADR-002-资产烘焙.md)。
- `export.mjs`：P3.1 建筑烘焙；`glb.mjs`：最小 GLB 写出 / 读回（非索引三角形、float32、无材质）。

## 用法

```sh
node tools/export-gltf/export.mjs [outdir]
```

缺省写 `<tiny-town-go>/cmd/tiny-town/resources/models`；`TINY_TOWN_TS_ROOT` 可覆盖 TS 参考仓
（缺省上两级 `../tiny-town`，v0.2.16 冻结拷贝）。经 vite SSR 加载 TS 源码执行（同 `scripts/trace.mjs`），
**不向 TS 仓写任何文件**。同一份 TS 源码重复烘焙逐字节一致；输出目录里本轮没写到的
`building.*.glb` / `building.json` 会被清掉（建筑从注册表删掉时不留僵尸文件）。

## 产物（P3.1：建筑）

| 文件 | 内容 |
| --- | --- |
| `building.<id>.finished.glb` | 建成态：`body` / `shadow` / `doorGlow` / `flame` / `glow` / `smoke` 各一个节点 + `flag-<n>` |
| `building.<id>.construction.glb` | 建造中：`body` / `shadow`（部分建筑另有 `doorGlow`）；商队出现点没有这一态 |
| `building.<id>.foundation.glb` | 自带地基的建筑（`grand-camp` / `timber-camp` / `fishery`） |
| `building.foundation.glb` | 陆上建筑共用的夯土台，只有一份；注册表没登记 `foundation` 的建筑在索引里都指它 |
| `building.json` | 全部建筑的索引（schema 见下） |

## building.json

```jsonc
{
  "version": 1,
  "generator": "tools/export-gltf/export.mjs",
  "tsRev": "c77e189",                 // 烘焙时 ../tiny-town 的 git rev
  "buildings": {
    "<BuildingId>": {
      "tiles": [{ "col": 0, "row": 0 }],   // 院落占的格（相对主格）；单格建筑恒 [{0,0}]
      "stages": {
        "foundation":   { "file": "...", "bytes": 0, "sha256": "...", "parts": { } },
        "construction": { },               // 没有这一态的建筑不写这个键
        "finished":     { "parts": { }, "flags": [ ], "trees": [ ] }
      }
    }
  }
}
```

部件条目（`parts` 的值与 `flags` 的元素同形）：

```jsonc
{
  "node": "flame",        // GLB 里的节点名
  "name": "camp-flame",   // TS 几何名（溯源用）
  "vertices": 420,
  "triangles": 140,
  "attributes": { "POSITION": "VEC3", "_FLAMEH": "SCALAR", "_FLAMECORE": "SCALAR" },
  "bbox": { "min": [0, 0, 0], "max": [0, 0, 0] },
  "at": { "x": 0.08, "y": 0.06, "z": 0.5 }   // 仅 flame / smoke：几何在原点，靠 at 摆出去
}
```

旗另带 `anchor` `{x, z}` 与 `yaw`；`trees` 是 TS `TreeItem` 原样（位置以格心为原点）。

## 约定（Go 侧装载必读）

1. **坐标**：Y-up，1 单位 = 1 格（`HEX_SIZE = 1`），几何以主格格心为原点；双格建筑的第二格在 +x 方向
   `TILE_STEP_X`。节点变换恒为单位阵——锚点（flame `at`、smoke `at`、flag `anchor`/`yaw`）都在
   `building.json`，Go 侧照 TS `buildingBatch.ts` 的摆法合成。
2. **几何形态**：非索引三角形汤；一个 accessor 一个 bufferView；float32、非归一化；无材质、无贴图、无压缩。
3. **顶点色**：`COLOR_0` 是线性空间浮点，假光照增益会让它超过 1.0（实测最大 1.19）——**不要截断 / 归一化**。
   `glow` 是 VEC4，第四位是透明度（加色混合按它衰减）。
4. **自定义语义**：`flagFlex → _FLAGFLEX`、`flameH → _FLAMEH`、`flameCore → _FLAMECORE`、`smokeT → _SMOKET`
   （glTF 约定：下划线前缀 + 大写）。**属性集合因件而异**，以 `building.json` 的 `attributes` 为准；
   缺的属性按 0 处理（多数建造态 `body` 没有 `_FLAGFLEX`，`shadow` / `flame` 没有颜色）。
5. **逐实例属性不进 GLB**：`flameBase` 由 TS 渲染层按每簇火的落点回写（`buildingBatch.ts` 的 `flamePieces`），
   Go 合批时自己写。
6. **空几何不写节点**：渔场地基的 `shadow` 是 0 顶点。
7. **节点名**不含 `.` 等会被加载器 sanitize 的字符（three 的 GLTFLoader 会把 `flag.0` 改成 `flag0`）。

## 待补

- P3.2：树 / 石 / 路 / 田 / 村民 / 驴车的网格与关节元数据；P3.3：树的季节色 `colorNext`。
- P3.5：Go 加载器（校验、包围盒、三角面统计）与索引 JSON 的 schema。
