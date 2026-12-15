package world

// snowcover.go（TS game/world/systems/snowCover 1:1）：每个游戏整点按天气步进一次雪量。
// 下雪每游戏小时积 SNOW_ACCUM_PER_HOUR，其余天气每游戏小时化 SNOW_MELT_PER_HOUR，
// 封顶 SNOW_MAX、归零为止；跨过的每个整点按当小时的天气走。调试栏钉住天气时直接到位。

import (
	"math"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

const snowHourSeconds = 3600

// UpdateSnowCover 是积雪系统（TS Game/SnowCover）。
var UpdateSnowCover = ecs.NewSystem("Game/SnowCover",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":      ecs.ReadResource(Time),
			"grid":      ecs.ReadResource(Grid),
			"snowCover": ecs.WriteResource(SnowCover),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use[*HostInputState](HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get()
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get()
		snowCell := ecs.ResW[*sim.SnowCoverState](ctx.Resources, "snowCover")
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")

		now := time.Seconds
		state := snowCell.Get()
		hourNow := math.Floor(now/snowHourSeconds) * snowHourSeconds
		if input.WeatherPin != nil {
			pin := *input.WeatherPin
			level := 0.0
			if pin == "snow" {
				level = sim.SnowMax
			}
			if level != state.Level || hourNow != state.HourAt {
				snowCell.Set(&sim.SnowCoverState{Level: level, HourAt: hourNow})
			}
			return nil
		}
		if hourNow <= state.HourAt {
			return nil
		}
		seed := grid.Seed
		level := state.Level
		hourAt := state.HourAt
		for ; hourAt < hourNow; hourAt += snowHourSeconds {
			omen := sim.OmenOf(seed, sim.CalendarAt(hourAt).Year)
			level = sim.StepSnowLevel(level, sim.WeatherAt(seed, hourAt, omen).Weather == "snow")
		}
		snowCell.Set(&sim.SnowCoverState{Level: level, HourAt: hourAt})
		return nil
	})
