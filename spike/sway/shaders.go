package main

// P0.4 spike 的两套 WGSL。共用 render3d.CameraWGSL（@group(0) 相机），
// 差异只在顶点输入与位移公式：
//
// ⚠️ 两套片元都是 `return in.color`——线性顶点色直写 unorm 目标，**没有
// linear→sRGB 编码**（P0.4 截图偏暗的根因，P3.3 查明；见 ADR-004 §3）。
// 勿直接复用到 P4/P5：正确做法是场景画进线性中间目标 + ToneMapPass 整屏编码
// （spike/season/shaders.go 那一套）。这里的管线只用于 P0.4 两方案对比。
//
//	@group(1) 绑定 anim uniform：time / seasonBlend / amp / rate
//	@group(2) 绑定 draw uniform：model mat4 + tint vec4   ← 逐物体变换的答案
//
// 方案 A（近似）：标准顶点布局（pos/normal/uv/color），
//   柔度 = 顶点高度推（树高 3.0），相位 = 世界坐标 hash —— 不需要自定义属性，
//   但拿不到逐顶点参数，也没有第二套颜色（季节色只能整体 tint）。
// 方案 B（自定义属性）：扩展布局，位移公式与 tiny-town treeMaterial 逐项一致：
//   swayX = sin(wave) * amp * flex；swayZ = sin(wave*0.73 + 1.7) * amp*0.55 * flex
//   颜色 = mix(color, colorNext, seasonBlend) —— 逐顶点季节混色。

import "github.com/nsgo-dev/game/pkg/render3d"

const animWGSL = `
struct Anim {
	time: f32,
	season_blend: f32,
	amp: f32,
	rate: f32,
}

struct DrawU {
	model: mat4x4<f32>,
	tint: vec4<f32>,
}

@group(1) @binding(0) var<uniform> anim: Anim;
@group(2) @binding(0) var<uniform> draw_u: DrawU;
`

// swayApproxWGSL 是方案 A：无自定义顶点属性。
const swayApproxWGSL = render3d.CameraWGSL + animWGSL + `
struct VIn {
	@location(0) pos: vec3<f32>,
	@location(1) normal: vec3<f32>,
	@location(2) uv: vec2<f32>,
	@location(3) color: vec4<f32>,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec4<f32>,
}

fn hash21(p: vec2<f32>) -> f32 {
	return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453);
}

@vertex
fn vs_main(in: VIn) -> VOut {
	var p = in.pos;
	// 近似柔度：高度推（树高 3.0，与几何约定一致），平方加重梢部
	let flex = clamp(p.y / 3.0, 0.0, 1.0);
	// 近似相位：世界坐标 hash
	let phase = hash21(floor(p.xz * 4.0 + vec2<f32>(0.5))) * 6.2831853;
	let wave = anim.time * anim.rate + phase;
	let sway = sin(wave) * anim.amp * flex * flex;
	p = p + vec3<f32>(sway, 0.0, sway * 0.73);
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(p, 1.0);
	// 只有一套顶点色：季节变化只能整体 tint（本例不动 tint，保持纯色）
	out.color = in.color * draw_u.tint;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return in.color;
}
`

// swayAttrsWGSL 是方案 B：逐顶点风摆参数 + 双色季节混色（tiny-town treeMaterial 公式）。
const swayAttrsWGSL = render3d.CameraWGSL + animWGSL + `
struct VIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec4<f32>,
	@location(2) color_next: vec4<f32>,
	@location(3) flex: f32,
	@location(4) phase: f32,
	@location(5) amp: f32,
	@location(6) rate: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec4<f32>,
}

@vertex
fn vs_main(in: VIn) -> VOut {
	var p = in.pos;
	let wave = anim.time * in.rate + in.phase;
	let sway_x = sin(wave) * in.amp * in.flex;
	let sway_z = sin(wave * 0.73 + 1.7) * (in.amp * 0.55) * in.flex;
	p = p + vec3<f32>(sway_x, 0.0, sway_z);
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(p, 1.0);
	// 逐顶点季节混色：color → color_next
	out.color = mix(in.color, in.color_next, anim.season_blend) * draw_u.tint;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return in.color;
}
`
