package render

// 天气的渲染面（P4.6）：云影 28 片一 draw（顶点漂移 + 片元毛边 + 地块遮罩贴图）、
// 降水恒宽面带两段（雨 / 雪共一段缓冲，各一 uniform 与 draw）。
// 上传在批次重建时做；逐帧只写云 uniform（漂移 / 淡入淡出）与降水段顶点（下落）。

import (
	"fmt"
	"log"

	"tiny-town-go/internal/sim"

	"github.com/nsgo-dev/nsgo/gpu"
)

// cloudUSize 是云影 group(2) uniform 字节数：drift vec2 + coverage + fade + 回绕矩形两 vec2 + 遮罩矩形两 vec2。
const cloudUSize = 48

// buildCloudShadowGeometry 云影 28 片 → 三角形汤（每片 6 顶点：两三角），
// 逐顶点带片心 / 半径 / 波瓣参数（TS blobQuads 的展开版，走顶点缓冲）。
func buildCloudShadowGeometry(field shadowField) (pos, meta, lobe []float32) {
	const quadSpan = 2 // 一片影子的方片边长（半径的几倍）
	for _, blob := range field.blobs {
		rng := sim.Mulberry32(sim.MixSeed(uint32(blob.shape), cloudBlobSalt))
		var amps, phases [3]float64
		for i := 0; i < 3; i++ {
			amps[i] = cloudLobeMin[i] + rng()*cloudLobeSpread[i]
			phases[i] = rng() * 2 * 3.14159265358979
		}
		half := blob.radius * quadSpan
		corners := [4][2]float64{{-1, -1}, {1, -1}, {1, 1}, {-1, 1}}
		order := [6]int{0, 1, 2, 0, 2, 3}
		for _, ci := range order {
			c := corners[ci]
			pos = append(pos, float32(c[0]*half), 0.03, float32(c[1]*half))
			meta = append(meta, float32(blob.x), float32(blob.z), float32(blob.radius))
			lobe = append(lobe,
				float32(amps[0]), float32(amps[1]), float32(amps[2]),
				float32(phases[0]), float32(phases[1]), float32(phases[2]))
		}
	}
	return pos, meta, lobe
}

// buildRainGeometry 降水段 → 恒宽面带（每段 6 顶点，pos+dir+side 交错 = lineStride 同款）。
// positions 是每片两个端点（6 float/片）；返回面带顶点流。
func buildRainGeometry(positions []float32, streak [3]float64) []float32 {
	out := make([]float32, 0, len(positions)/6*42)
	for i := 0; i+5 < len(positions); i += 6 {
		a := [3]float32{positions[i], positions[i+1], positions[i+2]}
		b := [3]float32{positions[i+3], positions[i+4], positions[i+5]}
		// 两个三角：(a-,b-,b+) (a-,b+,a+)；side 只是标量
		type v struct {
			p    [3]float32
			side float32
		}
		for _, vert := range []v{
			{a, -1}, {b, -1}, {b, 1},
			{a, -1}, {b, 1}, {a, 1},
		} {
			out = append(out, vert.p[0], vert.p[1], vert.p[2],
				float32(streak[0]), float32(streak[1]), float32(streak[2]), vert.side)
		}
	}
	return out
}

