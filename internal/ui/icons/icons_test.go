package icons

// icons_test.go：P5.1 图标集的护栏——
// ①分桶与图标集正好相等（TS test/ui/iconCatalog.test.ts 的镜像）；
// ②全部文档可解析、画框 24×24 / 48×48；
// ③语义映射（资源 / 年景 / 天气 / 季节）覆盖 sim 的种类表且都指得到图标；
// ④对照表 out/icons-go.png（与烘焙产物 tools/bake-icons/out/icons-ts.png 逐格目检）。

import (
	"image/png"
	"os"
	"path/filepath"
	"sort"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/internal/sim"
)

// TestCatalogBuckets：每个图标导出正好落在一档里（TS test/ui/iconCatalog.test.ts 同款断言）。
func TestCatalogBuckets(t *testing.T) {
	load()
	seen := map[string]int{}
	total := 0
	for _, g := range Groups() {
		names := Names(g)
		if len(names) == 0 {
			t.Errorf("分桶 %s 是空的", g)
		}
		for _, name := range names {
			seen[name]++
			total++
			if SVG(name) == nil {
				t.Errorf("分桶 %s 的 %s 不在图标集里", g, name)
			}
		}
	}
	for name, n := range seen {
		if n != 1 {
			t.Errorf("%s 落在 %d 档里（要正好 1 档）", name, n)
		}
	}
	if total != len(iconSVGs) {
		t.Errorf("分桶共 %d 枚 ≠ 图标集 %d 枚", total, len(iconSVGs))
	}
	for name := range iconSVGs {
		if seen[name] == 0 {
			t.Errorf("%s 没落进任何一档", name)
		}
	}
}

// TestDocsParse：全部文档可解析；画框是 24×24（线性）/ 48×48（建筑图）。
func TestDocsParse(t *testing.T) {
	load()
	for name := range iconSVGs {
		svg := SVG(name)
		if svg == nil {
			t.Fatalf("图标 %s 解析为 nil", name)
		}
		w, h := svg.Size()
		if w != 24 || h != 24 {
			t.Errorf("图标 %s 画框 %v×%v ≠ 24×24", name, w, h)
		}
	}
	for name := range markSVGs {
		svg := MarkSVG(name)
		if svg == nil {
			t.Fatalf("建筑图 %s 解析为 nil", name)
		}
		w, h := svg.Size()
		if w != 48 || h != 48 {
			t.Errorf("建筑图 %s 画框 %v×%v ≠ 48×48", name, w, h)
		}
	}
}

// TestSemanticMappings：四张映射覆盖 sim 的种类表（映射是手抄的，加种类不补映射就断）。
func TestSemanticMappings(t *testing.T) {
	if len(resourceIconMap) != len(sim.ResourceKinds) {
		t.Errorf("资源映射 %d 条 ≠ 资源种类 %d 条", len(resourceIconMap), len(sim.ResourceKinds))
	}
	for _, kind := range sim.ResourceKinds {
		if ResourceSVG(kind) == nil {
			t.Errorf("资源 %s 没图标", kind)
		}
	}
	if len(omenIconMap) != len(sim.OmenWeights) {
		t.Errorf("年景映射 %d 条 ≠ 年景 %d 条", len(omenIconMap), len(sim.OmenWeights))
	}
	for _, ow := range sim.OmenWeights {
		if OmenSVG(ow.Omen) == nil {
			t.Errorf("年景 %s 没图标", ow.Omen)
		}
	}
	if len(weatherIconMap) != len(sim.Weathers) {
		t.Errorf("天气映射 %d 条 ≠ 天气 %d 条", len(weatherIconMap), len(sim.Weathers))
	}
	for _, w := range sim.Weathers {
		if WeatherSVG(w) == nil {
			t.Errorf("天气 %s 没图标", w)
		}
	}
	if len(seasonIconMap) != len(sim.SeasonOrder) {
		t.Errorf("季节映射 %d 条 ≠ 季节 %d 条", len(seasonIconMap), len(sim.SeasonOrder))
	}
	for _, s := range sim.SeasonOrder {
		if SeasonSVG(s) == nil {
			t.Errorf("季节 %s 没图标", s)
		}
	}
}

// TestIconSheet 渲染对照表（分桶序 + 建筑图行，10 列），与 TS 侧烘焙截图逐格目检。
func TestIconSheet(t *testing.T) {
	if err := nsgotest.RegisterFont(fonts.Baloo2); err != nil {
		t.Fatalf("注册字体：%v", err)
	}

	type cell struct {
		name string
		svg  *core.SVG
		mark bool
	}
	load()
	var cells []cell
	for _, g := range Groups() {
		for _, name := range Names(g) {
			cells = append(cells, cell{name: name, svg: SVG(name)})
		}
	}
	marks := make([]string, 0, len(markSVGs))
	for name := range markSVGs {
		marks = append(marks, name)
	}
	sort.Strings(marks) // map 遍历无序，对照表要定序（与 TS 表并排看才好逐格比）
	for _, name := range marks {
		cells = append(cells, cell{name: name, svg: MarkSVG(name), mark: true})
	}

	const (
		cols     = 10
		cellW    = float32(52)
		cellH    = float32(58)
		margin   = float32(8)
		iconSize = float32(36)
	)
	rows := (len(cells) + cols - 1) / cols
	width := margin*2 + float32(cols)*cellW
	height := margin*2 + float32(rows)*cellH

	d := core.NewDrawing(nsgotest.PlatformTextEngine())
	d.SetFillColor(core.RGB(0xeaeaea))
	d.BeginPath().Rect(0, 0, width, height).Fill()
	font := core.Font{Family: "Baloo 2", Size: 7}
	for i, c := range cells {
		x := margin + float32(i%cols)*cellW
		y := margin + float32(i/cols)*cellH
		d.SetFillColor(core.RGB(0xffffff))
		d.BeginPath().RoundRect(x, y, cellW-6, cellH-6, 8).Fill()
		d.SetStrokeColor(core.RGB(0xd4d4d8))
		d.SetLineWidth(1)
		d.BeginPath().RoundRect(x, y, cellW-6, cellH-6, 8).Stroke()
		size := iconSize
		if c.mark {
			size = 40
		}
		d.Save()
		d.Translate(x+(cellW-6-size)/2, y+2)
		c.svg.Draw(d, core.Size{Width: core.Points(size), Height: core.Points(size)}, core.RGB(0x3f3f46))
		d.Restore()
		d.SetFillColor(core.RGB(0x71717a))
		d.FillTextBox(c.name, x+2, y+cellH-18, cellW-8, font)
	}

	img, err := nsgotest.Render(d, core.Size{Width: core.Points(width), Height: core.Points(height)}, 2)
	if err != nil {
		t.Fatalf("nsgotest.Render：%v", err)
	}
	if err := os.MkdirAll("out", 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join("out", "icons-go.png")
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatalf("写图：%v", err)
	}
	t.Logf("对照表：%s（%d 枚：图标 %d + 建筑图 %d）", path, len(cells), len(iconSVGs), len(markSVGs))
}
