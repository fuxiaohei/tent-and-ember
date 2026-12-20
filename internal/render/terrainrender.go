package render

// terrainrender.go（P9.3 ⑥b）：地形素材层的 GPU 批次与绘制——
// surface 批（terrainSurfaceWGSL：换季淡变 + 昼夜 + 水面波光）+ 草叶花头实例批（bladeWGSL：弯摆吃风）。
// LOD 淡入经 drawU.tint.a（surface 的透明度、blade 的 grow 共用同一 fade）；
// 实例属性走 slot1（StepInstance）：model mat4 + lean/wind + 四组实例色（bladeModel 的打包布局）。

import (
	"fmt"

	"github.com/nsgo-dev/game/pkg/render3d"
	"github.com/nsgo-dev/nsgo/gpu"
)

// terrainSurfaceBuffers 一带 surface 批的 GPU 缓冲。
type terrainSurfaceBuffers struct {
	pos        *gpu.Buffer
	colors     *gpu.Buffer
	colorsNext *gpu.Buffer
	waterMix   *gpu.Buffer
	count      uint32
}

// terrainBladeBuffers 一带实例批的 GPU 缓冲（单件几何 + 实例数据）。
type terrainBladeBuffers struct {
	unitPos   *gpu.Buffer
	unitColor *gpu.Buffer
	unitMix   *gpu.Buffer
	unitCount uint32
	instances *gpu.Buffer // model mat4 + lean + wind + 4×color（132 字节/实例）
	count     uint32      // 实例总数（bloom 收显形数）
	capacity  uint32
}

// terrainBandGPU 一带的三类批次。
type terrainBandGPU struct {
	surface terrainSurfaceBuffers
	blades  terrainBladeBuffers
	heads   terrainBladeBuffers
}

// bladeInstanceStride 实例字节：model mat4(64) + lean(8) + wind(12) + 4×vec3(48) = 132。
const bladeInstanceStride = 132

// bladeInstanceLayout 实例布局（slot1，StepInstance；location 3-12）。
func bladeInstanceLayout() gpu.VertexBufferLayout {
	return gpu.VertexBufferLayout{
		Stride:   bladeInstanceStride,
		StepMode: gpu.StepInstance,
		Attributes: []gpu.VertexAttribute{
			{Format: gpu.VertexFloat32x4, Offset: 0, Location: 3},
			{Format: gpu.VertexFloat32x4, Offset: 16, Location: 4},
			{Format: gpu.VertexFloat32x4, Offset: 32, Location: 5},
			{Format: gpu.VertexFloat32x4, Offset: 48, Location: 6},
			{Format: gpu.VertexFloat32x2, Offset: 64, Location: 7},
			{Format: gpu.VertexFloat32x3, Offset: 72, Location: 8},
			{Format: gpu.VertexFloat32x3, Offset: 84, Location: 9},
			{Format: gpu.VertexFloat32x3, Offset: 96, Location: 10},
			{Format: gpu.VertexFloat32x3, Offset: 108, Location: 11},
			{Format: gpu.VertexFloat32x3, Offset: 120, Location: 12},
		},
	}
}

// setTerrainLayer 把地形素材层的分带批次上传成 GPU 缓冲（整层一次；重建带走 rebuildTerrainBand）。
func (r *sceneRenderer) setTerrainLayer(dev *gpu.Device, layer *TerrainLayer) error {
	r.terrainBands = r.terrainBands[:0]
	r.terrainLayer = layer
	for i := range layer.Mounts {
		mount := &layer.Mounts[i]
		band := mount.Surface
		gpuBand := terrainBandGPU{}
		var err error
		if gpuBand.surface.pos, err = r.newTerrainBuffer(dev, fmt.Sprintf("terrain.surface.pos.%d", i), packFloats(band.Positions)); err != nil {
			return err
		}
		if gpuBand.surface.colors, err = r.newTerrainBuffer(dev, fmt.Sprintf("terrain.surface.colors.%d", i), packFloats(band.Colors)); err != nil {
			return err
		}
		if gpuBand.surface.colorsNext, err = r.newTerrainBuffer(dev, fmt.Sprintf("terrain.surface.colorsNext.%d", i), packFloats(band.ColorsNext)); err != nil {
			return err
		}
		if gpuBand.surface.waterMix, err = r.newTerrainBuffer(dev, fmt.Sprintf("terrain.surface.water.%d", i), packFloats(band.WaterMix)); err != nil {
			return err
		}
		gpuBand.surface.count = uint32(len(band.Positions) / 3)
		if err := r.uploadTerrainInstances(dev, &gpuBand.blades, mount.Blades, mount.BladeCount, fmt.Sprintf("terrain.blades.%d", i)); err != nil {
			return err
		}
		if err := r.uploadTerrainInstances(dev, &gpuBand.heads, mount.Heads, mount.HeadCount, fmt.Sprintf("terrain.heads.%d", i)); err != nil {
			return err
		}
		r.terrainBands = append(r.terrainBands, gpuBand)
	}
	return nil
}

func (r *sceneRenderer) newTerrainBuffer(dev *gpu.Device, label string, data []byte) (*gpu.Buffer, error) {
	if len(data) == 0 {
		data = make([]byte, 4)
	}
	return dev.CreateBuffer(r.cx, gpu.BufferDesc{
		Label: label, Size: uint64(len(data)), Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: data, Retained: true,
	})
}

