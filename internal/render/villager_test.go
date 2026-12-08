package render

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

// loadVillagerTest 装载 villager.json + 全套件 GLB（配方测试与拼装共用）。
func loadVillagerTest(t *testing.T) *villagerAssets {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(modelsDir, "villager.json"))
	if err != nil {
		t.Fatalf("读 villager.json：%v", err)
	}
	var index assets.VillagerIndex
	if err := assets.DecodeJSON("villager.json", raw, &index); err != nil {
		t.Fatalf("解析 villager.json：%v", err)
	}
	setVillagerKit(&index)
	glbs := map[string]*assets.GLB{}
	for _, ref := range index.Files() {
		if _, ok := glbs[ref.File]; ok {
			continue
		}
		data, err := os.ReadFile(filepath.Join(modelsDir, ref.File))
		if err != nil {
			t.Fatalf("读 %s：%v", ref.File, err)
		}
		glb, err := assets.LoadGLB(ref.File, data, assets.FileRef{})
		if err != nil {
			t.Fatalf("加载 %s：%v", ref.File, err)
		}
		glbs[ref.File] = glb
	}
	assembled, err := buildVillagerAssets(&index, glbs)
	if err != nil {
		t.Fatalf("村民套件构建：%v", err)
	}
	return assembled
}

// TestVillagerRecipes 配方与头像色对拍 TS 原样输出（256 种子逐字段）。
func TestVillagerRecipes(t *testing.T) {
	loadVillagerTest(t)

	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "models", "villager-recipes.json"))
	if err != nil {
		t.Fatalf("读 villager-recipes.json：%v", err)
	}
	var golden struct {
		Entries []struct {
			Seed   uint32          `json:"seed"`
			Recipe json.RawMessage `json:"recipe"`
			Swatch struct {
				Skin     string  `json:"skin"`
				Hair     string  `json:"hair"`
				HairKind string  `json:"hairKind"`
				Shirt    string  `json:"shirt"`
				Coat     string  `json:"coat"`
				Hat      string  `json:"hat"`
				HatColor *string `json:"hatColor"`
				Trim     string  `json:"trim"`
				Blush    string  `json:"blush"`
				Girth    float64 `json:"girth"`
			} `json:"swatch"`
		} `json:"entries"`
	}
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	if len(golden.Entries) != 256 {
		t.Fatalf("golden 条目 %d，期望 256", len(golden.Entries))
	}

	for _, entry := range golden.Entries {
		recipe := villagerRecipeOf(entry.Seed)
		if err := recipe.check(); err != nil {
			t.Fatalf("seed=%d：%v", entry.Seed, err)
		}
		// recipe 逐字段（golden 是 TS 字面量键序，按名取值比对）
		var want map[string]any
		if err := json.Unmarshal(entry.Recipe, &want); err != nil {
			t.Fatalf("seed=%d 配方解析：%v", entry.Seed, err)
		}
		got := map[string]any{
			"seed":      float64(recipe.Seed),
			"build":     recipe.Build,
			"skin":      float64(recipe.Skin),
			"hair":      recipe.Hair,
			"hairColor": float64(recipe.HairColor),
			"hat":       recipe.Hat,
			"hatColor":  float64(recipe.HatColor),
			"coat":      recipe.Coat,
			"shirt":     float64(recipe.Shirt),
			"pants":     float64(recipe.Pants),
			"foot":      recipe.Foot,
			"shoe":      float64(recipe.Shoe),
			"pack":      recipe.Pack,
		}
		for key, wantValue := range want {
			if got[key] != wantValue {
				t.Fatalf("seed=%d 配方 %s：%v，期望 %v", entry.Seed, key, got[key], wantValue)
			}
		}

		// swatch 逐字段
		swatch := villagerSwatchOf(entry.Seed)
		hatColor := ""
		if swatch.HatColor != nil {
			hatColor = *swatch.HatColor
		}
		wantHatColor := ""
		if entry.Swatch.HatColor != nil {
			wantHatColor = *entry.Swatch.HatColor
		}
		if swatch.Skin != entry.Swatch.Skin || swatch.Hair != entry.Swatch.Hair ||
			swatch.HairKind != entry.Swatch.HairKind || swatch.Shirt != entry.Swatch.Shirt ||
			swatch.Coat != entry.Swatch.Coat || swatch.Hat != entry.Swatch.Hat ||
			hatColor != wantHatColor || swatch.Trim != entry.Swatch.Trim ||
			swatch.Blush != entry.Swatch.Blush || swatch.Girth != entry.Swatch.Girth {
			t.Fatalf("seed=%d swatch 不符：got=%+v hatColor=%q，want=%+v hatColor=%q",
				entry.Seed, swatch, hatColor, entry.Swatch, wantHatColor)
		}
	}
}

// TestVillagerSmoke 村民静态批冒烟：12 人站位圈待机姿 + 贴地影（P4.5-1）。
func TestVillagerSmoke(t *testing.T) {
	frame := sim.GridFrame
	shape := sim.ShapeMap(frame, 42)
	terrain := sim.BuildTerrain(frame, shape.Inside, 42)
	covers := sim.BuildCovers(terrain, 42)
	tiles := sim.BuildTileMap(frame, terrain, covers)
	bounds := shape.ShapeBounds()
	center := sim.TileAt(bounds.Center.X, bounds.Center.Z)

	// 12 个人住在一片（每家 3 人），站位圈散开
	var villagers []sim.Villager
	id := 0
	for home := 0; home < 4; home++ {
		homeCoord := sim.TileCoord{Col: center.Col + home*2, Row: center.Row}
		for i := 0; i < 3; i++ {
			villagers = append(villagers, sim.Villager{
				ID:   i,
				Name: "v",
				Seed: uint32(42 + id*7),
				Home: homeCoord,
			})
			id++
		}
	}

	host := NewHost()
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	host.scene = scene
	scene.setTerrain(loadTerrainGolden(t))
	scene.setNature(loadNatureTest(t))
	scene.setBuildings(loadBuildingsTest(t))
	scene.setVillagerAssets(loadVillagerTest(t))
	scene.SetVillagers(villagers, nil, true, nil)

	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return host.Node(cx)
	}, nsgotest.Size(1200, 750))
	scene.rig.zoomTo(2.4)
	scene.fade.show("spring", "spring", 0)
	settleFrames(t, app, scene)

	if scene.renderer == nil || scene.renderer.props == nil {
		t.Fatal("物件层批次未建")
	}
	if scene.renderer.props.villagerCount == 0 {
		t.Fatal("村民批是空的")
	}
	if scene.renderer.props.villagerShadowCount == 0 {
		t.Fatal("村民影是空的")
	}
	t.Logf("村民 %d 顶点 / 影 %d 顶点", scene.renderer.props.villagerCount, scene.renderer.props.villagerShadowCount)
	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	writeShot(t, "out/villagers.png", img)
}
