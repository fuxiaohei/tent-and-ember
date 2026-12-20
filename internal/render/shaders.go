package render

// shaders.go：P4 地面层的 WGSL（ADR-001 方案 B 的「动画 unlit」大布局逐层加字段）。
//
//	@group(0) 相机（render3d.CameraWGSL）
//	@group(1) anim uniform：time / season_blend / lake_frozen / lake_seed + 湖面两档色之和
//	@group(2) draw uniform：model mat4 + tint vec4
//
// 片元出口走 `__ENCODE__(x)`（ADR-004 §3/§4）：
//   - linear（采纳）：片元出线性色，画进 RGBA16Float 中间目标，透明层在线性空间混合，
//     最后由 render3d.ToneMapPass 整屏编码 sRGB；
//   - direct（降级）：片元里编码，直接画到画布（透明层在 gamma 空间混合）。
//
// 湖面材质是 TS render/lakeMaterial.ts 的逐项直译；噪声是 three 的 mx_noise_float
// （MaterialX 参考 Perlin，MaterialXNoise.js）1:1 移植：整数哈希（u32 环绕）+ 浮点插值，
// 运算顺序照抄，保证与 three 同帧逐像素可对拍。

import (
	"fmt"
	"regexp"

	"github.com/nsgo-dev/game/pkg/render3d"
)

const animWGSL = `
struct Anim {
	time: f32,
	season_blend: f32,
	lake_frozen: f32,
	lake_seed: f32,
	pair_from: vec3<f32>,
	pad1: f32,
	pair_to: vec3<f32>,
	pad2: f32,
	day_tint: vec3<f32>,
	reveal: f32,
}

@group(1) @binding(0) var<uniform> anim: Anim;

fn render_linear_to_srgb_ch(c: f32) -> f32 {
	let v = clamp(c, 0.0, 1.0);
	if v <= 0.0031308 {
		return v * 12.92;
	}
	return 1.055 * pow(v, 1.0 / 2.4) - 0.055;
}

fn render_linear_to_srgb(rgb: vec3<f32>) -> vec3<f32> {
	return vec3<f32>(
		render_linear_to_srgb_ch(rgb.x),
		render_linear_to_srgb_ch(rgb.y),
		render_linear_to_srgb_ch(rgb.z),
	);
}
`

// drawUWGSL 是地面 / 湖面共用的 per-draw uniform（model + tint）；线用自己的 LineU。
const drawUWGSL = `
struct DrawU {
	model: mat4x4<f32>,
	tint: vec4<f32>,
}

@group(2) @binding(0) var<uniform> draw_u: DrawU;
`

// 片元出口的两个形态：`__ENCODE__(x)` 展开成 linear → sRGB 的表达式（或恒等）。
const encodeDirect = "render_linear_to_srgb(%s)"
const encodeLinear = "(%s)"

// perlinWGSL 是 three 的 mx_noise_float（MaterialX 参考 Perlin）1:1：
// mx_rotl32 / mx_bjfinal / mx_hash_int(3) / mx_fade / mx_gradient_float(3D) /
// mx_trilerp / mx_gradient_scale3d 逐行照 MaterialXNoise.js（int→uint 取位级等价的 bitcast）。
const perlinWGSL = `
fn mx_rotl32(x: u32, k: u32) -> u32 {
	return (x << k) | (x >> (32u - k));
}

fn mx_bjfinal(a_in: u32, b_in: u32, c_in: u32) -> u32 {
	var a = a_in;
	var b = b_in;
	var c = c_in;
	c = c ^ b; c = c - mx_rotl32(b, 14u);
	a = a ^ c; a = a - mx_rotl32(c, 11u);
	b = b ^ a; b = b - mx_rotl32(a, 25u);
	c = c ^ b; c = c - mx_rotl32(b, 16u);
	a = a ^ c; a = a - mx_rotl32(c, 4u);
	b = b ^ a; b = b - mx_rotl32(a, 14u);
	c = c ^ b; c = c - mx_rotl32(b, 24u);
	return c;
}

fn mx_hash_int3(x: i32, y: i32, z: i32) -> u32 {
	// len = 3：seed = 0xdeadbeef + (len << 2) + 13
	let seed = 0xdeadbeefu + (3u << 2u) + 13u;
	let a = seed + bitcast<u32>(x);
	let b = seed + bitcast<u32>(y);
	let c = seed + bitcast<u32>(z);
	return mx_bjfinal(a, b, c);
}

fn mx_fade(t: f32) -> f32 {
	return (t * t) * t * (t * (t * 6.0 - 15.0) + 10.0);
}

fn mx_gradient_float3(hash: u32, x: f32, y: f32, z: f32) -> f32 {
	let h = hash & 15u;
	var u = x;
	if h >= 8u {
		u = y;
	}
	var v = y;
	if h >= 4u {
		v = z;
		if h == 12u || h == 14u {
			v = x;
		}
	}
	if (h & 1u) != 0u {
		u = -u;
	}
	if (h & 2u) != 0u {
		v = -v;
	}
	return u + v;
}

fn mx_trilerp(v0: f32, v1: f32, v2: f32, v3: f32, v4: f32, v5: f32, v6: f32, v7: f32, s: f32, t: f32, r: f32) -> f32 {
	let s1 = 1.0 - s;
	let t1 = 1.0 - t;
	let r1 = 1.0 - r;
	return r1 * (t1 * (v0 * s1 + v1 * s) + t * (v2 * s1 + v3 * s))
		+ r * (t1 * (v4 * s1 + v5 * s) + t * (v6 * s1 + v7 * s));
}

fn mx_perlin_noise_float(p: vec3<f32>) -> f32 {
	let X = i32(floor(p.x));
	let Y = i32(floor(p.y));
	let Z = i32(floor(p.z));
	let fx = p.x - f32(X);
	let fy = p.y - f32(Y);
	let fz = p.z - f32(Z);
	let u = mx_fade(fx);
	let v = mx_fade(fy);
	let w = mx_fade(fz);
	let result = mx_trilerp(
		mx_gradient_float3(mx_hash_int3(X, Y, Z), fx, fy, fz),
		mx_gradient_float3(mx_hash_int3(X + 1, Y, Z), fx - 1.0, fy, fz),
		mx_gradient_float3(mx_hash_int3(X, Y + 1, Z), fx, fy - 1.0, fz),
		mx_gradient_float3(mx_hash_int3(X + 1, Y + 1, Z), fx - 1.0, fy - 1.0, fz),
		mx_gradient_float3(mx_hash_int3(X, Y, Z + 1), fx, fy, fz - 1.0),
		mx_gradient_float3(mx_hash_int3(X + 1, Y, Z + 1), fx - 1.0, fy, fz - 1.0),
		mx_gradient_float3(mx_hash_int3(X, Y + 1, Z + 1), fx, fy - 1.0, fz - 1.0),
		mx_gradient_float3(mx_hash_int3(X + 1, Y + 1, Z + 1), fx - 1.0, fy - 1.0, fz - 1.0),
		u, v, w);
	return 0.9820 * result;
}
`

