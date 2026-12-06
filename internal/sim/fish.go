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

// FishMap 是鱼表的导出别名：world 层按名字引用（ordMap 本身未导出）。
// 注意：运行时键是帧内局部键（LocalKey），存档键是 tileKey 字符串，两侧换算都要帧。
type FishMap = ordMap[FishStock]

// FishMapOf 从存档条目重建鱼表（TS `new Map(saved.fish)`，插入序 = 存档序）。
func FishMapOf(frame TileFrame, entries []FishSaveEntry) *FishMap {
	stocks := newOrdMap[FishStock]()
	for _, entry := range entries {
		coord, ok := tileCoordOfKey(entry.Key)
		if !ok {
			continue
		}
		stocks.set(LocalKey(frame, coord.Col, coord.Row), entry.Stock)
	}
	return stocks
}

// FishSaveEntriesOf 鱼表 → 存档条目（TS `[...fish.entries()]`，插入序）。
func FishSaveEntriesOf(frame TileFrame, stocks *FishMap) []FishSaveEntry {
	keys := stocks.iterKeys()
	entries := make([]FishSaveEntry, 0, len(keys))
	for _, key := range keys {
		stock, _ := stocks.get(key)
		coord := DecodeLocalKey(frame, key)
		entries = append(entries, FishSaveEntry{Key: TileKey(coord), Stock: stock})
	}
	return entries
}

// FishStockAt 查一格鱼（场景按格读）。
func FishStockAt(stocks *FishMap, frame TileFrame, coord TileCoord) (FishStock, bool) {
	stock, ok := stocks.get(LocalKey(frame, coord.Col, coord.Row))
	return stock, ok
}

// tileCoordOfKey 解析 tileKey 字符串（"col,row"）。
func tileCoordOfKey(key string) (TileCoord, bool) {
	for i := 0; i < len(key); i++ {
		if key[i] != ',' {
			continue
		}
		col, ok1 := atoiKey(key[:i])
		row, ok2 := atoiKey(key[i+1:])
		if !ok1 || !ok2 {
			return TileCoord{}, false
		}
		return TileCoord{Col: col, Row: row}, true
	}
	return TileCoord{}, false
}

// atoiKey 是小整数解析（对称 itoa2 的键域）。
func atoiKey(s string) (int, bool) {
	v := 0
	neg := false
	start := 0
	if len(s) > 0 && (s[0] == '-' || s[0] == '+') {
		neg = s[0] == '-'
		start = 1
	}
	if start == len(s) {
		return 0, false
	}
	for i := start; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return 0, false
		}
		v = v*10 + int(s[i]-'0')
	}
	if neg {
		v = -v
	}
	return v, true
}
