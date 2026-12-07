// Package ui 是 tiny-town 的 NSGo 界面层（TS src/ui、src/pages 对应）。
//
// 硬规则（AGENTS.md 2）：只读 internal/game 的 view() 快照渲染，
// 不直接改模拟状态。P4 起挂真实场景（internal/render），P5 交付启动页/HUD/弹窗；
// 调试层（F3，见 docs/日志与错误规范.md）保留。
package ui

import (
	"log"
	"time"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/render"
	"tiny-town-go/internal/sim"

	"github.com/nsgo-dev/game/pkg/tooling/gamedebug"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/desktop"
)

// Config 是应用壳的身份信息，由 cmd/tiny-town 从 game.yaml 传入。
type Config struct {
	Title   string
	Version string
}

// firstFrameBackground 与 nsgo.yaml 的 launch_screen 一致（同 TS --page-bg #eaeaea），
// 冷启动首帧不闪色；场景清屏透明，页面底色就从这里透出来。
const firstFrameBackground = 0xeaeaea

// defaultSeed 是开发期的固定地图种子：可复现截图与对拍；P5 起由启动页 / 种子输入给。
const defaultSeed uint32 = 42

// baloo 是 Baloo 2 文本样式（缺中文字符时回退系统 CJK 字体）。
// 行高 1 + 自适应高度文本盒：避开 P0.5 发现的混排行高陷阱（见 AGENTS.md UI 经验 1）。
// P5 的 HUD / 弹窗文本用它。
func baloo(size core.Points, weight core.FontWeight, color core.Color) core.Style {
	return core.Style{FontFamily: "Baloo 2", FontSize: size, FontWeight: weight, Color: color, LineHeightMultiple: 1}
}

// Root 返回应用根节点：场景视口（P4）+ gamedebug 调试层。
//
// 调试开关是 `-tags release`：release 构建下 gamedebug 整包空操作，
// debug.View(cx) 返回 nil，不进二进制（docs/日志与错误规范.md §3）。
func Root(cfg Config) func(cx *core.Scope) core.Node {
	return func(cx *core.Scope) core.Node {
		desktop.SetTitle(cx, cfg.Title)
		_ = cx.RegisterFont(fonts.Baloo2)

		console := gamedebug.NewConsole()
		console.RegisterCommand("version", "打印应用版本", func([]string) (string, error) {
			return cfg.Version, nil
		})
		debug := gamedebug.New(gamedebug.Options{Console: console})

		// —— 世界 + 场景：驱动层管快照与命令，场景只读快照（AGENTS.md 2）——
		host := render.NewHost()
		seed := defaultSeed
		drv := game.NewGameDriver(game.GameDriverOptions{
			Frame:       sim.GridFrame,
			Seed:        &seed,
			CreateScene: host.CreateScene,
			OnEvent: func(ev game.GameEvent) {
				// 事件流天然低频（用户动作 / 世界翻页），全量落日志方便对齐；
				// 每帧数据走 OnFrame 的快照，不在此列。
				switch e := ev.(type) {
				case game.SceneFailedEvent:
					log.Printf("tiny-town/ui: 场景未起来：%s", e.Message)
				case game.SceneReadyEvent:
					log.Printf("tiny-town/ui: 场景就绪")
				case game.ZoomChangedEvent:
					log.Printf("tiny-town/ui: 缩放事件 zoom=%.2f", e.Zoom)
				case game.TileSelectedEvent:
					if e.Tile == nil {
						log.Printf("tiny-town/ui: 选中格收起")
					} else {
						log.Printf("tiny-town/ui: 选中格 (%d,%d) changed=%v", e.Tile.Coord.Col, e.Tile.Coord.Row, e.Changed)
					}
				case game.DayStartedEvent:
					log.Printf("tiny-town/ui: 游戏日翻页（自动存档点）")
				case game.BuildingPlacedEvent:
					log.Printf("tiny-town/ui: 建筑落位 %s", e.Building)
				case game.BuildBlockedEvent:
					log.Printf("tiny-town/ui: 落位被拒 (%d,%d): %s", e.Coord.Col, e.Coord.Row, e.Reason)
				case game.ExperienceChangedEvent:
					log.Printf("tiny-town/ui: 经验 %+.0f（%s）", e.Delta, e.Reason)
				case game.StatsChangedEvent:
					// 每秒一次，量大不记（调试栏直接读）
				default:
					log.Printf("tiny-town/ui: 事件 %T", ev)
				}
			},
		})
		if err := drv.Mount(); err != nil {
			log.Printf("tiny-town/ui: 场景挂载失败：%v", err)
		}

		// 帧循环归宿主（driver 偏差②）：逐帧推世界；场景绘制走 gpu.View 自己的 OnFrame。
		var last time.Time
		var stop func()
		var tick func(at time.Time)
		tick = func(at time.Time) {
			if !last.IsZero() {
				drv.StepFrame(float64(at.Sub(last)) / float64(time.Millisecond))
			}
			last = at
			stop = cx.RequestAnimationFrame(tick)
		}
		stop = cx.RequestAnimationFrame(tick)
		cx.Cleanup(func() {
			if stop != nil {
				stop()
			}
			drv.Dispose()
		})

		return core.View{
			TestID: "app-root",
			Style: core.Style{
				FlexGrow:   1,
				Background: core.RGB(firstFrameBackground),
			},
			Children: []core.Node{
				host.Node(cx),
				debug.View(cx), // release 构建下为 nil
			},
		}
	}
}