// uploadTerrainInstances 单件几何 + 实例数据（model/lean/wind/四组色打包）。
func (r *sceneRenderer) uploadTerrainInstances(dev *gpu.Device, dst *terrainBladeBuffers, inst *TerrainInstances, visible int, label string) error {
	var err error
	if dst.unitPos, err = r.newTerrainBuffer(dev, label+".unit.pos", packFloats(inst.Unit.Positions)); err != nil {
		return err
	}
	if dst.unitColor, err = r.newTerrainBuffer(dev, label+".unit.color", packFloats(inst.Unit.Colors)); err != nil {
		return err
	}
	if dst.unitMix, err = r.newTerrainBuffer(dev, label+".unit.mix", packFloats(inst.Unit.Mix)); err != nil {
		return err
	}
	dst.unitCount = uint32(len(inst.Unit.Positions) / 3)
	// 实例打包：132 字节/实例（model 16 + lean 2 + wind 3 + A/B/A'/B' 各 3）
	data := make([]byte, len(inst.Matrices)/16*bladeInstanceStride)
	for i := 0; i < len(inst.Matrices)/16; i++ {
		base := i * bladeInstanceStride
		copy(data[base:], float32Bytes(inst.Matrices[i*16:i*16+16]))
		copy(data[base+64:], float32Bytes(inst.Motion[i*5:i*5+2]))      // leanX/leanZ
		copy(data[base+72:], float32Bytes(inst.Motion[i*5+2:i*5+5]))    // phase/amp/rate
		copy(data[base+84:], float32Bytes(inst.ColorsNow[i*6:i*6+3]))   // colorA
		copy(data[base+96:], float32Bytes(inst.ColorsNow[i*6+3:i*6+6])) // colorB
		copy(data[base+108:], float32Bytes(inst.ColorsNext[i*6:i*6+3]))
		copy(data[base+120:], float32Bytes(inst.ColorsNext[i*6+3:i*6+6]))
	}
	if dst.instances, err = r.newTerrainBuffer(dev, label+".instances", data); err != nil {
		return err
	}
	dst.count = uint32(visible)
	dst.capacity = uint32(len(inst.Matrices) / 16)
	return nil
}

func float32Bytes(in []float32) []byte {
	out := make([]byte, len(in)*4)
	for i, v := range in {
		putFloat32At(out, i*4, v)
	}
	return out
}

// drawTerrainLayer 地形素材层：surface 批 + 草叶花头实例批（fade 走 drawU.tint.a）。
func (r *sceneRenderer) drawTerrainLayer(dev *gpu.Device, pass *gpu.RenderPass, anim animState) {
	if r.terrainLayer == nil || !r.terrainLayer.Visible {
		return
	}
	// recolor/settle 后重传 colors/colorsNext（GPU 缓冲）
	if r.terrainLayer.ColorsDirty {
		r.terrainLayer.ColorsDirty = false
		for i := range r.terrainBands {
			band := &r.terrainBands[i]
			src := &r.terrainLayer.Field.Bands[i]
			dev.WriteBuffer(band.surface.colors, 0, packFloats(src.Colors))
			dev.WriteBuffer(band.surface.colorsNext, 0, packFloats(src.ColorsNext))
		}
	}
	fade := float32(r.terrainLayer.Fade)
	tint := [4]float32{float32(anim.dayTint[0]), float32(anim.dayTint[1]), float32(anim.dayTint[2]), fade}
	dev.WriteBuffer(r.terrainDrawBuf, 0, encodeDraw(nil, identityMat4, tint))
	pass.SetBindGroup(2, r.terrainDrawGroup)
	for i := range r.terrainBands {
		band := &r.terrainBands[i]
		mount := &r.terrainLayer.Mounts[i]
		if !mount.Visible {
			continue
		}
		pass.SetPipeline(r.terrainSurfacePipeline)
		pass.SetVertexBuffer(0, band.surface.pos, 0)
		pass.SetVertexBuffer(1, band.surface.colors, 0)
		pass.SetVertexBuffer(2, band.surface.colorsNext, 0)
		pass.SetVertexBuffer(3, band.surface.waterMix, 0)
		r.drawCounted(pass, band.surface.count, 0)
		pass.SetPipeline(r.bladePipeline)
		pass.SetVertexBuffer(0, band.blades.unitPos, 0)
		pass.SetVertexBuffer(1, band.blades.unitColor, 0)
		pass.SetVertexBuffer(2, band.blades.unitMix, 0)
		pass.SetVertexBuffer(3, band.blades.instances, 0)
		pass.DrawInstanced(band.blades.unitCount, uint32(mount.BladeCount), 0, 0)
		if mount.HeadCount > 0 {
			pass.SetVertexBuffer(0, band.heads.unitPos, 0)
			pass.SetVertexBuffer(1, band.heads.unitColor, 0)
			pass.SetVertexBuffer(2, band.heads.unitMix, 0)
			pass.SetVertexBuffer(3, band.heads.instances, 0)
			pass.DrawInstanced(band.heads.unitCount, uint32(mount.HeadCount), 0, 0)
		}
	}
	_ = render3d.CameraGroup
}
