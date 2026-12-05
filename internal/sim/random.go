package sim

import "math"

// 确定性随机工具（TS core/random 1:1）：全部输出只由输入决定，
// 同一 seed 永远同一张图；各域差异用不同 salt 表达。
//
// 整型参数统一是 uint32 位模式（JS 的 ToInt32/ToUint32 语义）：
// 负数输入经 u32(...) 传入；大盐值常量直接当 uint32 用。

// Hash2 是 2D 格子哈希 → [0, 1)（值噪声的格点来源）。
func Hash2(x, y, seed uint32) float64 {
	h := imul(x, 374761393) ^ imul(y, 668265263) ^ imul(seed, 2246822519)
	h = imul(h^(h>>13), 1274126177)
	return float64(h^(h>>16)) / 4294967296
}

// HashUnit 是单值 + salt 哈希 → [0, 1)。
func HashUnit(value, salt uint32) float64 {
	h := imul(value^salt, 2246822519)
	h = imul(h^(h>>13), 1274126177)
	return float64(h^(h>>16)) / 4294967296
}

// ValueNoise 是 2D 值噪声：格点 Hash2 + smoothstep 双线性插值。
func ValueNoise(x, y float64, seed uint32) float64 {
	x0 := math.Floor(x)
	y0 := math.Floor(y)
	fx := x - x0
	fy := y - y0
	sx := fx * fx * (3 - 2*fx)
	sy := fy * fy * (3 - 2*fy)
	xi, yi := u32(int64(x0)), u32(int64(y0))
	a := Hash2(xi, yi, seed) + (Hash2(xi+1, yi, seed)-Hash2(xi, yi, seed))*sx
	b := Hash2(xi, yi+1, seed) + (Hash2(xi+1, yi+1, seed)-Hash2(xi, yi+1, seed))*sx
	return a + (b-a)*sy
}

// Mulberry32 是种子 → [0, 1) 序列的 PRNG（洗牌等可回放随机）。
func Mulberry32(seed uint32) func() float64 {
	a := seed
	return func() float64 {
		a = u32sum(a, 0x6d2b79f5)
		t := a
		t = imul(t^(t>>15), t|1)
		t ^= u32sum(t, imul(t^(t>>7), t|61))
		return float64(t^(t>>14)) / 4294967296
	}
}

// MixSeed 把 seed 与若干值逐级搅成新种子（同输入必得同输出）。
func MixSeed(seed uint32, values ...uint32) uint32 {
	h := seed
	for _, value := range values {
		h = imul(h^u32sum(value, 0x9e3779b9), 2246822519)
		h = imul(h^(h>>13), 1274126177)
	}
	return h ^ (h >> 16)
}

// Shuffle 是 Fisher-Yates 洗牌；返回新切片，不改入参。
func Shuffle[T any](values []T, rng func() float64) []T {
	result := append([]T(nil), values...)
	for i := len(result) - 1; i > 0; i-- {
		j := int(math.Floor(rng() * float64(i+1)))
		result[i], result[j] = result[j], result[i]
	}
	return result
}

// Fnv1a 是字符串 FNV-1a（uint32 语义）。按 UTF-16 码元迭代，与 JS charCodeAt 一致。
func Fnv1a(text string) uint32 {
	hash := uint32(2166136261)
	for _, r := range utf16Units(text) {
		hash ^= uint32(r)
		hash = imul(hash, 16777619)
	}
	return hash
}

// Clamp01 夹到 0~1。
func Clamp01(value float64) float64 {
	return math.Min(1, math.Max(0, value))
}

func utf16Units(s string) []uint16 {
	units := make([]uint16, 0, len(s))
	for _, r := range s {
		if r > 0xFFFF {
			r -= 0x10000
			units = append(units, uint16(0xD800+(r>>10)), uint16(0xDC00+(r&0x3FF)))
			continue
		}
		units = append(units, uint16(r))
	}
	return units
}