// uploadWeather 天气批次上传：云影几何 + 遮罩贴图 + 云 uniform；降水缓冲（每帧重写）。
func (r *sceneRenderer) uploadWeather(dev *gpu.Device, mask mapMask, field *shadowField, rainVerts, snowVerts []float32, rainColor, snowColor [3]float64, rainAlpha, snowAlpha float64) error {
	if r.props == nil {
		return nil
	}
	p := r.props
	// 旧的整组关掉（云影重掷 / 天气批次重建时走这里）
	r.closeWeather()
	newBuf := func(label string, data []byte) (*gpu.Buffer, error) {
		if len(data) == 0 {
			return nil, nil
		}
		return dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: label, Size: uint64(len(data)), Usage: gpu.UsageVertex | gpu.UsageCopyDst, Data: data, Retained: true,
		})
	}
	// —— 云影：几何 + uniform + 遮罩贴图 ——
	if field != nil {
		pos, meta, lobe := buildCloudShadowGeometry(*field)
		var err error
		if p.cloudPos, err = newBuf("tiny-town.render.cloud.pos", packFloats(pos)); err != nil {
			return err
		}
		if p.cloudMeta, err = newBuf("tiny-town.render.cloud.meta", packFloats(meta)); err != nil {
			return err
		}
		if p.cloudLobe, err = newBuf("tiny-town.render.cloud.lobe", packFloats(lobe)); err != nil {
			return err
		}
		p.cloudCount = uint32(len(pos) / 3)
		if p.cloudU, err = dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: "tiny-town.render.cloud.u", Size: cloudUSize,
			Usage: gpu.UsageUniform | gpu.UsageCopyDst, Data: make([]byte, cloudUSize), Retained: true,
		}); err != nil {
			return err
		}
		// 遮罩贴图（R8）：一次上传，着色器按世界坐标取样
		tex, err := dev.CreateTexture(r.cx, gpu.TextureDesc{
			Label:    "tiny-town.render.mapmask",
			Width:    uint32(mask.width),
			Height:   uint32(mask.height),
			Format:   gpu.FormatR8Unorm,
			Usage:    gpu.TextureSampled | gpu.TextureCopyDst,
			Retained: true,
		})
		if err != nil {
			return fmt.Errorf("遮罩贴图：%w", err)
		}
		p.maskTex = tex
		maskW, maskH = mask.width, mask.height
		dev.WriteTexture(tex, gpu.TextureCopy{}, mask.data, gpu.DataLayout{BytesPerRow: uint32(mask.width)})
		// 线性过滤 + 边缘夹取（three texture() 的缺省）：遮罩软边的亚像素口径跟 TS 一致
		samp, err := dev.CreateSampler(r.cx, gpu.SamplerDesc{
			Label:     "tiny-town.render.mapmask.samp",
			MinFilter: gpu.FilterLinear, MagFilter: gpu.FilterLinear,
			AddressU: gpu.AddressClampToEdge, AddressV: gpu.AddressClampToEdge, AddressW: gpu.AddressClampToEdge,
		})
		if err != nil {
			return fmt.Errorf("遮罩采样器：%w", err)
		}
		p.maskSamp = samp
		group, err := dev.CreateBindGroupDesc(r.cx, gpu.BindGroupDesc{
			Label:  "tiny-town.render.cloud.group",
			Layout: r.cloudBindLayout,
			Entries: []gpu.BindGroupEntry{
				{Binding: 0, Buffer: p.cloudU, Size: cloudUSize},
				{Binding: 1, Texture: p.maskTex},
				{Binding: 2, Sampler: p.maskSamp},
			},
		})
		if err != nil {
			return err
		}
		p.cloudGroup = group
	}
	// —— 降水：雨 + 雪各一段，共用一条 attr 流（雨在前）——
	attr := append(append([]float32(nil), rainVerts...), snowVerts...)
	var err error
	if p.rainAttr, err = newBuf("tiny-town.render.rain.attr", packFloats(attr)); err != nil {
		return err
	}
	p.rainCount = uint32(len(rainVerts) / 7)
	p.snowCount = uint32(len(snowVerts) / 7)
	mkGroup := func(label string, color [3]float64, alpha float64) (*gpu.Buffer, *gpu.BindGroup, error) {
		buf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: label, Size: lineUSize, Usage: gpu.UsageUniform | gpu.UsageCopyDst,
			Data: make([]byte, lineUSize), Retained: true,
		})
		if err != nil {
			return nil, nil, err
		}
		var data [lineUSize]byte
		putFloat32At(data[:], 0, float32(color[0]))
		putFloat32At(data[:], 4, float32(color[1]))
		putFloat32At(data[:], 8, float32(color[2]))
		putFloat32At(data[:], 12, float32(alpha))
		dev.WriteBuffer(buf, 0, data[:])
		group, err := dev.CreateBindGroupDesc(r.cx, gpu.BindGroupDesc{
			Label:   label + ".group",
			Layout:  r.lineBindLayout,
			Entries: []gpu.BindGroupEntry{{Binding: 0, Buffer: buf, Size: lineUSize}},
		})
		return buf, group, err
	}
	if p.rainU, p.rainGroup, err = mkGroup("tiny-town.render.rain.u", rainColor, rainAlpha); err != nil {
		return err
	}
	if p.snowU, p.snowGroup, err = mkGroup("tiny-town.render.snow.u", snowColor, snowAlpha); err != nil {
		return err
	}
	return nil
}

