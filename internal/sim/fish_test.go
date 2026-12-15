package sim

import (
	"math"
	"testing"
)

// 镜像 TS test/core/hex/fish.test.ts（rev 5b450ca）。

func fishOf(seed uint32) (*TerrainMap, *ordMap[FishStock]) {
	shape := ShapeMap(GridFrame, seed)
	terrain := BuildTerrain(GridFrame, shape.Inside, seed, TerrainProfiles[DefaultTerrain])
	return terrain, BuildFish(terrain, seed)
}

func TestFishCaps(t *testing.T) {
	terrain, fish := fishOf(7)
	for _, tile := range terrain.Tiles {
		rngRange, want := FishPerTile[tile.Terrain]
		stock, ok := fish.get(LocalKey(GridFrame, tile.Col, tile.Row))
		if !want {
			if ok {
				t.Fatalf("(%d,%d) 陆地格不该有鱼", tile.Col, tile.Row)
			}
			continue
		}
		if !ok {
			t.Fatalf("(%d,%d) 应有鱼", tile.Col, tile.Row)
		}
		if stock.Cap < rngRange[0] || stock.Cap > rngRange[1] {
			t.Fatalf("(%d,%d) cap %d 超区间", tile.Col, tile.Row, stock.Cap)
		}
		if stock.Current != stock.Cap {
			t.Fatalf("(%d,%d) 开局应满", tile.Col, tile.Row)
		}
	}

	// 同 seed 两次生成一致
	_, fish2 := fishOf(7)
	for _, key := range fish.iterKeys() {
		a, _ := fish.get(key)
		b, _ := fish2.get(key)
		if a != b {
			t.Fatalf("key=%d 两次生成不同: %+v vs %+v", key, a, b)
		}
	}
}

func TestFishRecovery(t *testing.T) {
	stocks := newOrdMap[FishStock]()
	stocks.set(1, FishStock{Cap: 10, Current: 7, Since: 1000})

	// 不足一段不补（原样交回 = 系统不写资源）
	if got := RecoverFish(stocks, 1000+FishRecoverGameSeconds-1); got != stocks {
		t.Fatal("不足一段应原样交回")
	}
	// 整一段 +1，since 推进整段
	once := RecoverFish(stocks, 1000+FishRecoverGameSeconds)
	s, _ := once.get(1)
	if s != (FishStock{Cap: 10, Current: 8, Since: 1000 + FishRecoverGameSeconds}) {
		t.Fatalf("一段后 = %+v", s)
	}
	// 余数留给下一轮
	if s, _ := RecoverFish(once, 1000+FishRecoverGameSeconds*2-1).get(1); s.Current != 8 {
		t.Fatalf("余数未满一段不该补: %+v", s)
	}
	if s, _ := RecoverFish(once, 1000+FishRecoverGameSeconds*2).get(1); s.Current != 9 {
		t.Fatalf("第二段应 +1: %+v", s)
	}
	// 跨多段补到 cap 封顶
	if s, _ := RecoverFish(stocks, 1000+100*FishRecoverGameSeconds).get(1); s.Current != 10 {
		t.Fatalf("应封顶 10: %+v", s)
	}
	// 满值一轮没变化：原样交回
	full := newOrdMap[FishStock]()
	full.set(1, FishStock{Cap: 10, Current: 10, Since: 0})
	if got := RecoverFish(full, 99999); got != full {
		t.Fatal("满值应原样交回")
	}
}

func TestFishRecoveryOmenRate(t *testing.T) {
	stocks := newOrdMap[FishStock]()
	stocks.set(1, FishStock{Cap: 10, Current: 7, Since: 1000})
	// 鱼汛 1.5×：步长 2h/1.5 = 4800s
	boomStep := float64(FishRecoverGameSeconds) / 1.5
	boom := RecoverFish(stocks, 1000+boomStep, 1.5)
	if s, _ := boom.get(1); s.Current != 8 || s.Since != 1000+boomStep {
		t.Fatalf("鱼汛一段后 = %+v", s)
	}
	// 鱼荒 0.7×：步长 2h/0.7 ≈ 10285.7s，9600s 还不够一段
	famineStep := float64(FishRecoverGameSeconds) / 0.7
	if got := RecoverFish(stocks, 1000+9600, 0.7); got != stocks {
		t.Fatal("鱼荒步长下 9600s 不该恢复")
	}
	famine := RecoverFish(stocks, 1000+famineStep, 0.7)
	if s, _ := famine.get(1); s.Current != 8 || math.Abs(s.Since-(1000+famineStep)) > 1e-9 {
		t.Fatalf("鱼荒一段后 = %+v", s)
	}
}

func TestFishEmptied(t *testing.T) {
	at := TileCoord{3, 4}
	other := TileCoord{4, 4}
	stocks := newOrdMap[FishStock]()
	stocks.set(LocalKey(GridFrame, at.Col, at.Row), FishStock{Cap: 200, Current: 60, Since: 0})
	stocks.set(LocalKey(GridFrame, other.Col, other.Row), FishStock{Cap: 150, Current: 150, Since: 0})

	emptied := EmptiedFish(stocks, GridFrame, at, 50_000)
	if emptied == stocks {
		t.Fatal("捞空应换新表")
	}
	if s, _ := emptied.get(LocalKey(GridFrame, at.Col, at.Row)); s != (FishStock{Cap: 200, Current: 0, Since: 50_000}) {
		t.Fatalf("捞空后 = %+v", s)
	}
	if s, _ := emptied.get(LocalKey(GridFrame, other.Col, other.Row)); s.Current != 150 {
		t.Fatal("别的湖不该动")
	}
	// 已空的 / 没这一格的：原样交回
	if got := EmptiedFish(emptied, GridFrame, at, 90_000); got != emptied {
		t.Fatal("已空格应原样交回")
	}
	if got := EmptiedFish(stocks, GridFrame, TileCoord{9, 9}, 1); got != stocks {
		t.Fatal("没这一格应原样交回")
	}
}

func TestFishInTileResources(t *testing.T) {
	emptyProps := &MapProps{}
	at := TileCoord{3, 4}
	fish := newOrdMap[FishStock]()
	fish.set(LocalKey(GridFrame, at.Col, at.Row), FishStock{Cap: 200, Current: 140, Since: 0})

	res := TileResourcesOf(emptyProps, fish, GridFrame, at)
	if res.Fish.Current != 140 || res.Fish.Cap != 200 || res.Wood != 0 || res.Stone != 0 {
		t.Fatalf("格子合计 = %+v", res)
	}
	none := TileResourcesOf(emptyProps, fish, GridFrame, TileCoord{0, 0})
	if none.Fish.Current != 0 || none.Fish.Cap != 0 {
		t.Fatalf("没鱼应 0/0: %+v", none.Fish)
	}
}
