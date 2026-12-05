package sim

import "math"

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

// u32Add 处理带大常量的 JS 加法（mixSeed 的 value + 0x9e3779b9 等）：
// double 精确加法后按 ToInt32 取位模式（截低 32 位）。
func u32Add(a, b int64) uint32 { return uint32(a + b) }

// jsRound 是 Math.round：半数向 +∞（-0.5 → -0，Go 的 math.Round 会得 -1）。
func jsRound(x float64) float64 { return math.Floor(x + 0.5) }

// —— 插入序集合（JS Set 语义：迭代按插入序，delete 后 re-add 排到尾部） ——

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
