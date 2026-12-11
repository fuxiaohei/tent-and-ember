package render

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// TestColorStreamPacking 钉色流打包契约（P5.3「彩虹描边」坑的护栏）：
// ground/lake 管线的色流是 24B/顶点（色 + 换季下一色双份，colorStride），
// 必须走 packColors；用 packFloats（12B/顶点）会让管线按 24B 跨步读出缓冲
// 尾外的垃圾内存——描边「几段对、几段彩虹」、随内存内容时隐时现。
func TestColorStreamPacking(t *testing.T) {
	colors := []float32{0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5} // 3 顶点
	if got := len(packColors(staticColorPair(colors))); got != 3*colorStride {
		t.Errorf("packColors 产物 %d 字节，want %d（%dB/顶点）", got, 3*colorStride, colorStride)
	}
	if colorStride != 24 {
		t.Errorf("colorStride=%d，地面管线布局是双 vec3=24", colorStride)
	}
}

// TestNoHalfPackedColorStreams 扫源码禁错形：色对（now/next 双份）不许用
// packFloats 半份打包（24B 布局的管线会读出垃圾色）——P5.3 描边彩虹的根因。
// 12B 布局的管线（plainColorBuffer：villager/body/flag…）用 packFloats 是对的，不在其列。
func TestNoHalfPackedColorStreams(t *testing.T) {
	src, err := readRendererSource()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(src, "packFloats(staticColorPair(") || strings.Contains(src, "packFloats(staticColors(") {
		t.Error("色对出现半份打包（packFloats(staticColorPair(...))）：应走 packColors（24B/顶点）")
	}
}

// readRendererSource 读 renderer.go 源码（护栏测试用）。
func readRendererSource() (string, error) {
	_, file, _, _ := runtime.Caller(0)
	data, err := os.ReadFile(filepath.Join(filepath.Dir(file), "renderer.go"))
	return string(data), err
}