// closeWeather 关掉天气批次的全部缓冲 / 贴图（重掷或重建前）。
func (r *sceneRenderer) closeWeather() {
	if r.props == nil {
		return
	}
	p := r.props
	for _, buf := range []*gpu.Buffer{p.cloudPos, p.cloudMeta, p.cloudLobe, p.cloudU, p.rainAttr, p.rainU, p.snowU} {
		if buf != nil {
			_ = buf.Close()
		}
	}
	p.cloudPos, p.cloudMeta, p.cloudLobe, p.cloudU = nil, nil, nil, nil
	p.rainAttr, p.rainU, p.snowU = nil, nil, nil
	p.rainGroup, p.snowGroup, p.cloudGroup = nil, nil, nil
	if p.maskTex != nil {
		_ = p.maskTex.Close()
		p.maskTex = nil
	}
	if p.maskSamp != nil {
		_ = p.maskSamp.Close()
		p.maskSamp = nil
	}
	p.cloudCount, p.rainCount, p.snowCount = 0, 0, 0
}

// writeCloudU 每帧落云影 uniform（漂移 / 淡入淡出 / 覆盖）。
// wrap 是回绕矩形（场矩形 = 图 + cloudFieldMargin——瞬移必须在图外，5.7 实机：
// 用地图矩形时片心一过地图边整片弹入弹出）；mask 是遮罩矩形（纹理对齐）。
func (r *sceneRenderer) writeCloudU(dev *gpu.Device, driftX, driftZ, coverage, fade float64, wrap, maskRect sim.FrameRect) {
	if r.props == nil || r.props.cloudU == nil {
		return
	}
	var data [cloudUSize]byte
	putFloat32At(data[:], 0, float32(driftX))
	putFloat32At(data[:], 4, float32(driftZ))
	putFloat32At(data[:], 8, float32(coverage))
	putFloat32At(data[:], 12, float32(fade))
	putFloat32At(data[:], 16, float32(wrap.MinX))
	putFloat32At(data[:], 20, float32(wrap.MinZ))
	putFloat32At(data[:], 24, float32(wrap.MaxX-wrap.MinX))
	putFloat32At(data[:], 28, float32(wrap.MaxZ-wrap.MinZ))
	putFloat32At(data[:], 32, float32(maskRect.MinX))
	putFloat32At(data[:], 36, float32(maskRect.MinZ))
	putFloat32At(data[:], 40, float32(maskRect.MaxX-maskRect.MinX))
	putFloat32At(data[:], 44, float32(maskRect.MaxZ-maskRect.MinZ))
	dev.WriteBuffer(r.props.cloudU, 0, data[:])
}

// writeRain 每帧落降水段顶点（雨段从 0 起、雪段接在雨后，整段重写）。
func (r *sceneRenderer) writeRain(dev *gpu.Device, verts []float32) {
	if r.props == nil || r.props.rainAttr == nil || len(verts) == 0 {
		return
	}
	dev.WriteBuffer(r.props.rainAttr, 0, packFloats(verts))
}

// writePrecipU 落一条降水 uniform：颜色 / 透明度（淡入淡出）/ 相机前向 / 半宽。
func (r *sceneRenderer) writePrecipU(dev *gpu.Device, buf *gpu.Buffer, color [3]float64, alpha, forwardX, forwardY, forwardZ, halfWidth float64) {
	if buf == nil {
		return
	}
	var data [lineUSize]byte
	putFloat32At(data[:], 0, float32(color[0]))
	putFloat32At(data[:], 4, float32(color[1]))
	putFloat32At(data[:], 8, float32(color[2]))
	putFloat32At(data[:], 12, float32(alpha))
	putFloat32At(data[:], 16, float32(forwardX))
	putFloat32At(data[:], 20, float32(forwardY))
	putFloat32At(data[:], 24, float32(forwardZ))
	putFloat32At(data[:], 28, float32(halfWidth))
	dev.WriteBuffer(buf, 0, data[:])
}

