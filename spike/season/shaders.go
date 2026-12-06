package main

// P3.3 spike 的 WGSL：一条「动画 unlit」管线（ADR-001 方案 B）+ 两条同构的换色管线。
//
//	@group(0) 相机（render3d.CameraWGSL）
//	@group(1) anim uniform：time / season_blend / lake_frozen
//	@group(2) draw uniform：model mat4 + tint vec4（逐物体变换；spike 里只有静态与影色两组）
//
// 与 P0.4 spike 的差别（都是 P3.3 截图对照逼出来的）：
//   - **片元出口要做 linear → sRGB**。P0.4 的两条管线把线性色直接写进 unorm 目标，截图比 TS 暗一大截
//     （实测树冠 (77,133,77) = 线性值，sRGB 应为 (149,191,149)）。
//   - **sRGB 编码放在哪一步，决定透明层在哪个空间混合**（TS 的树影差 10/255 就是这么来的）：
//       · direct：片元里编码、直接画到画布 → 影 / 烟 / 火在 **gamma 空间**混合（8 位）；
//       · linear：片元出线性色、画进 RGBA16Float 中间目标 → 在 **线性空间**混合（16 位浮点），
//         再由 render3d.ToneMapPass 整屏编码一次 —— 与 three（WebGPURenderer 缺省）同一条路。
//     两条路同一份 WGSL，只换片元出口那一个表达式。
//   - 颜色用 vec3（不透明件不带 alpha），位置 / 风摆与两份颜色**分两个顶点缓冲**：
//     换季只重写颜色那一个缓冲，位置与风摆参数不动。

import (
	"fmt"
	"regexp"

	"github.com/nsgo-dev/game/pkg/render3d"
)

const seasonUniformWGSL = `
struct Anim {
	time: f32,
	season_blend: f32,
	lake_frozen: f32,
	pad: f32,
}

struct DrawU {
	model: mat4x4<f32>,
	tint: vec4<f32>,
}

@group(1) @binding(0) var<uniform> anim: Anim;
@group(2) @binding(0) var<uniform> draw_u: DrawU;

fn season_linear_to_srgb_ch(c: f32) -> f32 {
	let v = clamp(c, 0.0, 1.0);
	if v <= 0.0031308 {
		return v * 12.92;
	}
	return 1.055 * pow(v, 1.0 / 2.4) - 0.055;
}

fn season_linear_to_srgb(rgb: vec3<f32>) -> vec3<f32> {
	return vec3<f32>(
		season_linear_to_srgb_ch(rgb.x),
		season_linear_to_srgb_ch(rgb.y),
		season_linear_to_srgb_ch(rgb.z),
	);
}
`

// 片元出口的两个形态：`__ENCODE__(x)` 展开成 linear → sRGB 的表达式（或恒等）。
const encodeDirect = "season_linear_to_srgb(%s)"
const encodeLinear = "(%s)"

const seasonTreeWGSL = render3d.CameraWGSL + seasonUniformWGSL + `
struct TreeVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) color_next: vec3<f32>,
	@location(3) flex: f32,
	@location(4) phase: f32,
	@location(5) amp: f32,
	@location(6) rate: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: TreeVIn) -> VOut {
	var p = in.pos;
	let wave = anim.time * in.rate + in.phase;
	let sway_x = sin(wave) * in.amp * in.flex;
	let sway_z = sin(wave * 0.73 + 1.7) * (in.amp * 0.55) * in.flex;
	p = p + vec3<f32>(sway_x, 0.0, sway_z);
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(p, 1.0);
	out.color = mix(in.color, in.color_next, anim.season_blend) * draw_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), 1.0);
}
`

// seasonGroundWGSL：地面填充 —— 只换色，不摆动。
const seasonGroundWGSL = render3d.CameraWGSL + seasonUniformWGSL + `
struct GroundVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) color_next: vec3<f32>,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: GroundVIn) -> VOut {
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(in.pos, 1.0);
	out.color = mix(in.color, in.color_next, anim.season_blend) * draw_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), 1.0);
}
`

// seasonShadowWGSL：贴地软阴影 —— 只有位置，颜色与透明度走 draw uniform（alpha 混合、不写深度）。
const seasonShadowWGSL = render3d.CameraWGSL + seasonUniformWGSL + `
struct ShadowVIn {
	@location(0) pos: vec3<f32>,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: ShadowVIn) -> VOut {
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(in.pos, 1.0);
	out.color = draw_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), draw_u.tint.a);
}
`

var encodeCall = regexp.MustCompile(`__ENCODE__\(([^)]*)\)`)

// shaderWithEncode 把片元出口 `__ENCODE__(x)` 换成某一条路的编码表达式。
func shaderWithEncode(source, encode string) string {
	return encodeCall.ReplaceAllStringFunc(source, func(call string) string {
		return fmt.Sprintf(encode, encodeCall.FindStringSubmatch(call)[1])
	})
}
