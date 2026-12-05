package sim

import (
	"math"
	"regexp"
	"strconv"
)

// 地图种子（TS core/seed 1:1）：固定默认值 + `?seed=` 覆盖。
// 缺省是固定常量 —— 打开页面永远是同一张图；
// `?seed=123` 直接用这个数字，`?seed=cove` 走 FNV-1a 哈希成数字。

// DefaultSeed 是缺省种子：固定值，保证「打开就是同一张图」。
const DefaultSeed = DefaultMapSeed

// seedNumericPattern 是纯数字串（可带负号）：JS `/^-?\d+$/`。
var seedNumericPattern = regexp.MustCompile(`^-?\d+$`)

// ParseSeed 把 query 参数 seed 收成种子；不传 / 空串返回 false。
// 纯数字先按 JS Number 语义解析（float64 舍入），是安全整数才按 32 位回绕，
// 其他字符串一律走 FNV-1a 哈希。
func ParseSeed(raw string) (uint32, bool) {
	if raw == "" {
		return 0, false
	}
	if seedNumericPattern.MatchString(raw) {
		numeric, err := strconv.ParseFloat(raw, 64) // = Number(raw)：超范围得 ±Inf
		if err == nil || math.IsInf(numeric, 0) {
			if jsSafeInteger(numeric) {
				return u32(int64(numeric)), true // = numeric >>> 0
			}
		}
	}
	return Fnv1a(raw), true
}

// ResolveSeed 是首页的地图种子：没给就用固定默认值。
func ResolveSeed(raw string) uint32 {
	if seed, ok := ParseSeed(raw); ok {
		return seed
	}
	return DefaultSeed
}

// jsSafeInteger 是 Number.isSafeInteger：整数且 |x| ≤ 2^53-1。
func jsSafeInteger(x float64) bool {
	return x == math.Trunc(x) && x >= -9007199254740991 && x <= 9007199254740991
}
