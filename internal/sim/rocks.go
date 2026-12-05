package sim

import (
	"math"
)

// 石堆分布（TS core/hex/rocks 1:1）：地形 → 这格摆几块石头、摆在哪。
// 每格一条独立随机流，同一 seed 永远同一堆石头。

// RockTierCount 是石头色阶数量（0 深 → 3 浅）。
const RockTierCount = 4

// 石头调参区。
const (
	RockScaleMin    = 0.38
	RockScaleSpread = 0.1
)

// RockRing 是围堆半径：1 块贴格心、2 块左右错开、3~4 块围一圈。
var RockRing = struct {
	Single  float64
	Pair    float64
	Cluster float64
}{0.02, 0.3, 0.44}

// 石头各域盐值。
const (
	RockSalt      = 0x9e3779b9
	RockTierSalt  = 0x7f4a7c15
	RockStoneSalt = 0x2b6e4f19
)

// RockPlacement 是一块石头：世界坐标 + 表现参数。
type RockPlacement struct {
	TileCoord
	X          float64 `json:"x"`
	Z          float64 `json:"z"`
	Scale      float64 `json:"scale"`
	Yaw        float64 `json:"yaw"`
	ColorIndex int     `json:"colorIndex"`
	Variant    int     `json:"variant"`
	Stone      int     `json:"stone"`
}

// stoneOf 是一块石头的石头量（闭区间）。
func stoneOf(seed uint32, tile TileCoord, index int) int {
	minV, maxV := StonePerRock[0], StonePerRock[1]
	return minV + int(math.Floor(HashUnit(MixSeed(seed, uint32(tile.Col), uint32(tile.Row), uint32(index)), RockStoneSalt)*float64(maxV-minV+1)))
}

// BuildRocks 按地形摆石头：岩床密堆、砾石边稀散。
func BuildRocks(terrain *TerrainMap, seed uint32) []RockPlacement {
	var rocks []RockPlacement

	for _, tile := range terrain.Tiles {
		range2, ok := RocksPerTile[tile.Terrain]
		if !ok {
			continue
		}

		rng := Mulberry32(MixSeed(seed, RockSalt, uint32(tile.Col), uint32(tile.Row)))
		count := range2[0] + int(math.Floor(rng()*float64(range2[1]-range2[0]+1)))
		center := TileCenter(tile.Col, tile.Row)
		ring := RockRing.Single
		switch count {
		case 2:
			ring = RockRing.Pair
		default:
			if count >= 3 {
				ring = RockRing.Cluster
			}
		}
		tier := int(jsRound(Hash2(uint32(tile.Col), uint32(tile.Row), (seed^RockTierSalt)) * float64(RockTierCount-1)))

		for index := 0; index < count; index++ {
			// 单块随便摆；多块沿一圈均匀铺开 + 角度抖动。
			// TS 是三元表达式：rng() 无论哪个分支都恰好掷一次，不能拆成两次。
			var angle float64
			if count == 1 {
				angle = rng() * math.Pi * 2
			} else {
				angle = (float64(index)/float64(count))*math.Pi*2 + (rng()-0.5)*0.65
			}
			distance := ring * (0.8 + rng()*0.35)
			shift := int(math.Floor((rng() - 0.5) * 2.2))
			rocks = append(rocks, RockPlacement{
				TileCoord:  tile.TileCoord,
				X:          center.X + math.Cos(angle)*distance,
				Z:          center.Z + math.Sin(angle)*distance,
				Scale:      RockScaleMin + rng()*RockScaleSpread,
				Yaw:        rng() * math.Pi * 2,
				ColorIndex: clampInt(tier+shift, 0, RockTierCount-1),
				Variant:    int(math.Floor(rng() * 0x7fffffff)),
				Stone:      stoneOf(seed, tile.TileCoord, index),
			})
		}
	}

	return rocks
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}
