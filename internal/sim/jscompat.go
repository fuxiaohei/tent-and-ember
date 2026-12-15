package sim

import (
	"math"
	"math/big"
)

// JS 兼容层：TS 源的确定性依赖 JS 的运算语义，逐条对齐（AGENTS.md 硬规则 1）。
//
//   - Math.imul / ^ / >>> 都是 32 位整数运算：统一用 uint32 位模式表示；
//   - Math.round 半数向 +∞（Go math.Round 离零，不能混用）；
//   - JS Array.sort 稳定、Set/Map 迭代按插入序：排序用 SortStableFunc，
//     集合用本文件的 ordSet / ordMap。

// u32 把 JS 数值（先 ToInt32 再取位模式）收成 uint32。
func u32(v int64) uint32 { return uint32(int32(v)) }

// imul 是 Math.imul：32 位环绕乘。
func imul(a, b uint32) uint32 { return a * b }

// u32sum 是 JS 里 `t + x` 后再位运算的语义：double 精确加法后取低 32 位
// （uint32 环绕加等价，两者和 < 2^33 < 2^53 精确）。
func u32sum(a, b uint32) uint32 { return a + b }

// jsRound 是 Math.round：半数向 +∞（-0.5 → -0，Go 的 math.Round 会得 -1）。
func jsRound(x float64) float64 { return math.Floor(x + 0.5) }

// —— 插入序集合（JS Set 语义：迭代按插入序，delete 后 re-add 排到尾部） ——

// CellSet 是插入序键集合的导出别名（world 层做范围过滤 / 传拓土格集合用）。
type CellSet = ordSet

type ordSet struct {
	order []int32
	has   map[int32]struct{}
}

func newOrdSet() *ordSet { return &ordSet{has: map[int32]struct{}{}} }

func (s *ordSet) add(k int32) {
	if _, ok := s.has[k]; ok {
		return
	}
	s.has[k] = struct{}{}
	s.order = append(s.order, k)
}

func (s *ordSet) delete(k int32) {
	if _, ok := s.has[k]; !ok {
		return
	}
	delete(s.has, k)
	for i, v := range s.order {
		if v == k {
			s.order = append(s.order[:i], s.order[i+1:]...)
			break
		}
	}
}

func (s *ordSet) has2(k int32) bool {
	_, ok := s.has[k]
	return ok
}

func (s *ordSet) len() int { return len(s.order) }

// Contains 报告集合里有没有这个键（world 层做存档范围过滤用）。
func (s *ordSet) Contains(k int32) bool { return s.has2(k) }

// Keys 按插入序交回一份键快照（world 层做范围过滤用）。
func (s *ordSet) Keys() []int32 { return s.iter() }

// iter 按插入序遍历（快照式，遍历中可修改）。
func (s *ordSet) iter() []int32 { return append([]int32(nil), s.order...) }

func (s *ordSet) clone() *ordSet {
	out := newOrdSet()
	out.order = append(out.order, s.order...)
	for k := range s.has {
		out.has[k] = struct{}{}
	}
	return out
}

// —— 插入序映射（JS Map 语义：已有键更新值不换位，新键排到尾部） ——

type ordMap[V any] struct {
	keys []int32
	vals map[int32]V
}

func newOrdMap[V any]() *ordMap[V] { return &ordMap[V]{vals: map[int32]V{}} }

func (m *ordMap[V]) set(k int32, v V) {
	if _, ok := m.vals[k]; ok {
		m.vals[k] = v
		return
	}
	m.vals[k] = v
	m.keys = append(m.keys, k)
}

func (m *ordMap[V]) get(k int32) (V, bool) {
	v, ok := m.vals[k]
	return v, ok
}

func (m *ordMap[V]) has(k int32) bool {
	_, ok := m.vals[k]
	return ok
}

func (m *ordMap[V]) len() int { return len(m.keys) }

func (m *ordMap[V]) delete(k int32) {
	if _, ok := m.vals[k]; !ok {
		return
	}
	delete(m.vals, k)
	for i, key := range m.keys {
		if key == k {
			m.keys = append(m.keys[:i], m.keys[i+1:]...)
			break
		}
	}
}

// iter 按插入序遍历键。
func (m *ordMap[V]) iterKeys() []int32 { return append([]int32(nil), m.keys...) }

func (m *ordMap[V]) clone() *ordMap[V] {
	out := newOrdMap[V]()
	out.keys = append(out.keys, m.keys...)
	for k, v := range m.vals {
		out.vals[k] = v
	}
	return out
}

// jsFixed 模拟 JS Number.prototype.toFixed（半数向 +∞，且在精确有理数上判舍入）：
// Go strconv 的 'f' 是半偶舍入，1.125.toFixed(2) 在 JS 得 "1.13"、Go 直接格式化得 "1.12"，
// 所以用 big.Rat 精确算 n = 就近整数（并列取大），再拼小数。
// 只支持 TS 用到的 0~2 位小数与安全数值范围（>= 1e21 的指数形态不在此实现）。
func jsFixed(x float64, digits int) string {
	if math.IsNaN(x) || math.IsInf(x, 0) {
		// JS (NaN).toFixed(2) === "NaN"、(±Infinity) === "±Infinity"
		if math.IsNaN(x) {
			return "NaN"
		}
		if x > 0 {
			return "Infinity"
		}
		return "-Infinity"
	}
	r := new(big.Rat).SetFloat64(x)
	ten := big.NewRat(10, 1)
	scale := big.NewRat(1, 1)
	for i := 0; i < digits; i++ {
		scale.Mul(scale, ten)
	}
	t := new(big.Rat).Mul(r, scale) // n 的精确值（有理）
	num, den := t.Num(), t.Denom()
	q, m := new(big.Int).QuoRem(new(big.Int).Set(num), den, new(big.Int)) // 截断向零
	neg := t.Sign() < 0
	rem := new(big.Rat).SetFrac(new(big.Int).Abs(m), new(big.Int).Set(den))
	half := big.NewRat(1, 2)
	switch {
	case rem.Sign() == 0:
		// 恰为整数
	case neg:
		// 负数：n = floor(t+0.5)，并列取大（更接近零）→ 余数过半才向更小的整数退
		if rem.Cmp(half) > 0 {
			q.Sub(q, big.NewInt(1))
		}
	default:
		if rem.Cmp(half) >= 0 {
			q.Add(q, big.NewInt(1))
		}
	}
	abs := new(big.Int).Abs(q)
	s := abs.String()
	if digits > 0 {
		for len(s) <= digits {
			s = "0" + s
		}
		s = s[:len(s)-digits] + "." + s[len(s)-digits:]
	}
	// JS toFixed：x < 0 时结果恒带 "-"（(-0.001).toFixed(2) === "-0.00"；-0 不算 < 0）
	if neg {
		s = "-" + s
	}
	return s
}
