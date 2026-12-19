package sim

import (
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
	"testing"

	"tiny-town-go/internal/simtest"
)

// golden 对拍（P2.2 验收：同一 seed 地图逐格一致）：
// 逐项复刻 TS scripts/collect.ts 的 collectGolden/goldenMapOf，
// 对 testdata/golden/golden.json（TS@0b76844 导出）整表比较。
// 精度规则（simtest）：整数/枚举全等，浮点 1e-6。

const goldenPath = "../../testdata/golden/golden.json"

func loadGoldenFixture(t *testing.T) *simtest.Golden {
	t.Helper()
	g, err := simtest.LoadGolden(goldenPath)
	if err != nil {
		t.Fatal(err)
	}
	return g
}

func u(v float64) uint32 { return u32(int64(v)) }

// TestGoldenRandom 钉 PRNG 位运算语义（golden.json random 段）。
func TestGoldenRandom(t *testing.T) {
	g := loadGoldenFixture(t)

	for i, tc := range g.Random.Hash2 {
		want := tc.Value
		got := Hash2(u(tc.Input[0]), u(tc.Input[1]), u(tc.Input[2]))
		if math.Abs(got-want) > 1e-6 {
			t.Errorf("hash2[%d]%v = %.17g, want %.17g", i, tc.Input, got, want)
		}
	}
	for i, tc := range g.Random.HashUnit {
		want := tc.Value
		got := HashUnit(u(tc.Input[0]), u(tc.Input[1]))
		if math.Abs(got-want) > 1e-6 {
			t.Errorf("hashUnit[%d]%v = %.17g, want %.17g", i, tc.Input, got, want)
		}
	}
	for i, tc := range g.Random.ValueNoise {
		want := tc.Value
		got := ValueNoise(tc.Input[0], tc.Input[1], u(tc.Input[2]))
		if math.Abs(got-want) > 1e-6 {
			t.Errorf("valueNoise[%d]%v = %.17g, want %.17g", i, tc.Input, got, want)
		}
	}
	for _, tc := range g.Random.Mulberry32 {
		rng := Mulberry32(u(float64(tc.Seed)))
		for j, want := range tc.Values {
			got := rng()
			if math.Abs(got-want) > 1e-6 {
				t.Errorf("mulberry32(seed=%d)[%d] = %.17g, want %.17g", tc.Seed, j, got, want)
			}
		}
	}
	for _, tc := range g.Random.Fnv1a {
		want := tc.Value
		got := uint64(Fnv1a(tc.Input))
		if got != want {
			t.Errorf("fnv1a(%q) = %d, want %d", tc.Input, got, want)
		}
	}
}

// jsNumberString 还原 JS 数字默认 ToString（round4 后的值只会是普通小数记法；
// -0 在 JS 打印为 "0"）。
func jsNumberString(v float64) string {
	if v == 0 {
		v = 0 // 抹掉负零
	}
	return strconv.FormatFloat(v, 'f', -1, 64)
}

func round4(v float64) float64 { return math.Round(v*1e4) / 1e4 }