// groundRevealWGSL：地面显形层（TS reveal：逐顶点显形序 + smoothstep 透明度）。
const groundRevealWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
struct GroundVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) color_next: vec3<f32>,
	@location(3) reveal_order: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
	@location(1) reveal_order: f32,
}

@vertex
fn vs_main(in: GroundVIn) -> VOut {
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(in.pos, 1.0);
	out.color = mix(in.color, in.color_next, anim.season_blend) * draw_u.tint.rgb;
	out.reveal_order = in.reveal_order;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	let alpha = smoothstep(in.reveal_order, in.reveal_order + 0.08, anim.reveal);
	if (alpha <= 0.001) {
		discard;
	}
	return vec4<f32>(__ENCODE__(in.color), alpha);
}
`

// groundWGSL：地面填充 —— 逐顶点双季色按 blend 混，乘 tint（昼夜色调），不摆动。
const groundWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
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

// lakeWGSL：湖面 —— 底色 + 深浅翻色 + 波光 + 冰面薄雪（lakeMaterial.ts 逐项直译）。
// 世界坐标噪声决定亮斑形状，逐格相位 / 频率的脉冲决定什么时候闪；frozen 到 1 全停。
const lakeWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + perlinWGSL + `
struct LakeVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) color_next: vec3<f32>,
	@location(3) shimmer_phase: f32,
	@location(4) shimmer_rate: f32,
	@location(5) flip_phase: f32,
	@location(6) flip_rate: f32,
	@location(7) reveal_order: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) world: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) color_next: vec3<f32>,
	@location(3) shimmer_phase: f32,
	@location(4) shimmer_rate: f32,
	@location(5) flip_phase: f32,
	@location(6) flip_rate: f32,
	@location(7) reveal_order: f32,
}

