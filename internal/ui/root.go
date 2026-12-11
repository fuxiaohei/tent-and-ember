// Package ui 是 tiny-town 的 NSGo 界面层（TS src/ui、src/pages 对应）。
//
// 硬规则（AGENTS.md 2）：只读 internal/game 的 view() 快照渲染，
// 不直接改模拟状态。P5 交付启动页/HUD/弹窗；调试层（F3，见 docs/日志与错误规范.md）保留。
package ui

import (
	"log"
	"time"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/render"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/start"
	"tiny-town-go/internal/ui/tokens"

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
const firstFrameBackground = tokens.PageBg

// Root 返回应用根节点：启动页（P5.2）⇄ 游戏场景（P4）两态 + gamedebug 调试层。
//
// 调试开关是 `-tags release`：release 构建下 gamedebug 整包空操作，
// debug.View(cx) 返回 nil，不进二进制（docs/日志与错误规范.md §3）。
func Root(cfg Config) func(cx *core.Scope) core.Node {
	return func(cx *core.Scope) core.Node {
		desktop.SetTitle(cx, cfg.Title)
		_ = cx.RegisterFont(fonts.Baloo2)
		i18n.Bind(cx)
		start.SetVersion(cfg.Version)

		console := gamedebug.NewConsole()
		console.RegisterCommand("version", "打印应用版本", func([]string) (string, error) {
			return cfg.Version, nil
		})
		debug := gamedebug.New(gamedebug.Options{Console: console})

		// —— 场景就绪信号：loading 揭幕的条件之一（TS HomeView onSettled）——
		settled := core.NewSignal[bool](cx, false)

		// buildGame 定局后建游戏子树：驱动层管快照与命令，场景只读快照（AGENTS.md 2）。
		// 一次性构建（5.2 没有回启动页的路；5.5 的 restart 重建时资源创建要走 cx.Run——
		// nsgo 资源生命周期坑，见 MEMORY 的 cx.Run 教训）。
		var drv *game.GameDriver
		buildGame := func(cx *core.Scope, round start.Round) core.Node {
			host := render.NewHost()
			seed := round.Seed
			var save *sim.GameSave
			if round.Save != nil {
				save = round.Save
			}
			drv = game.NewGameDriver(game.GameDriverOptions{
				Frame:       sim.GridFrame,
				Seed:        &seed,
				Terrain:     round.Terrain,
				Name:        round.Name,
				Save:        save,
				CreateScene: host.CreateScene,
				OnEvent: func(ev game.GameEvent) {
					// 事件流天然低频（用户动作 / 世界翻页），全量落日志方便对齐；
					// 每帧数据走 OnFrame 的快照，不在此列。
					switch e := ev.(type) {
					case game.SceneFailedEvent:
						log.Printf("tiny-town/ui: 场景未起来：%s", e.Message)
						settled.Set(true) // 建失败也算 loading 完事（TS 同款）
					case game.SceneReadyEvent:
						log.Printf("tiny-town/ui: 场景就绪")
						settled.Set(true)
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
						if !game.WriteSave(game.SlotAuto, drv.SaveGame()) {
							log.Printf("tiny-town/ui: 自动存档失败（存储不可用）")
						}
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
			// 游戏子树占满整窗（TS HomeView 的 canvas 铺底）
			return core.View{
				Style:    core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)},
				Children: []core.Node{host.Node(cx)},
			}
		}

		// 帧循环归宿主（driver 偏差②）：逐帧推世界；场景绘制走 gpu.View 自己的 OnFrame。
		var last time.Time
		var stop func()
		var tick func(at time.Time)
		tick = func(at time.Time) {
			if !last.IsZero() && drv != nil {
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
			if drv != nil {
				drv.Dispose()
			}
		})

		return core.View{
			TestID: "app-root",
			Style: core.Style{
				FlexGrow:   1,
				Position:   core.Relative,
				Background: core.RGB(firstFrameBackground),
			},
			Children: []core.Node{
				// 启动页 ⇄ 游戏两态（P5.2）；调试层常驻
				start.Page(cx, start.Hooks{
					Build:   buildGame,
					Settled: func() bool { return settled.GetUntracked() },
				}),
				debug.View(cx), // release 构建下为 nil
			},
		}
	}
}
