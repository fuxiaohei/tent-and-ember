# resources/

运行时资源目录：`core.Scope.ReadAsset` 从这里读文件，`nsgo build` 把它打包进各端产物
（macOS .app 的 Contents/Resources、Web 的 resources/ 等）。

- 音频：`audio/`（P6，计划 §7.3）；
- 文案：`l10n/en.yaml` 等（P5，计划 §7.4）；
- 烘焙模型/贴图的运行时副本（P3，源在仓库根 `assets/`，烘焙产出进这里或 assets/baked，见 ADR-002）。

P1.1 仅占位。