// drawWeather 云影与降水的 draw（压轴：云影盖树顶、降水在最上）。
func (r *sceneRenderer) drawWeather(pass *gpu.RenderPass, p *propsBuffers) {
	if weatherLogged || p.cloudCount == 0 {
		weatherLogged = true
	} else {
		weatherLogged = true
		log.Printf("tiny-town/render: 天气批首画 cloud=%d rain=%d snow=%d mask=%dx%d group=%v",
			p.cloudCount, p.rainCount, p.snowCount, maskW, maskH, p.cloudGroup != nil)
	}
	if p.cloudCount > 0 && p.cloudGroup != nil {
		pass.SetPipeline(r.cloudPipeline)
		pass.SetBindGroup(2, p.cloudGroup)
		pass.SetVertexBuffer(0, p.cloudPos, 0)
		pass.SetVertexBuffer(1, p.cloudMeta, 0)
		pass.SetVertexBuffer(2, p.cloudLobe, 0)
		r.drawCounted(pass, p.cloudCount, 0)
	}
	if p.rainCount > 0 && p.rainGroup != nil {
		pass.SetPipeline(r.rainPipeline)
		pass.SetBindGroup(2, p.rainGroup)
		pass.SetVertexBuffer(0, p.rainAttr, 0)
		r.drawCounted(pass, p.rainCount, 0)
	}
	snowFirst := p.rainCount / 7 * 7 / 7 // 雪段起点（顶点数 = 段数×7 归一后按顶点计）
	_ = snowFirst
	snowFirstVert := p.rainCount
	if p.snowCount > 0 && p.snowGroup != nil {
		pass.SetPipeline(r.rainPipeline)
		pass.SetBindGroup(2, p.snowGroup)
		pass.SetVertexBuffer(0, p.rainAttr, 0)
		r.drawCounted(pass, p.snowCount, snowFirstVert)
	}
}

// confettiMaxVerts 纸屑缓冲的顶点上限：6 撮 × 26 粒 × 6 顶点（彩花最多的一档）。
const confettiMaxVerts = maxBursts * confettiCount * 6

// writeConfetti 每帧落纸屑方片（缓冲懒建一次，按顶点数画）。
func (r *sceneRenderer) writeConfetti(dev *gpu.Device, verts []float32) {
	if r.props == nil {
		return
	}
	p := r.props
	if p.confettiPos == nil {
		size := uint64(confettiMaxVerts * 6 * 4)
		var err error
		if p.confettiPos, err = dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: "tiny-town.render.confetti.pos", Size: size,
			Usage: gpu.UsageVertex | gpu.UsageCopyDst, Retained: true,
		}); err != nil {
			return
		}
		if p.confettiColors, err = dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: "tiny-town.render.confetti.colors", Size: size,
			Usage: gpu.UsageVertex | gpu.UsageCopyDst, Retained: true,
		}); err != nil {
			return
		}
	}
	if len(verts) == 0 {
		p.confettiVCount = 0
		return
	}
	pos := make([]float32, 0, len(verts)/6*3)
	colors := make([]float32, 0, len(verts)/6*3)
	for i := 0; i+5 < len(verts); i += 6 {
		pos = append(pos, verts[i], verts[i+1], verts[i+2])
		colors = append(colors, verts[i+3], verts[i+4], verts[i+5])
	}
	dev.WriteBuffer(p.confettiPos, 0, packFloats(pos))
	dev.WriteBuffer(p.confettiColors, 0, packFloats(colors))
	p.confettiVCount = uint32(len(verts) / 6)
}

// drawConfetti 纸屑 draw（复用 ghost 管线：普通色三角 + 白 drawU；透明不写深度）。
func (r *sceneRenderer) drawConfetti(pass *gpu.RenderPass, p *propsBuffers) {
	if p.confettiVCount == 0 {
		return
	}
	pass.SetPipeline(r.ghostPipeline)
	pass.SetBindGroup(2, r.whiteDrawGroup)
	pass.SetVertexBuffer(0, p.confettiPos, 0)
	pass.SetVertexBuffer(1, p.confettiColors, 0)
	r.drawCounted(pass, p.confettiVCount, 0)
}