@vertex
fn vs_main(in: LakeVIn) -> VOut {
	var out: VOut;
	let world4 = draw_u.model * vec4<f32>(in.pos, 1.0);
	out.clip = camera.view_proj * world4;
	out.world = world4.xyz;
	out.color = in.color;
	out.color_next = in.color_next;
	out.shimmer_phase = in.shimmer_phase;
	out.shimmer_rate = in.shimmer_rate;
	out.flip_phase = in.flip_phase;
	out.flip_rate = in.flip_rate;
	out.reveal_order = in.reveal_order;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	let pair_sum = mix(anim.pair_from, anim.pair_to, anim.season_blend);
	// 水面程度：冰封时归零，波光与翻色一起停
	let waterness = 1.0 - anim.lake_frozen;

	// 高光在世界里缓慢漂移：两层噪声的尺度、速度、方向都不同，亮斑才会变形而不是整体平移
	let drift = vec3<f32>(anim.time * 0.12, anim.time * 0.07, anim.lake_seed);
	let coarse = mx_perlin_noise_float(in.world * 3.1 + drift) * 0.5 + 0.5;
	let detail = mx_perlin_noise_float(in.world * 7.4 + drift * -1.3 + vec3<f32>(11.2, 4.7, 0.0)) * 0.5 + 0.5;
	let patch = smoothstep(0.48, 0.68, coarse);
	let sparkle = smoothstep(0.52, 0.78, detail);
	// 每格一阵一阵地闪：波峰附近才亮，平常用 0 盖住
	let pulse = pow(max(sin(anim.time * in.shimmer_rate + in.shimmer_phase), 0.0), 3.0);
	let glint_spot = patch * pow(sparkle, 1.6) * 0.56 * smoothstep(0.15, 0.8, pulse) * waterness;

	// 深浅翻色：很慢的脉冲，波峰那一小段才整格换到另一档。
	// 深水的频率是 0（构建属性时就写成 0），step 这一项把它们的翻色整个关掉。
	let flip_wave = sin(anim.time * in.flip_rate + in.flip_phase) * 0.5 + 0.5;
	let flipped = smoothstep(0.93, 0.99, flip_wave) * step(0.001, in.flip_rate) * waterness;

	// 冰面薄雪：静止的雪斑 + 细雪点，冻上才显出来（不跟时间走）
	let frost = smoothstep(0.56, 0.78, mx_perlin_noise_float(in.world * 3.4) * 0.5 + 0.5);
	let speck = smoothstep(0.74, 0.9, mx_perlin_noise_float(in.world * 12.5) * 0.5 + 0.5);
	let snow = (frost * 0.08 + speck * 0.12) * anim.lake_frozen;

	let base = mix(in.color, in.color_next, anim.season_blend);
	let swapped = pair_sum - base;
	let out = (mix(base, swapped, flipped)
		+ vec3<f32>(0.55, 0.9, 1.0) * glint_spot
		+ vec3<f32>(0.96, 0.99, 1.0) * snow) * draw_u.tint.rgb;
	let alpha = smoothstep(in.reveal_order, in.reveal_order + 0.08, anim.reveal);
	if (alpha <= 0.001) {
		discard;
	}
	return vec4<f32>(__ENCODE__(out), alpha);
}
`

// lineWGSL：网格线 / 地图轮廓 —— 屏幕恒定 1px 的面带（TS LineBasicMaterial 线宽固定 1px；
// 无头软件 GPU 不支持线拓扑，全后端统一铺面，宽度走 uniform，缩放不变粗）。
// 每段 6 顶点的四边形：dir 是线方向（世界），perp = normalize(cross(dir, 相机前向))
// 在正交投影下就是屏幕垂直方向。
const lineWGSL = render3d.CameraWGSL + animWGSL + `
struct LineU {
	tint: vec4<f32>,
	forward: vec3<f32>,
	half_width: f32,
}

@group(2) @binding(0) var<uniform> line_u: LineU;

struct LineVIn {
	@location(0) pos: vec3<f32>,
	@location(1) dir: vec3<f32>,
	@location(2) side: f32,
	@location(3) reveal_order: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
	@location(1) reveal_order: f32,
}

@vertex
fn vs_main(in: LineVIn) -> VOut {
	var out: VOut;
	let c = cross(in.dir, line_u.forward);
	let perp = c / max(length(c), 1e-6);
	let world = in.pos + perp * (in.side * line_u.half_width);
	out.clip = camera.view_proj * vec4<f32>(world, 1.0);
	out.color = line_u.tint.rgb;
	out.reveal_order = in.reveal_order;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	let alpha = smoothstep(in.reveal_order, in.reveal_order + 0.08, anim.reveal);
	if (alpha <= 0.001) {
		discard;
	}
	return vec4<f32>(__ENCODE__(in.color), alpha);
}
`

// treeWGSL 是树批次（P4.3）：风摆（双轴 sin）+ 换季色 mix + tint。
// TS swayMaterial / treeMaterial 语义，与 spike/season 的 seasonTreeWGSL 同源：
// 位置 / 风摆静态（换季只重写颜色那一个缓冲），裙边柔度 flex 已烘在套件里。
const treeWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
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

// shadowWGSL 是贴地软阴影（P4.3）：只有位置，颜色与透明度走 draw uniform 的 tint
// （alpha 混合、不写深度，只被深度测试裁掉被树石挡住的部分）。
// 树影 / 石影共用这条管线，各自的 tint 一组 draw uniform。
const shadowWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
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

// windShape 是 swayWGSL 的一档风（TS swayMaterial 的 WindShape）：
// 旗（FLAG_WIND）细长吃大风；帐篷门帘（CANVAS_WIND）幅度压在呼吸一档。
type windShape struct {
	rate   float64 // 波速（rad/s）
	waves  float64 // 沿柔度方向的波数
	sway   float64 // 自由端最大侧摆（世界单位）
	ripple float64 // 上下起伏（世界单位）
}

var (
	flagWind   = windShape{rate: 3.4, waves: 5.2, sway: 0.07, ripple: 0.018}
	canvasWind = windShape{rate: 1.6, waves: 2.4, sway: 0.009, ripple: 0.003}
)

// swayWGSL 是风摆材质（TS swayMaterial.ts 1:1）：旗面与帐篷门帘共用，
// 各一档风常量。位移沿**局部** Z（垂直布面）/ Y，顶点带 yaw 把位移转回世界
// （合并批次把几何烘成世界坐标，朝向只能随身带）。颜色 × tint（昼夜色调，P4.6）。
func swayWGSL(wind windShape) string {
	return render3d.CameraWGSL + animWGSL + drawUWGSL + fmt.Sprintf(`
