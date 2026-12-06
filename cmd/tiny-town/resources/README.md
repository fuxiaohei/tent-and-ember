# resources/

运行时资源目录：`core.Scope.ReadAsset` 从这里读文件，`nsgo build` 把它打包进各端产物
（macOS .app 的 Contents/Resources、Web 的 resources/ 等）。

**这里只放烘焙/拷贝产物，手改会被覆盖**——源头在仓库根 `assets/`，约定与命名见
[assets/README.md](../../../assets/README.md)（P1.4）。

- `models/`——烘焙 glb + 按 kind 分文件的索引 JSON（`building` / `field` / `nature` / `villager.json`；
  P3.5 决定**不再汇总 manifest.json**——四份索引已带 file/bytes/sha256 + 逐部件对账字段，
  Go 侧 `internal/assets` 装载并校验，见 [ADR-006](../../../docs/ADR-006-模型清单与加载器.md)；
  色值口径：`hex` 是 sRGB 字面量、`rgb` 是 **three ColorManagement 转换后的线性值**（可能 >1，不截断）；
- `audio/`——WAV + loop/gain 元数据（P3.4 烘焙，`internal/assets` 校验 / P6 播放，计划 §7.3）；
- `l10n/`——文案 YAML（P5，计划 §7.4）。

P1.4 时为占位。
