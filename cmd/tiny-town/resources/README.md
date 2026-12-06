# resources/

运行时资源目录：`core.Scope.ReadAsset` 从这里读文件，`nsgo build` 把它打包进各端产物
（macOS .app 的 Contents/Resources、Web 的 resources/ 等）。

**这里只放烘焙/拷贝产物，手改会被覆盖**——源头在仓库根 `assets/`，约定与命名见
[assets/README.md](../../../assets/README.md)（P1.4）。

- `models/`——烘焙 glb + `manifest.json`（P3，ADR-002）；
- `audio/`——WAV + loop/gain 元数据（P6，计划 §7.3）；
- `l10n/`——文案 YAML（P5，计划 §7.4）。

P1.4 时为占位。