struct SwayVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) flex: f32,
	@location(3) yaw: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: SwayVIn) -> VOut {
	let wave = anim.time * %.9g - in.flex * %.9g;
	let flutter = sin(wave) * in.flex * %.9g;
	let ripple = sin(wave * 0.62) * in.flex * %.9g;
	let c = cos(in.yaw);
	let s = sin(in.yaw);
	let p = in.pos + vec3<f32>(-s * flutter, ripple, c * flutter);
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(p, 1.0);
	out.color = in.color * draw_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), 1.0);
}
`, wind.rate, wind.waves, wind.sway, wind.ripple)
}

// flameWGSL 是火苗（TS fireMaterial.ts 的 createFlameMaterial 1:1）：
// 形状 = 整体呼吸（绕火根缩放）+ 尖部两道摇（按 flameH 加权），颜色 = 根→尖渐变
// × 明灭呼吸 × 昼夜火焰色（draw_u.tint.rgb）。明灭双频叠加、相位按世界位置取
// （一屏两堆火不一起跳）。透明不写深度，内焰才透得出来。
// 色端是 TS FLAME_COLORS 的线性值（hex 重算，注释保 hex）。
func flameWGSL() string {
	return render3d.CameraWGSL + animWGSL + drawUWGSL + fmt.Sprintf(`
struct FlameVIn {
	@location(0) pos: vec3<f32>,
	@location(1) flame_h: f32,
	@location(2) flame_core: f32,
	@location(3) base: vec3<f32>,
	@location(4) yaw: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

fn fire_flicker(time: f32, phase: f32) -> f32 {
	let slow = sin(time * 2.3 + 1.7 + phase);
	return sin(time * 6.4 + phase + slow * 1.4) * 0.5 + 0.5;
}

@vertex
fn vs_main(in: FlameVIn) -> VOut {
	let phase = in.pos.x * 2.9 + in.pos.z * 4.3;
	let breath = fire_flicker(anim.time, phase);
	let sway_x = sin(anim.time * 3.1 + phase + in.flame_h * 2.2) * in.flame_h * 0.045;
	let sway_z = sin(anim.time * 2.6 + phase + in.flame_h * 1.8) * in.flame_h * 0.035;
	let y_scale = (breath - 0.5) * 0.16 + 1.0;
	let xz_scale = (breath - 0.5) * 0.1 + 1.0;
	let c = cos(in.yaw);
	let s = sin(in.yaw);
	let sway_world = vec3<f32>(sway_x * c - sway_z * s, 0.0, sway_x * s + sway_z * c);
	let p = (in.pos - in.base) * vec3<f32>(xz_scale, y_scale, xz_scale) + in.base + sway_world;
	let outer = mix(%[1]s, %[2]s, in.flame_h);
	let inner = mix(%[3]s, %[4]s, in.flame_h);
	let glow = (breath - 0.5) * 0.22 + 1.0;
	var out: VOut;
	out.clip = camera.view_proj * vec4<f32>(p, 1.0);
	out.color = mix(outer, inner, in.flame_core) * draw_u.tint.rgb * glow;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), 1.0);
}
`, vec3Lit(hexLinear("#ffdc96")), vec3Lit(hexLinear("#f2622a")),
		vec3Lit(hexLinear("#fff3c8")), vec3Lit(hexLinear("#ffb648")))
}

// shakeWGSL 是建造中的抖动（TS sceneSites 的 shakePose + swayMaterial 叠加）：
// 未建成的地基 / 骨架一抖一抖——绕站点原点小角度倾（z 轴）+ 弹跳抬升，
// 最外圈贴地件靠 |tilt| × stakeRing 补回原高度；抖完再走门帘风摆（局部轴位移）。
// 相位按「格子 + 建筑」定值，不同建筑不同步。合并批次烘了世界坐标，
// 每顶点带站点原点 / 朝向 / 相位，shader 里换回局部系抖完再摆回去。
const shakeWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
struct ShakeVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) flex: f32,
	@location(3) yaw: f32,
	@location(4) center: vec3<f32>,
	@location(5) phase: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: ShakeVIn) -> VOut {
	let tilt = sin(in.phase + anim.time * 3.1) * 0.018;
	let bounce = abs(sin(in.phase + anim.time * 4.7)) * 0.02;
	let lift = bounce + abs(tilt) * 0.7;
	// 门帘风摆（CANVAS_WIND）：局部 Z / Y 位移
	let wave = anim.time * 1.6 - in.flex * 2.4;
	let flutter = sin(wave) * in.flex * 0.009;
	let ripple = sin(wave * 0.62) * in.flex * 0.003;
	// 换回局部系（绕 y 转 -yaw）→ 摆动 → 抖动（绕 z 转 tilt）→ 摆回世界
	let cy = cos(in.yaw);
	let sy = sin(in.yaw);
	var local = in.pos - in.center;
	local = vec3<f32>(local.x * cy + local.z * sy, local.y, -local.x * sy + local.z * cy);
	local = local + vec3<f32>(0.0, ripple, flutter);
	let ct = cos(tilt);
	let st = sin(tilt);
	local = vec3<f32>(local.x * ct - local.y * st, local.x * st + local.y * ct, local.z);
	let world = vec3<f32>(local.x * cy - local.z * sy, local.y, local.x * sy + local.z * cy) + in.center + vec3<f32>(0.0, lift, 0.0);
	var out: VOut;
	out.clip = camera.view_proj * vec4<f32>(world, 1.0);
	out.color = in.color * draw_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), 1.0);
}
`