// goldenMapOf 复刻 TS collect.ts 的 goldenMapOf。
func goldenMapOf(seed uint32) simtest.GoldenMap {
	frame := GridFrame
	shape := ShapeMap(frame, seed)
	terrain := BuildTerrain(frame, shape.Inside, seed, TerrainProfiles[DefaultTerrain])
	covers := BuildCovers(terrain, seed)
	props := BuildMapProps(terrain, seed, covers)
	fish := BuildFish(terrain, seed)

	// tiles 按 (col,row) 排序 → 串哈希
	tiles := append([]TerrainTile(nil), terrain.Tiles...)
	slices.SortStableFunc(tiles, func(a, b TerrainTile) int {
		if a.Col != b.Col {
			return a.Col - b.Col
		}
		return a.Row - b.Row
	})
	tilesParts := make([]string, 0, len(tiles))
	for _, tile := range tiles {
		tilesParts = append(tilesParts, fmt.Sprintf("%d,%d,%s", tile.Col, tile.Row, tile.Terrain))
	}
	tilesText := strings.Join(tilesParts, ";")

	// propsText：树在前石在后，数值过 round4
	var propsParts []string
	for _, tree := range props.Trees {
		nums := []float64{
			float64(tree.Col), float64(tree.Row), tree.X, tree.Z,
			tree.Scale, tree.Yaw, float64(tree.Tone), float64(tree.Variant), float64(tree.Wood),
		}
		strs := make([]string, len(nums))
		for i, v := range nums {
			strs[i] = jsNumberString(round4(v))
		}
		propsParts = append(propsParts, strings.Join(strs, ","))
	}
	for _, rock := range props.Rocks {
		nums := []float64{
			float64(rock.Col), float64(rock.Row), rock.X, rock.Z,
			rock.Scale, rock.Yaw, float64(rock.ColorIndex), float64(rock.Variant), float64(rock.Stone),
		}
		strs := make([]string, len(nums))
		for i, v := range nums {
			strs[i] = jsNumberString(round4(v))
		}
		propsParts = append(propsParts, strings.Join(strs, ","))
	}
	propsText := strings.Join(propsParts, ";")

	// fish：按 "col,row" 字符串键排序
	type fishEntry struct {
		key string
		cap int
	}
	var fishEntries []fishEntry
	for _, key := range fish.iterKeys() {
		stock, _ := fish.get(key)
		coord := DecodeLocalKey(frame, key)
		fishEntries = append(fishEntries, fishEntry{TileKey(coord), stock.Cap})
	}
	slices.SortStableFunc(fishEntries, func(a, b fishEntry) int {
		return strings.Compare(a.key, b.key)
	})
	fishCaps := make([]int, 0, len(fishEntries))
	fishParts := make([]string, 0, len(fishEntries))
	for _, e := range fishEntries {
		fishCaps = append(fishCaps, e.cap)
		fishParts = append(fishParts, e.key+":"+strconv.Itoa(e.cap))
	}
	fishText := strings.Join(fishParts, ";")

	// 计数
	terrainCount := map[string]int{}
	for _, tile := range terrain.Tiles {
		terrainCount[string(tile.Terrain)]++
	}
	coverCount := map[string]int{}
	for _, key := range covers.iterKeys() {
		c, _ := covers.get(key)
		coverCount[string(c)]++
	}

	woodTotal := 0
	for _, tree := range props.Trees {
		woodTotal += tree.Wood
	}
	stoneTotal := 0
	for _, rock := range props.Rocks {
		stoneTotal += rock.Stone
	}
	fishTotal := 0
	for _, e := range fishEntries {
		fishTotal += e.cap
	}

	sample := map[string]float64{
		"col": -1, "row": -1, "x": 0, "z": 0, "scale": 0, "yaw": 0, "wood": 0,
	}
	if len(props.Trees) > 0 {
		t0 := props.Trees[0]
		sample = map[string]float64{
			"col": float64(t0.Col), "row": float64(t0.Row), "x": t0.X, "z": t0.Z,
			"scale": t0.Scale, "yaw": t0.Yaw, "wood": float64(t0.Wood),
		}
	}

	return simtest.GoldenMap{
		Seed:       int(seed),
		MapType:    "standard", // goldenMapOf 固定标准档（fixture mapType 同值）
		Name:       MapNameOf(seed),
		Cells:      len(shape.Cells),
		Terrain:    terrainCount,
		TilesHash:  uint64(Fnv1a(tilesText)),
		Cover:      coverCount,
		Trees:      len(props.Trees),
		Rocks:      len(props.Rocks),
		PropsHash:  uint64(Fnv1a(propsText)),
		WoodTotal:  woodTotal,
		StoneTotal: stoneTotal,
		FishTotal:  fishTotal,
		FishHash:   uint64(Fnv1a(fishText)),
		SampleTree: sample,
	}
}

// TestGoldenMaps 是「同一 seed 地图逐格一致」的验收（golden.json maps 段）。
func TestGoldenMaps(t *testing.T) {
	g := loadGoldenFixture(t)
	if len(g.Maps) != 3 {
		t.Fatalf("fixture maps = %d, want 3", len(g.Maps))
	}
	for _, want := range g.Maps {
		got := goldenMapOf(uint32(want.Seed))
		diffs := simtest.Compare(want, got, nil)
		if len(diffs) > 0 {
			t.Errorf("seed=%d 地图与 golden 不一致:\n%s", want.Seed, simtest.FormatDiffs(diffs))
		}
	}
}