// writeHalo 每帧落火堆光晕（P4.8）：纹理 / uniform 懒建一次，方片按帧展开。
func (r *sceneRenderer) writeHalo(dev *gpu.Device, verts []float32, opacity float64) {
	if r.props == nil {
		return
	}
	p := r.props
	if p.haloTex == nil {
		tex, err := dev.CreateTexture(r.cx, gpu.TextureDesc{
			Label:    "tiny-town.render.halo.tex",
			Width:    haloTextureSize,
			Height:   haloTextureSize,
			Format:   gpu.FormatRGBA8UnormSRGB,
			Usage:    gpu.TextureSampled | gpu.TextureCopyDst,
			Retained: true,
		})
		if err != nil {
			log.Printf("tiny-town/render: 光晕贴图失败：%v", err)
			return
		}
		p.haloTex = tex
		dev.WriteTexture(tex, gpu.TextureCopy{}, haloTexture(), gpu.DataLayout{BytesPerRow: haloTextureSize * 4})
		samp, err := dev.CreateSampler(r.cx, gpu.SamplerDesc{
			Label:     "tiny-town.render.halo.samp",
			MinFilter: gpu.FilterLinear, MagFilter: gpu.FilterLinear,
			AddressU: gpu.AddressClampToEdge, AddressV: gpu.AddressClampToEdge, AddressW: gpu.AddressClampToEdge,
		})
		if err != nil {
			return
		}
		p.haloSamp = samp
		uniform, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: "tiny-town.render.halo.u", Size: 16,
			Usage: gpu.UsageUniform | gpu.UsageCopyDst, Data: make([]byte, 16), Retained: true,
		})
		if err != nil {
			return
		}
		p.haloU = uniform
		group, err := dev.CreateBindGroupDesc(r.cx, gpu.BindGroupDesc{
			Label:  "tiny-town.render.halo.group",
			Layout: r.haloBindLayout,
			Entries: []gpu.BindGroupEntry{
				{Binding: 0, Buffer: p.haloU, Size: 16},
				{Binding: 1, Texture: p.haloTex},
				{Binding: 2, Sampler: p.haloSamp},
			},
		})
		if err != nil {
			return
		}
		p.haloGroup = group
	}
	if p.haloAttr == nil && len(verts) > 0 {
		buf, err := dev.CreateBuffer(r.cx, gpu.BufferDesc{
			Label: "tiny-town.render.halo.attr", Size: uint64(haloMaxVerts * 24),
			Usage: gpu.UsageVertex | gpu.UsageCopyDst, Retained: true,
		})
		if err != nil {
			return
		}
		p.haloAttr = buf
	}
	if len(verts) == 0 || p.haloAttr == nil {
		p.haloVCount = 0
		return
	}
	dev.WriteBuffer(p.haloAttr, 0, packFloats(verts))
	p.haloVCount = uint32(len(verts) / 6)
	var data [16]byte
	putFloat32At(data[:], 0, float32(opacity))
	dev.WriteBuffer(p.haloU, 0, data[:])
}

// haloMaxVerts 光晕缓冲上限：每处火根两片 × 6 顶点（站点 + 营火，量级几十）。
const haloMaxVerts = 128 * 2 * 6

// drawHalo 光晕 draw（加色、不写深度、压在火光之上）。
func (r *sceneRenderer) drawHalo(pass *gpu.RenderPass, p *propsBuffers) {
	if p.haloVCount == 0 || p.haloGroup == nil {
		return
	}
	pass.SetPipeline(r.haloPipeline)
	pass.SetBindGroup(2, p.haloGroup)
	pass.SetVertexBuffer(0, p.haloAttr, 0)
	r.drawCounted(pass, p.haloVCount, 0)
}

// weatherLogged 天气批首画日志的一次性开关（低频日志原则）。
var weatherLogged bool
var maskW, maskH int