// smokeWGSL 是烟柱（TS smokeMaterial.ts 1:1）：形状全在 shader——
// 一团一轮（t = fract(time/5.6 + smokeT)）升腾 1.05、越升摆得越开、团自转、
// 大小包络（冒头变大、到顶前散掉）；浓淡 = draw_u.tint.a（每串一根，停 / 放爬档）。
// 顶点在列局部系（火根为原点），摆位走 draw_u.model（anchor + 朝向）。
const smokeWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
struct SmokeVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) smoke_t: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: SmokeVIn) -> VOut {
	let level = draw_u.tint.a;
	let t = fract(anim.time / 5.6 + in.smoke_t);
	let env = min(t / 0.18, 1.0) * (1.0 - t) * level;
	let sway = sin(t * 2.8 + in.smoke_t * 8.5) * t * 0.12;
	let spin = in.smoke_t * 6.5 + anim.time * 0.3;
	let c = cos(spin);
	let s = sin(spin);
	let px = in.pos.x * c - in.pos.z * s;
	let pz = in.pos.x * s + in.pos.z * c;
	let p = vec3<f32>(px, in.pos.y, pz) * env + vec3<f32>(sway, t * 1.05, sway * 0.6);
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(p, 1.0);
	out.color = in.color * draw_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), draw_u.tint.a);
}
`

// ghostWGSL 是放置虚影（P4.4-3，TS scenePlacement 的 ghostMaterial）：
// 成品本体的烘色 × 绿 / 红 tint，半透明不写深度、双面；摆位走 draw_u.model
// （悬停换格只换 uniform，几何不动）。
const ghostWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
struct GhostVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: GhostVIn) -> VOut {
	var out: VOut;
	out.clip = camera.view_proj * draw_u.model * vec4<f32>(in.pos, 1.0);
	out.color = in.color * draw_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), draw_u.tint.a);
}
`

// vec3Lit 是 [3]float64 → WGSL 的 vec3<f32> 字面量（色端注入用）。
func vec3Lit(c [3]float64) string {
	return fmt.Sprintf("vec3<f32>(%.9g, %.9g, %.9g)", c[0], c[1], c[2])
}

// poolWGSL 是地面光池（createPoolMaterial 1:1）：顶点色是满亮暖色 + 径向衰减 alpha，
// 明灭在 shader 里呼吸，基础强度与摆幅按夜色（draw_u.tint.a）给。加色混合、不写深度。
const poolWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
struct GlowVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec4<f32>,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
	@location(1) alpha: f32,
}

fn pool_flicker(time: f32, phase: f32) -> f32 {
	let slow = sin(time * 2.3 + 1.7 + phase);
	return sin(time * 6.4 + phase + slow * 1.4) * 0.5 + 0.5;
}

@vertex
fn vs_main(in: GlowVIn) -> VOut {
	let phase = in.pos.x * 2.9 + in.pos.z * 4.3;
	let flicker = pool_flicker(anim.time, phase);
	let night = draw_u.tint.a;
	let base = 0.55 + (0.7 - 0.55) * night;
	let swing = flicker * (0.3 - (0.3 - 0.2) * night);
	var out: VOut;
	out.clip = camera.view_proj * vec4<f32>(in.pos, 1.0);
	out.color = in.color.rgb;
	out.alpha = in.color.a * (base + swing);
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), in.alpha);
}
`

// doorWGSL 是门洞暖光（createDoorGlowMaterial 1:1）：白天（夜色 0）不点，
// 夜里跟着明灭；光的颜色在顶点色里。加色混合、不写深度。
const doorWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + `
struct DoorVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
	@location(1) alpha: f32,
}

fn door_flicker(time: f32, phase: f32) -> f32 {
	let slow = sin(time * 2.3 + 1.7 + phase);
	return sin(time * 6.4 + phase + slow * 1.4) * 0.5 + 0.5;
}

