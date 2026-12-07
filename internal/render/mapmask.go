package render

// mapmask.go：地块遮罩（TS render/mapMask.ts 1:1，CPU 段）——按地块形状烘一张 R8 数据，
// 云影只落在有格子的地方（消费方是 P4.6 天气层；GPU 纹理上传随它做）。
//
// 纹理铺在帧的世界矩形上（frameRect），每像素一个 inside 判定；着色器按世界坐标取样，
// 网格外自然是 0。分辨率给足，边缘再做一次羽化：遮罩按格判定，边界天然是六边形的折线，
// 低分辨率 + 硬 0/255 会在云影边缘留下明显的锯齿。

import (
	"math"

	"tiny-town-go/internal/sim"
)

const (
	// maskPixelsPerUnit 是每个世界单位铺几个像素：边界够细，羽化后看不出台阶。
	maskPixelsPerUnit = 16
	// maskFeatherTexels 是羽化半径（遮罩像素）：约 0.3 个世界单位，云影在地块边缘柔和地淡出。
	maskFeatherTexels = 2
)

// mapMask 是烘好的地块遮罩（纹理数据 + 对齐矩形）。
type mapMask struct {
	data   []uint8 // R8 texels；行 0 对应 minZ（flipY = false）
	rect   sim.FrameRect
	width  int
	height int
}

// buildMapMask 烘遮罩（TS buildMapMask；纹理对象的上传归 P4.6）。
func buildMapMask(frame sim.TileFrame, tiles *sim.TileMap) mapMask {
	rect := sim.FrameRectOf(frame)
	width := int(math.Ceil((rect.MaxX - rect.MinX) * maskPixelsPerUnit))
	height := int(math.Ceil((rect.MaxZ - rect.MinZ) * maskPixelsPerUnit))
	data := make([]uint8, width*height)

	for row := 0; row < height; row++ {
		z := rect.MinZ + (float64(row)+0.5)/float64(height)*(rect.MaxZ-rect.MinZ)
		for col := 0; col < width; col++ {
			x := rect.MinX + (float64(col)+0.5)/float64(width)*(rect.MaxX-rect.MinX)
			coord, ok := sim.TileAtFramePoint(frame, x, z)
			inside := false
			if ok {
				if info, found := tiles.Get(coord); found {
					inside = info.Inside
				}
			}
			if inside {
				data[row*width+col] = 255
			}
		}
	}
	return mapMask{
		data:   featherMask(data, width, height, maskFeatherTexels),
		rect:   rect,
		width:  width,
		height: height,
	}
}

// featherMask 是可分离的盒式模糊：只抹边界，内部仍是纯 255（TS featherMask）。
func featherMask(data []uint8, width, height, radius int) []uint8 {
	size := radius*2 + 1
	clampIndex := func(value, max int) int {
		if value < 0 {
			return 0
		}
		if value > max {
			return max
		}
		return value
	}

	horizontal := make([]uint8, width*height)
	for y := 0; y < height; y++ {
		row := y * width
		sum := 0
		for offset := -radius; offset <= radius; offset++ {
			sum += int(data[row+clampIndex(offset, width-1)])
		}
		for x := 0; x < width; x++ {
			horizontal[row+x] = uint8(math.Round(float64(sum) / float64(size)))
			sum += int(data[row+clampIndex(x+radius+1, width-1)]) -
				int(data[row+clampIndex(x-radius, width-1)])
		}
	}

	output := make([]uint8, width*height)
	for x := 0; x < width; x++ {
		sum := 0
		for offset := -radius; offset <= radius; offset++ {
			sum += int(horizontal[clampIndex(offset, height-1)*width+x])
		}
		for y := 0; y < height; y++ {
			output[y*width+x] = uint8(math.Round(float64(sum) / float64(size)))
			sum += int(horizontal[clampIndex(y+radius+1, height-1)*width+x]) -
				int(horizontal[clampIndex(y-radius, height-1)*width+x])
		}
	}
	return output
}
