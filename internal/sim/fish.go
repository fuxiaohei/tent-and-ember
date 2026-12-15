package sim

import (
	"math"
	"strconv"
)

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

// RecoverFish 恢复一轮：每格低于 cap 的补 floor((now-since)/步长) 点、
// since 推进整段数、到 cap 封顶；步长 = 2 游戏小时 / rate（年景鱼恢复倍率，缺省 1）。
// 无变化原样交回（TS core/hex/fish recoverFish 1:1）。
func RecoverFish(stocks *ordMap[FishStock], nowSeconds float64, rates ...float64) *ordMap[FishStock] {
	rate := 1.0
	if len(rates) > 0 && rates[0] > 0 {
		rate = rates[0]
	}
	stepSeconds := float64(FishRecoverGameSeconds) / rate
	var next *ordMap[FishStock]
	for _, key := range stocks.iterKeys() {
		stock, _ := stocks.get(key)
		if stock.Current >= stock.Cap {
			continue
		}
		steps := int(math.Floor((nowSeconds - stock.Since) / stepSeconds))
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
			Since:   stock.Since + float64(steps)*stepSeconds,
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
// 坏档口径（已裁决偏差）：键解析失败 / 非规范 / 坐标出帧的条目**丢弃**——TS 原样
// 保留怪键（查询走 tileKey 永不命中、往返保真），而 Go 运行时键是帧内局部键，
// 硬折算会把怪键错位到合法格上污染状态（P2 review 修复：丢弃优于错位）。
func FishMapOf(frame TileFrame, entries []FishSaveEntry) *FishMap {
	stocks := newOrdMap[FishStock]()
	for _, entry := range entries {
		coord, ok := tileCoordOfKey(entry.Key)
		if !ok {
			continue
		}
		if coord.Col < 0 || coord.Col >= frame.Cols || coord.Row < 0 || coord.Row >= frame.Rows {
			continue
		}
		stocks.set(LocalKey(frame, coord.Col, coord.Row), entry.Stock)
	}
	return stocks
}

// MergeFishEntries 在 base 鱼表上叠存档条目（TS `new Map([...land.fish, ...saved.fish])`）：
// 已有键更新值不换位，新键追加；帧外 / 坏键条目丢弃（同 FishMapOf 口径）。
func MergeFishEntries(base *FishMap, frame TileFrame, entries []FishSaveEntry) *FishMap {
	stocks := newOrdMap[FishStock]()
	if base != nil {
		for _, key := range base.iterKeys() {
			stock, _ := base.get(key)
			stocks.set(key, stock)
		}
	}
	for _, entry := range entries {
		coord, ok := tileCoordOfKey(entry.Key)
		if !ok {
			continue
		}
		if coord.Col < 0 || coord.Col >= frame.Cols || coord.Row < 0 || coord.Row >= frame.Rows {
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

// tileCoordOfKey 解析 tileKey 字符串（"col,row"，TileKey 的规范输出形）。
// 非规范怪键（多个逗号、小数、前导零、'+' 号、溢出）一律拒收，绝不折算落位。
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

// atoiKey 按 TileKey 规范形严格解析：可选单个 '-' + 十进制数字、无前导零
// （"0" 除外）。不收 '+'、小数、空白；strconv 溢出报错即拒（怪键不落位）。
func atoiKey(s string) (int, bool) {
	neg := false
	if len(s) > 0 && s[0] == '-' {
		neg = true
		s = s[1:]
	}
	if s == "" {
		return 0, false
	}
	if len(s) > 1 && s[0] == '0' {
		return 0, false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return 0, false
		}
	}
	v, err := strconv.Atoi(s)
	if err != nil {
		return 0, false
	}
	if neg {
		v = -v
	}
	return v, true
}