@vertex
fn vs_main(in: DoorVIn) -> VOut {
	let phase = in.pos.x * 2.9 + in.pos.z * 4.3;
	let flicker = door_flicker(anim.time, phase);
	var out: VOut;
	out.clip = camera.view_proj * vec4<f32>(in.pos, 1.0);
	out.color = in.color;
	out.alpha = draw_u.tint.a * (0.52 + flicker * 0.1);
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), in.alpha);
}
`

// cloudWGSL 是云影（P4.6，TS cloudShadows.ts 1:1）：28 片合一份几何、一个 draw。
// 漂移与绕回在顶点里算（沿方向匀速 + 区域取模），轮廓柔边与毛边在片元里算
// （径向正弦起伏 + 噪声毛边），图外的部分用地块遮罩裁掉；关深度测试压在所有几何之上。
const cloudWGSL = render3d.CameraWGSL + animWGSL + perlinWGSL + `
struct CloudU {
	drift: vec2<f32>,
	coverage: f32,
	fade: f32,
	wrap_min: vec2<f32>,  // 回绕矩形 = 场矩形（图 + cloudFieldMargin）：瞬移必须在图外
	wrap_size: vec2<f32>,
	mask_min: vec2<f32>,  // 遮罩矩形 = 地图矩形（mask 纹理的对齐矩形）
	mask_size: vec2<f32>,
}

@group(2) @binding(0) var<uniform> cloud_u: CloudU;
@group(2) @binding(1) var mask_tex: texture_2d<f32>;
@group(2) @binding(2) var mask_samp: sampler;

struct CloudVIn {
	@location(0) pos: vec3<f32>,   // 绕片心的局部偏移（y = SHADOW_Y）
	@location(1) meta: vec3<f32>,  // 片心 x/z + 半径
	@location(2) amp: vec3<f32>,
	@location(3) phase: vec3<f32>,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) off: vec2<f32>,
	@location(1) meta: vec3<f32>,
	@location(2) amp: vec3<f32>,
	@location(3) phase: vec3<f32>,
	@location(4) world: vec2<f32>,
}

@vertex
fn vs_main(in: CloudVIn) -> VOut {
	var out: VOut;
	// 漂移 + 绕回：沿方向匀速，出界从对面绕回（绕回矩形 = 场矩形，瞬移在图外；
	// 曾误用地图矩形——片心一过地图边就瞬移，半截软边盘整块弹入弹出）
	let center = in.meta.xy + cloud_u.drift;
	let wrapped = cloud_u.wrap_min + fract((center - cloud_u.wrap_min) / cloud_u.wrap_size) * cloud_u.wrap_size;
	let world = wrapped + in.pos.xz;
	out.clip = camera.view_proj * vec4<f32>(world.x, in.pos.y, world.y, 1.0);
	out.off = in.pos.xz;
	out.meta = in.meta;
	out.amp = in.amp;
	out.phase = in.phase;
	out.world = world;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	// 轮廓：径向正弦起伏 + 毛边，中心亮、边上透
	let radius = length(in.off);
	var angle = 0.0;
	if radius > 1e-5 {
		angle = atan2(in.off.x, in.off.y);
	}
	let lobe = in.amp.x * sin(angle * 2.0 + in.phase.x)
		+ in.amp.y * sin(angle * 3.0 + in.phase.y)
		+ in.amp.z * sin(angle * 5.0 + in.phase.z);
	let edge = in.meta.z * max(1.0 + lobe, 0.45) * cloud_u.coverage
		* (1.0 + mx_perlin_noise_float(vec3<f32>(in.world.x, 0.03, in.world.y) * 1.6) * 0.12); // y = SHADOW_Y（TS positionWorld 同款，噪声场不能蹲到 0）
	let alpha = (1.0 - smoothstep(0.55, 1.0, radius / edge));
	let mask = textureSample(mask_tex, mask_samp, (in.world - cloud_u.mask_min) / cloud_u.mask_size).r;
	return vec4<f32>(vec3<f32>(0.059511, 0.084376, 0.147027) * anim.day_tint, alpha * mask * 0.16 * cloud_u.fade);
}
`

// rainWGSL 是降水（P4.6）：恒宽面带（软件光栅无 1px 线拓扑，沿网格线口径）
// + alpha 淡入淡出；风向 / 粗细 / 颜色整场共用，逐帧只改顶点。
const rainWGSL = render3d.CameraWGSL + animWGSL + `
struct LineU {
	tint: vec4<f32>,
	forward: vec3<f32>,
	half_width: f32,
}

@group(2) @binding(0) var<uniform> line_u: LineU;

struct LineVIn {
	@location(0) pos: vec3<f32>,
	@location(1) dir: vec3<f32>,
	@location(2) side: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: LineVIn) -> VOut {
	var out: VOut;
	let c = cross(in.dir, line_u.forward);
	let perp = c / max(length(c), 1e-6);
	let world = in.pos + perp * (in.side * line_u.half_width);
	out.clip = camera.view_proj * vec4<f32>(world, 1.0);
	out.color = line_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color * anim.day_tint), line_u.tint.a);
}
`

// haloWGSL 是火堆光晕贴片（P4.8，TS Sprite 径向渐变 1:1）：面朝相机的方片
// + 径向渐变纹理（sRGB 解码后加色），透明度 uniform 随夜色两档。
const haloWGSL = render3d.CameraWGSL + animWGSL + `
struct HaloU {
	opacity: f32,
	pad0: f32,
	pad1: f32,
	pad2: f32,
}

@group(2) @binding(0) var<uniform> halo_u: HaloU;
@group(2) @binding(1) var halo_tex: texture_2d<f32>;
@group(2) @binding(2) var halo_samp: sampler;

