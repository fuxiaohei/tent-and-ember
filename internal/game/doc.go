// Package game 是 UI 接口层（TS src/game/driver.ts 对应）。
//
// 职责（P2 起实现）：
//   - 持有游戏驱动：把 UI 命令翻译成模拟命令，把模拟状态打包成 view() 快照；
//   - view() 是 internal/render、internal/ui 读取模拟状态的唯一入口（AGENTS.md 2）；
//   - 存档装载/保存的入口（P6，C3 存档 golden 对拍走这里）。
//
// 命名注意：本包名 game 与上游 github.com/nsgo-dev/game 同名，
// 引用上游时用别名（如 nsgogame "github.com/nsgo-dev/game"）。
package game
