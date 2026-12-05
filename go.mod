module tiny-town-go

go 1.27.4

tool github.com/nsgo-dev/nsgo/cmd/nsgo

// 版本固定（第一层）：上游 starter 模板的已验证组合，见 repos/nsgo-game/template/template/go.mod.tmpl。
// 只在阶段边界升级（见 README「依赖固定与升级」）；日常开发由 go.work 指向 repos/ 下的固定克隆。
require (
	github.com/nsgo-dev/game v0.4.0-rc.3.0.20261205013953-cf5a36b751bc
	github.com/nsgo-dev/nsgo v0.5.1-nightly.20261204.0.20261204145036-93838ced2df3
)