struct HaloVIn {
	@location(0) pos: vec3<f32>,
	@location(1) uv: vec2<f32>,
	@location(2) dim: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) uv: vec2<f32>,
	@location(1) dim: f32,
}

@vertex
fn vs_main(in: HaloVIn) -> VOut {
	var out: VOut;
	out.clip = camera.view_proj * vec4<f32>(in.pos, 1.0);
	out.uv = in.uv;
	out.dim = in.dim;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	let c = textureSample(halo_tex, halo_samp, in.uv);
	let k = in.dim * halo_u.opacity;
	return vec4<f32>(__ENCODE__(c.rgb * k), c.a * k);
}
`

var encodeCall = regexp.MustCompile(`__ENCODE__\(([^)]*)\)`)

// shaderWithEncode 把片元出口 `__ENCODE__(x)` 换成某一条路的编码表达式。
func shaderWithEncode(source, encode string) string {
	return encodeCall.ReplaceAllStringFunc(source, func(call string) string {
		return fmt.Sprintf(encode, encodeCall.FindStringSubmatch(call)[1])
	})
}

// shaderWithDayEncode 吃昼夜色调的材质用这条：片元出口先乘 `anim.day_tint`（线性空间）再编码。
// 火光（flame/pool/door）与放置虚影（ghost）不吃色调（火焰自己有 flameTint），仍走 shaderWithEncode。
func shaderWithDayEncode(source, encode string) string {
	tinted := encodeCall.ReplaceAllStringFunc(source, func(call string) string {
		return fmt.Sprintf("__ENCODE__((%s) * anim.day_tint)", encodeCall.FindStringSubmatch(call)[1])
	})
	return shaderWithEncode(tinted, encode)
}

// figureDrawUWGSL 刚性蒙皮的逐 draw uniform（骨数可配：村民 12、驮驴 14）：
// 逐骨世界矩阵 + 根矩阵（影与推车用）+ 贴地影 tint。
// 每个角色一份（走动 / 姿态每帧写），本体与贴地影两个 draw 共用同一组。
func figureDrawUWGSL(bones int) string {
	return fmt.Sprintf(`
struct FigureDrawU {
	bones: array<mat4x4<f32>, %d>,
	tint: vec4<f32>,
}

@group(2) @binding(0) var<uniform> draw_u: FigureDrawU;
`, bones)
}

// figureWGSL 刚性蒙皮本体（P4.5-2）：一件几何一根骨，顶点带骨号，
// 骨矩阵每帧逐角色写在 draw uniform 里；顶点色是拼装时烘好的假光照。
func figureWGSL(bones int) string {
	return render3d.CameraWGSL + animWGSL + figureDrawUWGSL(bones) + `
struct VillagerVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) bone: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: VillagerVIn) -> VOut {
	var out: VOut;
	let world = draw_u.bones[u32(in.bone)] * vec4<f32>(in.pos, 1.0);
	out.clip = camera.view_proj * world;
	out.color = in.color;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), 1.0);
}
`
}

// figureShadowWGSL 刚性蒙皮贴地影（P4.5-2）：顶点在脚下局部系（骨号 = 根），
// 跟着人走；颜色 / 透明度走 draw uniform 的 tint（与建筑影同款着色）。
func figureShadowWGSL(bones int) string {
	return render3d.CameraWGSL + animWGSL + figureDrawUWGSL(bones) + `
struct VillagerVIn {
	@location(0) pos: vec3<f32>,
	@location(1) color: vec3<f32>,
	@location(2) bone: f32,
}

struct VOut {
	@builtin(position) clip: vec4<f32>,
	@location(0) color: vec3<f32>,
}

