// Command tiny-town 是 tiny-town NSGo 版的入口。
//
// 当前是 P0.1 的冒烟桩：只为验证工具链 + go.mod/go.work 的依赖解析可用，
// P1 会替换为 NSGo 应用骨架（game.yaml / nsgo.yaml / 窗口与场景装配）。
package main

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"
)

// 引用 core 的类型，验证依赖解析（本地 go.work 指向 repos/ 下的固定克隆）。
var _ *core.Scope

func main() {
	fmt.Println("tiny-town-go: P0.1 smoke OK — Go 1.27.4, nsgo core resolves")
}
