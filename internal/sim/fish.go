package sim

import "math"

// 鱼（TS core/hex/fish 1:1）：水上格的储量与恢复。

// FishSalt 是鱼上限的盐值。
const FishSalt = 0x3f5a2c91

// FishStock 是一格鱼。
type FishStock struct {
	Cap     int     `json:"cap"`
	Current int     `json:"current"`
	Since   float64 `json:"since"` // current 的记账起点（游戏秒）
}

// BuildFish 开局鱼表：只收 lake / deeplake 的格子。
func BuildFish(terrain *TerrainMap, seed uint32) *ordMap[FishStock] {
	stocks := newOrdMap[FishStock]()
	for _, tile := range terrain.Tiles {
		rngRange, ok := FishPerTile[tile.Terrain]
		if !ok {
			continue
		}
		cap := rngRange[0] + int(math.Floor(HashUnit(MixSeed(seed, uint32(tile.Col), uint32(tile.Row)), FishSalt)*float64(rngRange[1]-rngRange[0]+1)))
		stocks.set(LocalKey(terrain.frame, tile.Col, tile.Row), FishStock{Cap: cap, Current: cap, Since: 0})
	}
	return stocks
}

// EmptiedFish 捞空一格（本来没鱼时交回同一份）。
func EmptiedFish(stocks *ordMap[FishStock], frame TileFrame, coord TileCoord, nowSeconds float64) *ordMap[FishStock] {
	key := LocalKey(frame, coord.Col, coord.Row)
	stock, ok := stocks.get(key)
	if !ok || stock.Current == 0 {
		return stocks
	}
	next := stocks.clone()
	next.set(key, FishStock{Cap: stock.Cap, Current: 0, Since: nowSeconds})
	return next
}

// RecoverFish 恢复一轮：每格低于 cap 的补 floor((now-since)/2 游戏小时) 点、
// since 推进整段数、到 cap 封顶；无变化原样交回。
func RecoverFish(stocks *ordMap[FishStock], nowSeconds float64) *ordMap[FishStock] {
	var next *ordMap[FishStock]
	for _, key := range stocks.iterKeys() {
		stock, _ := stocks.get(key)
		if stock.Current >= stock.Cap {
			continue
		}
		steps := int(math.Floor((nowSeconds - stock.Since) / FishRecoverGameSeconds))
		if steps <= 0 {
			continue
		}
		if next == nil {
			next = stocks.clone()
		}
		current := stock.Current + steps
		if current > stock.Cap {
			current = stock.Cap
		}
		next.set(key, FishStock{
			Cap:     stock.Cap,
			Current: current,
			Since:   stock.Since + float64(steps*FishRecoverGameSeconds),
		})
	}
	if next == nil {
		return stocks
	}
	return next
}
