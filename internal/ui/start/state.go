// Package start 是启动页（TS pages/start）：左栏 Logo/新游戏/载入游戏/语言，
// 右栏配置区（NewGamePanel / LoadGamePanel / 引导句）+ loading 揭幕。
//
// 状态与转移在 Page（TS StartView 壳），面板只收发；MinimapSVG 是纯函数数据面。
package start

import (
	"math/rand/v2"
	"strings"

	"tiny-town-go/internal/sim"
)

// MapNameMax 是地图名字的长度上限（TS MAP_NAME_MAX；与地名词表的约束一致）。
const MapNameMax = 16

// NewGameState 是 New Game 配置区的状态（TS NewGameState）。
type NewGameState struct {
	Seed    uint32
	Name    string
	Terrain sim.TerrainKind // 地形档
}

// RandomSeed 掷一个随机种子（32 位，TS randomSeed）。
func RandomSeed() uint32 {
	return rand.Uint32()
}

// RefreshSeed 换种子：只动 seed，名字与地形档一字不动（TS refreshSeed）。
func RefreshSeed(state NewGameState, seed uint32) NewGameState {
	return NewGameState{Seed: seed, Name: state.Name, Terrain: state.Terrain}
}

// Rename 改名：截到 MapNameMax 个字符（TS rename 的 slice(0, 16) 按字符数）。
func Rename(state NewGameState, name string) NewGameState {
	runes := []rune(name)
	if len(runes) > MapNameMax {
		runes = runes[:MapNameMax]
	}
	return NewGameState{Seed: state.Seed, Name: string(runes), Terrain: state.Terrain}
}

// HasName 名字能不能开局：trim 后非空才算（TS hasName）。
func HasName(state NewGameState) bool {
	return strings.TrimSpace(state.Name) != ""
}