@vertex
fn vs_main(in: VillagerVIn) -> VOut {
	var out: VOut;
	let world = draw_u.bones[u32(in.bone)] * vec4<f32>(in.pos, 1.0);
	out.clip = camera.view_proj * world;
	out.color = draw_u.tint.rgb;
	return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
	return vec4<f32>(__ENCODE__(in.color), draw_u.tint.a);
}
`
}

// 村民 / 驮驴两套骨数的成品着色器（P4.5-3c：驴 14 骨变体）。
var (
	villagerWGSL       = figureWGSL(12)
	villagerShadowWGSL = figureShadowWGSL(12)
	donkeyWGSL         = figureWGSL(14)
	donkeyShadowWGSL   = figureShadowWGSL(14)
)

// terrainSurfaceWGSL 是地形素材层的表面材质（TS render/terrainSurfaceMaterial.ts 逐项直译）：
// 换季淡变（color/colorNext 按 blend）+ 昼夜色调（tint）+ 水面顶点（waterMix 1）的漂移波光。
// 波光是世界坐标的两层 mx_noise_float（跨格连续），噪声尺度按一格大小定；
// frozen 是冰封程度（0 = 水、1 = 冰）：冻上波光就停，与湖面（lakeWGSL）同一条口径。
const terrainSurfaceWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + perlinWGSL + `
struct SurfaceVIn {
  @location(0) pos: vec3<f32>,
  @location(1) color: vec3<f32>,
  @location(2) color_next: vec3<f32>,
  @location(3) water_mix: f32,
}
struct VOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) color: vec3<f32>,
  @location(1) color_next: vec3<f32>,
  @location(2) world: vec3<f32>,
  @location(3) water_mix: f32,
}
@vertex
fn vs_main(in: SurfaceVIn) -> VOut {
  var out: VOut;
  let world = draw_u.model * vec4<f32>(in.pos, 1.0);
  out.clip = camera.view_proj * world;
  out.color = in.color;
  out.color_next = in.color_next;
  out.world = world.xyz;
  out.water_mix = in.water_mix;
  return out;
}
@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
  let drift = vec3<f32>(anim.time * 0.12, anim.time * 0.07, 0.0);
  let coarse = mx_perlin_noise_float(in.world * 5.5 + drift) * 0.5 + 0.5;
  let detail = mx_perlin_noise_float(in.world * 12.0 + drift * -1.3 + vec3<f32>(11.2, 4.7, 0.0)) * 0.5 + 0.5;
  let glint = smoothstep(0.48, 0.68, coarse) * smoothstep(0.52, 0.78, detail) * 0.28
    * (1.0 - anim.lake_frozen) * in.water_mix;
  let blended = mix(in.color, in.color_next, anim.season_blend);
  let out_color = (blended + vec3<f32>(0.55, 0.9, 1.0) * glint) * draw_u.tint.rgb;
  return vec4<f32>(out_color, draw_u.tint.a);
}
`

// bladeWGSL 是草叶 / 花头的实例材质（TS render/bladeMaterial.ts 逐项直译）：
// 单件几何画 N 遍，弯（bladeLean 按柔度平方）、摆（bladeWind 与树冠同一套通道）都在 shader 里走；
// 颜色是根 / 尖（花瓣 / 花心）两档按 bladeMix.y 渐变，换季走「当前 / 换之后」两份实例色按 blend 淡；
// 明暗烘在单件顶点色（color）里，昼夜色调乘 tint。实例属性经 slot1（StepInstance），
// location 3-6 是模型矩阵、7 起是倒幅 / 风摆 / 四组实例色（bladeModel 的打包布局）。
const bladeInstanceWGSL = `
struct BladeInstance {
  @location(3) model0: vec4<f32>,
  @location(4) model1: vec4<f32>,
  @location(5) model2: vec4<f32>,
  @location(6) model3: vec4<f32>,
  @location(7) lean: vec2<f32>,
  @location(8) wind: vec3<f32>,
  @location(9) color_a: vec3<f32>,
  @location(10) color_b: vec3<f32>,
  @location(11) color_a_next: vec3<f32>,
  @location(12) color_b_next: vec3<f32>,
}
`
const bladeWGSL = render3d.CameraWGSL + animWGSL + drawUWGSL + bladeInstanceWGSL + `
struct BladeVIn {
  @location(0) pos: vec3<f32>,
  @location(1) color: vec3<f32>,
  @location(2) blade_mix: vec2<f32>,
}
struct VOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) color: vec3<f32>,
}
@vertex
fn vs_main(in: BladeVIn, inst: BladeInstance) -> VOut {
  var out: VOut;
  let model = mat4x4<f32>(inst.model0, inst.model1, inst.model2, inst.model3);
  let wave = anim.time * inst.wind.z + inst.wind.x;
  let flex = in.blade_mix.x;
  let bend = vec3<f32>(inst.lean.x, 0.0, inst.lean.y) * (flex * flex);
  let sway_x = sin(wave) * inst.wind.y * flex;
  let sway_z = sin(wave * 0.73 + 1.7) * (inst.wind.y * 0.55) * flex;
  let offset = bend + vec3<f32>(sway_x, 0.0, sway_z);
  // LOD 生长：grow = draw_u.tint.a（与 surface 的 fade 同源）——0 = 贴地不见，1 = 原高。
  // instanceMatrix 已把位置转到世界（弯、摆都走世界轴，与树摆一致）。
  // 注意：TS 是 positionLocal.add(offset)（offset 被 instanceMatrix 的 yaw 旋转），
  // 这里在世界空间加（bladeLean 已预旋到世界 xz：leanX=cos(yaw)×lean）——语义待 G2 截图对照定夺。
  let grow = draw_u.tint.a;
  // G2 定夺（P9.6）：TS 是 positionLocal.add(offset) 后经 instanceMatrix——offset 被 yaw 旋转
  // （bladeLean 的 leanX/leanZ 预旋到世界，在 local 加会被转两次=TS 的真实视觉）。对齐 TS。
  let local = in.pos * vec3<f32>(1.0, grow, 1.0) + offset * grow;
  let world = model * vec4<f32>(local, 1.0);
  out.clip = camera.view_proj * world;
  let a = mix(inst.color_a, inst.color_a_next, anim.season_blend);
  let b = mix(inst.color_b, inst.color_b_next, anim.season_blend);
  out.color = mix(a, b, in.blade_mix.y) * in.color * draw_u.tint.rgb;
  return out;
}
@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
  return vec4<f32>(in.color, draw_u.tint.a);
}
`
