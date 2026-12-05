// Package assets 管理烘焙资产的清单与装载。
//
// 职责：
//   - 读取 cmd/tiny-town/resources/models/manifest.json（tools/export-gltf 的产出）；
//   - 通过 core.Scope.ReadAsset 装载 cmd/tiny-town/resources/ 下的运行时资源
//     （构建时由 nsgo 打包进各端产物）；
//   - 装载错误一律走 loaderr（DecodeJSON/LoadJSON 样板见 load.go，
//     规范见 docs/日志与错误规范.md）；
//   - 音频/字体/l10n 的资源路径约定见 assets/README.md 与计划 §7。
package assets
