package main

// P3.3 spike 的验证：①树批次（套件重摆放 + 四季色）逐 float 对拍 golden；②地形季节色板移植对拍；
// ③换季状态机（settle / 中途换季 / 冰封 / 湖面两档色）；④四季与过渡帧无头截图落盘。

import (
	"image"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// TestMain 把测试接到平台主线程（-target 实机必需）。
func TestMain(m *testing.M) {
	nsgotest.Main(m)
}

func mustAssets(t *testing.T) *assets {
	t.Helper()
	a, err := loadAssets()
	if err != nil {
		t.Fatalf("loadAssets: %v", err)
	}
	return a
}

func maxAbsDiff32(got, want []float32) float64 {
	if len(got) != len(want) {
		return math.Inf(1)
	}
	worst := 0.0
	for index := range got {
		if diff := math.Abs(float64(got[index]) - float64(want[index])); diff > worst {
			worst = diff
		}
	}
	return worst
}

func maxAbsDiff3(got, want [3]float64) float64 {
	worst := 0.0
	for channel := range got {
		if diff := math.Abs(got[channel] - want[channel]); diff > worst {
			worst = diff
		}
	}
	return worst
}

func mix32(from, to []float32, t float64) []float32 {
	out := make([]float32, len(from))
	for index := range from {
		out[index] = float32(float64(from[index]) + (float64(to[index])-float64(from[index]))*t)
	}
	return out
}

// TestTreeBatchMatchesGolden：套件重摆放 + 光照比 → 与 TS 的 buildTreeBatch / collectTreeColors 对拍。
func TestTreeBatchMatchesGolden(t *testing.T) {
	a := mustAssets(t)
	batch := buildTreeBatch(a, a.trees.Items)
	golden := a.trees

	if positionError := maxAbsDiff32(batch.Positions, golden.Positions); positionError > 0.05 {
		t.Errorf("位置偏差 %.4f > 0.05（套件近似容差）", positionError)
	} else {
		t.Logf("位置 ≤ %.4f（≈ %.2f px）", positionError, positionError*720/46)
	}
	for _, season := range golden.Seasons {
		got := batch.Colors[seasonIndex(a.nature.Trees.Seasons, season)]
		if colorError := maxAbsDiff32(got, golden.ColorsBySeason[season]); colorError > 0.06 {
			t.Errorf("%s 季颜色偏差 %.4f > 0.06", season, colorError)
		} else {
			t.Logf("%s 季颜色 ≤ %.4f", season, colorError)
		}
	}
	// 柔度 / 相位 / 幅度 / 频率：套件与实例参数直接决定，逐位一致
	for name, pair := range map[string][2][]float32{
		"swayFlex":  {batch.Flex, golden.SwayFlex},
		"swayPhase": {batch.Phase, golden.SwayPhase},
		"swayAmp":   {batch.Amp, golden.SwayAmp},
		"swayRate":  {batch.Rate, golden.SwayRate},
	} {
		if diff := maxAbsDiff32(pair[0], pair[1]); diff != 0 {
			t.Errorf("%s 与 golden 不逐位一致：最大偏差 %g", name, diff)
		}
	}
	// 影：单位圆盘是烘进 GLB 的 float32，TS 那边是 float64 现算 cos/sin —— 差在最后一位 ulp
	if diff := maxAbsDiff32(batch.Shadow, golden.ShadowPositions); diff > 1e-6 {
		t.Errorf("影位置偏差 %g > 1e-6", diff)
	} else {
		t.Logf("影位置 ≤ %g（float32 圆盘的最后一位）", diff)
	}
}

// TestTerrainPaletteMatchesGolden：colorOf / groundJitter / lakePairSum / 十六进制转线性 全部对拍。
func TestTerrainPaletteMatchesGolden(t *testing.T) {
	a := mustAssets(t)
	golden := a.terrain
	palette := newTerrainPalette(golden)

	worst := 0.0
	for _, cell := range golden.Cells {
		for terrain, bySeason := range cell.Colors {
			for season, want := range bySeason {
				got := palette.colorOf(terrain, cell.Col, cell.Row, cell.Seed, season)
				if diff := maxAbsDiff3(got, want); diff > worst {
					worst = diff
				}
			}
		}
		if jitter := groundJitter(cell.Col, cell.Row, cell.Seed); math.Abs(jitter-cell.Jitter) > 1e-12 {
			t.Errorf("格 (%d,%d) seed %d 的微噪 %.15f ≠ %.15f", cell.Col, cell.Row, cell.Seed, jitter, cell.Jitter)
		}
	}
	if worst > 1e-9 {
		t.Errorf("colorOf 偏差 %.3e > 1e-9", worst)
	}
	for season, want := range golden.LakePairSum {
		if diff := maxAbsDiff3(palette.lakePairSum(season), want); diff > 1e-9 {
			t.Errorf("%s 季湖面两档色之和偏差 %.3e", season, diff)
		}
	}
	// 十六进制 → 线性：golden 里的 rgb 是 TS 算的，这里验移植的 sRGB 转换
	for key, hex := range palette.hex {
		want := [3]float64{}
		for name, color := range golden.Constants.TerrainColors {
			if key == "terrain:"+name {
				want = color.RGB
			}
		}
		switch key {
		case "flatEarth":
			want = golden.Constants.FlatEarth.RGB
		case "flatAutumn":
			want = golden.Constants.FlatAutumn.RGB
		case "flatEarthAutumn":
			want = golden.Constants.FlatEarthAutumn.RGB
		case "flatWinter":
			want = golden.Constants.FlatWinter.RGB
		case "flatEarthWinter":
			want = golden.Constants.FlatEarthWinter.RGB
		case "lakeDeepen":
			want = golden.Constants.LakeDeepen.RGB
		case "lakeFrozen":
			want = golden.Constants.LakeFrozen.RGB
		case "lakeFrozenDeepen":
			want = golden.Constants.LakeFrozenDeepen.RGB
		case "deepLakeFrozen":
			want = golden.Constants.DeepLakeFrozen.RGB
		}
		if diff := maxAbsDiff3(hexLinear(hex), want); diff > 1e-12 {
			t.Errorf("%s（%s）转线性偏差 %.3e", key, hex, diff)
		}
	}
	t.Logf("colorOf %d 格 × 8 地形 × 4 季：最大偏差 %.3e", len(golden.Cells), worst)
}

// TestSeasonFadeStateMachine：换季过渡的落定 / 中途换季 / 冰封 / 湖面两档色。
func TestSeasonFadeStateMachine(t *testing.T) {
	a := mustAssets(t)
	palette := newTerrainPalette(a.terrain)
	batch := buildTreeBatch(a, a.trees.Items)
	seasons := a.nature.Trees.Seasons
	fill := func(season string) []float32 { return fillColors(a, palette, season) }
	treePair := newColorPair(batch.Colors[seasonIndex(seasons, "spring")])
	groundPair := newColorPair(fill("spring"))
	fade := newSeasonFade(
		[]seasonLayer{
			&treeLayer{batch: batch, seasons: seasons, colors: treePair},
			&groundLayer{fill: fill, colors: groundPair},
		},
		palette.lakePairSum,
		func(season string) bool { return season == "winter" },
		a.terrain.Constants.SeasonFadeSeconds,
	)
	spring := batch.Colors[seasonIndex(seasons, "spring")]
	autumn := batch.Colors[seasonIndex(seasons, "autumn")]
	winter := batch.Colors[seasonIndex(seasons, "winter")]

	// 同季再点不重开
	fade.setSeason("spring")
	if fade.fading {
		t.Fatal("同季不该重开过渡")
	}

	// 春 → 秋：只重算「后」那一份
	fade.setSeason("autumn")
	if !fade.fading || fade.blend != 0 {
		t.Fatalf("换季后应处于过渡起点：fading=%v blend=%v", fade.fading, fade.blend)
	}
	if diff := maxAbsDiff32(treePair.next, autumn); diff != 0 {
		t.Errorf("next 不是秋季色：%g", diff)
	}
	if diff := maxAbsDiff32(treePair.now, spring); diff != 0 {
		t.Errorf("now 不该动：%g", diff)
	}
	if !fade.advance(0.5) || fade.blend != 0.5 {
		t.Fatalf("半程：blend=%v", fade.blend)
	}

	// 中途换季：先把当前画面落成新起点，再去冬季
	fade.setSeason("winter")
	if diff := maxAbsDiff32(treePair.now, mix32(spring, autumn, 0.5)); diff > 1e-6 {
		t.Errorf("中途换季没停在当前画面上：%g", diff)
	}
	if diff := maxAbsDiff32(treePair.next, winter); diff != 0 {
		t.Errorf("next 不是冬季色：%g", diff)
	}
	if fade.blend != 0 || fade.frozenFrom != 0 || fade.frozenTo != 1 {
		t.Fatalf("新一段的起点：blend=%v frozen %v→%v", fade.blend, fade.frozenFrom, fade.frozenTo)
	}
	if fade.pairTo != palette.lakePairSum("winter") {
		t.Error("湖面两档色之和没换成冰面那一对")
	}

	// 走完：now 整份换成冬季色，冰封到 1
	fade.advance(1.0)
	if fade.fading || fade.blend != 0 {
		t.Fatalf("走完后应落定：fading=%v blend=%v", fade.fading, fade.blend)
	}
	if diff := maxAbsDiff32(treePair.now, winter); diff > 1e-6 {
		t.Errorf("落定后 now 不是冬季色：%g", diff)
	}
	if fade.frozen != 1 {
		t.Errorf("冬季冰封程度 %v ≠ 1", fade.frozen)
	}
	if fade.pairFrom != palette.lakePairSum("winter") {
		t.Error("落定后湖面两档色之和没落到冰面那一对")
	}

	// 冬 → 夏：冰面化开
	fade.setSeason("summer")
	if fade.frozenFrom != 1 || fade.frozenTo != 0 {
		t.Fatalf("化冰的起点：%v → %v", fade.frozenFrom, fade.frozenTo)
	}
	fade.advance(0.5)
	if fade.frozen != 0.5 {
		t.Errorf("半程冰封程度 %v ≠ 0.5", fade.frozen)
	}
	fade.advance(1.0)
	if fade.frozen != 0 {
		t.Errorf("化开后冰封程度 %v ≠ 0", fade.frozen)
	}

	// show()（截图用）与状态机走到 t 的画面等价：mix(now, next, t) == settle 后的 now
	fade.show("spring", "winter", 0.5)
	displayed := mix32(treePair.now, treePair.next, fade.blend)
	if diff := maxAbsDiff32(displayed, mix32(spring, winter, 0.5)); diff > 1e-6 {
		t.Errorf("show 的画面与状态机不一致：%g", diff)
	}
	if diff := maxAbsDiff32(groundPair.now, fill("spring")); diff != 0 {
		t.Errorf("地面 now 不是春季色：%g", diff)
	}
	if diff := maxAbsDiff32(groundPair.next, fill("winter")); diff != 0 {
		t.Errorf("地面 next 不是冬季色：%g", diff)
	}
}

// TestSeasonScreenshots：四季 + 一帧过渡，无头落盘（与 tools/season-ref 的 TS 渲染逐像素对照）。
//
// 两条路都出图：`<name>.png` 是线性中间目标那条（采纳方案），`direct-<name>.png` 是片元里编码、
// 直接画到画布那条（透明层在 gamma 空间混合）—— 两份都留给 tools/season-ref/compare.py 对照。
func TestSeasonScreenshots(t *testing.T) {
	var r *seasonRenderer
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		node := Root(cx)
		r = lastSeasonRenderer
		return node
	}, nsgotest.Size(800, 500))
	// 不用 ManualFrames（它只在无头跑）：等真实显示帧推进，实机与无头走同一条路
	settle(t, app, r, 0)
	if r == nil || !r.ready() || r.frames == 0 {
		var setupErr error
		if r != nil {
			setupErr = r.setupErr
		}
		t.Fatalf("渲染器未在画：ready=%v frames=%d err=%v", r != nil && r.ready(), r.frames, setupErr)
	}
	t.Logf("中间目标格式 %s · MSAA4x %v", r.HDRSupportName(), r.msaaSupported)
	out := filepath.Join(r.assets.root, "spike", "season", "out")
	if err := os.MkdirAll(out, 0o755); err != nil {
		t.Fatalf("建输出目录：%v", err)
	}
	images := make(map[string]*image.RGBA, len(r.assets.spec.Shots))
	r.msaa = false // 基线与对照都是关抗锯齿的 1×（与入库的 TS 参考图同条件）；MSAA 单独拍
	for _, shot := range r.assets.spec.Shots {
		r.fade.show(shot.From, shot.To, shot.Blend)
		r.hideTrees = !shot.showTrees()
		r.time = 0
		for _, path := range []struct {
			name   string
			linear bool
		}{{shot.Name, true}, {"direct-" + shot.Name, false}} {
			r.linearPath = path.linear
			settle(t, app, r, r.frames)
			img, err := app.GPUReadPixels("id:season-gpu")
			if err != nil {
				t.Fatalf("%s: GPUReadPixels: %v", path.name, err)
			}
			file, err := os.Create(filepath.Join(out, path.name+".png"))
			if err != nil {
				t.Fatalf("%s: %v", path.name, err)
			}
			if err := png.Encode(file, img); err != nil {
				t.Fatalf("%s: 编码 PNG：%v", path.name, err)
			}
			if err := file.Close(); err != nil {
				t.Fatalf("%s: %v", path.name, err)
			}
			if path.linear {
				images[shot.Name] = img
			}
		}
		t.Logf("%s：%dx%d", shot.Name, images[shot.Name].Bounds().Dx(), images[shot.Name].Bounds().Dy())
	}
	// MSAA 4×：同一帧再拍一张（设备不支持时没有这张，日志里已写明）
	if r.msaaSupported {
		for _, name := range []string{"spring", "ground-winter"} {
			var shot sceneShot
			for _, candidate := range r.assets.spec.Shots {
				if candidate.Name == name {
					shot = candidate
				}
			}
			r.fade.show(shot.From, shot.To, shot.Blend)
			r.hideTrees = !shot.showTrees()
			r.linearPath = true // MSAA 只在线性中间目标那条路上（上面的循环收尾时停在 direct）
			r.msaa = true
			settle(t, app, r, r.frames)
			img, err := app.GPUReadPixels("id:season-gpu")
			if err != nil {
				t.Fatalf("msaa-%s: GPUReadPixels: %v", name, err)
			}
			file, err := os.Create(filepath.Join(out, "msaa-"+name+".png"))
			if err != nil {
				t.Fatalf("msaa-%s: %v", name, err)
			}
			if err := png.Encode(file, img); err != nil {
				t.Fatalf("msaa-%s: 编码 PNG：%v", name, err)
			}
			if err := file.Close(); err != nil {
				t.Fatalf("msaa-%s: %v", name, err)
			}
			r.msaa = false
			if diff := changedFraction(images[name], img, 4); diff < 0.002 {
				t.Errorf("msaa-%s：开不开 MSAA 只有 %.3f%% 的像素变了，怀疑没生效", name, diff*100)
			} else {
				t.Logf("msaa-%s：与不开 MSAA 相比 %.2f%% 的像素变了（边缘）", name, diff*100)
			}
		}
	}
	// 四季两两必须有像素真的变了（春夏的地面色相同、只有树色差，所以看「变了多少像素」而不是平均色）
	names := []string{"spring", "summer", "autumn", "winter"}
	for i := 0; i < len(names); i++ {
		for j := i + 1; j < len(names); j++ {
			changed := changedFraction(images[names[i]], images[names[j]], 4)
			if changed < 0.0005 {
				t.Errorf("%s 与 %s 只有 %.4f%% 的像素变了", names[i], names[j], changed*100)
			}
			t.Logf("%s vs %s：%.2f%% 的像素差 > 4/255", names[i], names[j], changed*100)
		}
	}
}

// settle 等渲染器又画了几帧（状态改完到像素上屏是异步的）。
func settle(t *testing.T, app *nsgotest.App, r *seasonRenderer, frames int) {
	t.Helper()
	for i := 0; i < 200 && (r == nil || r.frames < frames+3); i++ {
		app.Advance(16 * time.Millisecond)
	}
}

// changedFraction 是两张图里「任一通道差 > threshold」的像素占比。
func changedFraction(a, b *image.RGBA, threshold uint32) float64 {
	bounds := a.Bounds()
	changed, total := 0, 0
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			pa, pb := a.RGBAAt(x, y), b.RGBAAt(x, y)
			worst := uint32(0)
			for _, pair := range [3][2]uint32{{uint32(pa.R), uint32(pb.R)}, {uint32(pa.G), uint32(pb.G)}, {uint32(pa.B), uint32(pb.B)}} {
				if pair[0] > pair[1] {
					if pair[0]-pair[1] > worst {
						worst = pair[0] - pair[1]
					}
				} else if pair[1]-pair[0] > worst {
					worst = pair[1] - pair[0]
				}
			}
			if worst > threshold {
				changed++
			}
			total++
		}
	}
	return float64(changed) / float64(total)
}
