# spike/season（P3.3 换季）

把烘好的树套件摆成一批树、地面按季现算颜色，跑 tiny-town 那套「两份顶点色 + 一根 blend」的换季，
并与 TS 参考渲染逐像素对照。方案与实测数据见 [ADR-004](../../docs/ADR-004-换季与透明层混合.md)。
**这里的代码是 P4 的毛坯**：`trees.go`（树批次）、`terrain.go`（地面换季色板）、`fade.go`（换季状态机）、
`renderer.go` / `shaders.go`（线性中间目标 + 三条管线）到 P4.2 / P4.3 时搬进 `internal/render`；
`glb.go` 是最小读器，正式加载器是 P3.5 的 `internal/assets`。

| 文件 | 内容 |
| --- | --- |
| `scene.json` | 场景：相机、地面格子、截图清单——Go 与 TS 参考页读同一份（`go:embed`） |
| `glb.go` | 最小 GLB 读器（只认烘焙约定的那一套） |
| `scene.go` | 装载：场景、`nature.json` + 树套件 GLB、影圆盘、两份 golden |
| `trees.go` | 树批次：套件重摆放 + 假光照比值 + 四季色 + 风摆 + 影（`nature.mjs` 的 `recomposeTrees` 直译） |
| `terrain.go` | `terrainPalette.ts` 的移植：`colorOf` / `groundJitter` / `lakePairSum` + three 的 sRGB / HSL |
| `fade.go` | 换季状态机（`startSeasonFade` / `settleSeasonFade` / `advance` 直译） |
| `renderer.go` · `shaders.go` | 地面 / 影 / 树三条管线；`linearPath` 开两条路（线性中间目标 vs 直接画到画布）；`msaa` 中间目标 4× MSAA（缺省开，与 tiny-town 的 `antialias: true` 对齐） |
| `season_test.go` | 数值对拍（树批次、色板、状态机）+ 四季与过渡帧截图 |
| `ref/` | TS 参考截图（入库基线） |
| `out/` | Go 侧截图（测试生成，不入库） |

截图分四种条件（`tools/season-ref/aa_matrix.py` 拼成 `docs/p3.3-抗锯齿矩阵.png`）：`out/headless/` 是无头 1×、
`out/metal/` 是实机 Retina 2×，各有 `msaa-` 前缀的 MSAA 版；TS 侧对应 `ref/`（1× 关 AA 基线）与
`out/` 里 `aa-` / `2x-` / `aa2x-` 前缀的试拍。**基线与对照都是关抗锯齿的 1×**——那批图的锯齿不代表实际画面。

```sh
go test ./spike/season/ -v                      # 无头：对拍 + 截图（软件 GPU 也支持 RGBA16Float 与 MSAA4x）
python3 tools/season-ref/compare.py             # 与 ref/ 逐像素比（G2 口径），加 --sheet <png> 出总览图
cd spike/season && go tool nsgo test -target macos   # 实机 Metal（2× Retina 截图，compare.py 会缩回 1×）
go tool nsgo dev ./spike/season                 # 起窗口看（状态走 stderr 日志，视图上不盖文字）
node tools/season-ref/serve.mjs                 # 重生成 TS 参考图（见 tools/season-ref/serve.mjs 头注）
```
