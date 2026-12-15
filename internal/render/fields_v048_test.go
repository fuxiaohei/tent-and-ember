package render

import (
	"os"
	"path/filepath"
	"testing"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/sim"
)

func TestFieldStreamNewCrops(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join(modelsDir, "field.json"))
	if err != nil {
		t.Fatalf("读 field.json：%v", err)
	}
	var index assets.FieldsIndex
	if err := assets.DecodeJSON("field.json", raw, &index); err != nil {
		t.Fatalf("解析 field.json：%v", err)
	}
	glbs := map[string]*assets.GLB{}
	for _, field := range index.Fields {
		for _, rec := range field.Stages {
			if _, ok := glbs[rec.File]; ok {
				continue
			}
			data, err := os.ReadFile(filepath.Join(modelsDir, rec.File))
			if err != nil {
				t.Fatalf("读 %s：%v", rec.File, err)
			}
			glb, err := assets.LoadGLB(rec.File, data, assets.FileRef{})
			if err != nil {
				t.Fatalf("解析 %s：%v", rec.File, err)
			}
			glbs[rec.File] = glb
		}
	}
	fa, err := buildFieldsAssets(&index, glbs)
	if err != nil {
		t.Fatalf("buildFieldsAssets：%v", err)
	}
	for _, crop := range []string{"berry", "corn", "wheat", "cabbage"} {
		if len(fa.byCrop[crop]) != 4 {
			t.Fatalf("%s 田茬数 = %d，期望 4", crop, len(fa.byCrop[crop]))
		}
	}
	stream := fa.buildFieldStream([]sim.FarmFieldView{
		{Coord: sim.TileCoord{Col: 1, Row: 1}, Crop: "wheat", Stage: "ripe"},
		{Coord: sim.TileCoord{Col: 2, Row: 1}, Crop: "cabbage", Stage: "sprout"},
	})
	if len(stream.pos) == 0 || len(stream.shadowPos) == 0 || len(stream.pos) != len(stream.colors) {
		t.Fatalf("新作物田流为空或不齐：pos=%d colors=%d shadow=%d", len(stream.pos), len(stream.colors), len(stream.shadowPos))
	}
}
