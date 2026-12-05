# tools/export-gltf

P3 资产烘焙脚本（TS `src/game/models` → glTF）：把 tiny-town 的模型源资产烘焙成
`cmd/tiny-town/resources/models/*.glb` + `manifest.json`（直接产出到运行时目录，
约定见 [assets/README.md](../../assets/README.md)），运行时装载见 `internal/assets`。

- 几何导出规范：计划 §7.2；
- 烘焙决策：ADR-002（P3 首周产出）。

P1.1 仅占位。
