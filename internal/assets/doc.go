// Package assets 管理烘焙资产的清单与装载。
//
// 职责：
//   - 装载并严格校验 cmd/tiny-town/resources/models/ 的四份清单
//     （building / field / nature / villager.json，tools/export-gltf 的产出）——
//     清单即 manifest，不再汇总一份 manifest.json（P3.5 决定，见 ADR-006）；
//   - 装载烘焙 GLB（glb.go）：按 ADR-002 烘焙约定解析，并与清单逐节点对账
//     （顶点数/三角面数/属性表/包围盒/bytes/sha256）；
//   - 装载 resources/audio/ 的 manifest.json 与 WAV（audio.go，P3.4 产物，
//     ADR-005）：格式/循环点/哈希对账，是 P6 internal/audio 的播放契约；
//   - 通过 core.Scope.ReadAsset 装载 cmd/tiny-town/resources/ 下的运行时资源
//     （构建时由 nsgo 打包进各端产物）；
//   - 装载错误一律走 loaderr（DecodeJSON/LoadJSON 样板见 load.go，
//     规范见 docs/日志与错误规范.md）；
//   - 音频/字体/l10n 的资源路径约定见 assets/README.md 与计划 §7。
package assets
