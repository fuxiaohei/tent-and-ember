package main

import (
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

type v048SceneSpy struct {
	game.NullScene
	dayNight []bool
	weather  []sim.Weather
}

func (s *v048SceneSpy) SetDayNight(on bool)      { s.dayNight = append(s.dayNight, on) }
func (s *v048SceneSpy) SetWeather(w sim.Weather) { s.weather = append(s.weather, w) }
