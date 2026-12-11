// Command tiny-town 是 tiny-town 的 NSGo 移植（路线 B）应用入口（P1.1 工程骨架）。
//
// 分层（见 AGENTS.md 硬规则 2）：
//
//	cmd/tiny-town  装配与工程文件（game.yaml/nsgo.yaml）
//	internal/game  UI 接口层（TS driver.ts 对应）：view() 快照与命令入口
//	internal/sim   模拟核心（TS core/ecs/world 对应）：1:1 移植，golden 对拍对象
//	internal/render 渲染层：只读 view() 快照重建渲染状态
//	internal/ui    NSGo 界面层（TS src/ui、src/pages 对应）
//	internal/audio 音频（P6）
//	internal/assets 资产清单与装载（P3）
//
// 启动直达（开发捷径，跳过启动页）——命令行参数与同名 TINY_TOWN_* 环境变量等价
// （nsgo dev 不一定转发参数，环境变量是保底路径）：
//
//	--auto              有档续档（自动槽优先），没档开随机新局
//	--seed <n>          开新局指定种子（隐含 --auto）
//	--terrain <kind>    新局地形：standard/forest/lake/stone
//	--name <s>          新局地图名（缺省按种子生成）
//	--load <slot>       强制载入槽：manual/auto
//
// 例：TINY_TOWN_AUTO=1 go tool nsgo dev；./tiny-town --seed 42 --terrain forest
package main

import (
	"log"
	"os"
	"strconv"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui"

	"github.com/nsgo-dev/nsgo"
)

func main() {
	nsgo.Run(ui.Root(ui.Config{Title: Project.Title(), Version: Project.AppVersion, Auto: autoStart()}),
		nsgo.WindowSize(Project.WindowSize()),
		nsgo.WindowConstraints(Project.WindowConstraints()),
		nsgo.Appearance(Project.Appearance()),
		nsgo.WindowTitleBar(Project.TitleBar(), 0),
	)
}

// autoStart 解析启动直达参数：命令行 --xxx 或环境变量 TINY_TOWN_XXX；
// 两样都没有（或没触发直达）返回 nil 走启动页。
func autoStart() *ui.AutoStart {
	// env 读 TINY_TOWN_*；命令行 --xxx 覆盖同名项。
	env := func(name string) string { return os.Getenv("TINY_TOWN_" + name) }
	args := os.Args[1:]
	take := func(name string) (string, bool) {
		for i := 0; i < len(args); i++ {
			arg := args[i]
			if arg == "--"+name && i+1 < len(args) {
				return args[i+1], true
			}
			if len(arg) > len(name)+3 && arg[:len(name)+3] == "--"+name+"=" {
				return arg[len(name)+3:], true
			}
		}
		return "", false
	}
	flag := func(name string) (string, bool) {
		for _, arg := range args {
			if arg == "--"+name {
				return "", true
			}
		}
		return "", false
	}
	value := func(name string) (string, bool) {
		if v, ok := take(name); ok {
			return v, true
		}
		if v := env(name); v != "" {
			return v, true
		}
		return "", false
	}

	auto := &ui.AutoStart{}
	triggered := false
	if _, ok := flag("auto"); ok || env("AUTO") == "1" {
		triggered = true
	}
	if s, ok := value("seed"); ok {
		n, err := strconv.ParseUint(s, 10, 32)
		if err != nil {
			log.Printf("tiny-town: --seed 不是数字：%q（忽略）", s)
		} else {
			seed := uint32(n)
			auto.Seed = &seed
			triggered = true
		}
	}
	if s, ok := value("terrain"); ok {
		auto.Terrain = sim.TerrainKind(s)
		triggered = true
	}
	if s, ok := value("name"); ok {
		auto.Name = s
		triggered = true
	}
	if s, ok := value("load"); ok {
		auto.Load = game.SaveSlot(s)
		triggered = true
	}
	if !triggered {
		return nil
	}
	return auto
}
