package simtest

import (
	"encoding/json"
	"fmt"
	"hash/fnv"
	"math"
	"sort"
	"strconv"
	"strings"
)

// DefaultFloatTolerance 是计划 §P2 的浮点容差。
const DefaultFloatTolerance = 1e-6

// CompareOptions 控制快照比较；零值等价于默认（容差 1e-6）。
type CompareOptions struct {
	// FloatTolerance 浮点容差：|a-b| ≤ tol × max(1, |a|, |b|)。零值用 DefaultFloatTolerance。
	FloatTolerance float64
}

// Diff 是一处不一致：Path 为 JSON 路径（a.b[2].c）。
type Diff struct {
	Path   string
	Want   string
	Got    string
	Reason string
}

// Compare 深比较两个 JSON 形状的值（map[string]any / []any / json.Number /
// string / bool / nil，或任意可 JSON 编码的结构体——比较前统一归一为 JSON 形状）。
// 规则见包文档：整数/枚举完全相等，浮点容差 1e-6，键集合与数组长度完全一致。
func Compare(want, got any, opts *CompareOptions) []Diff {
	tol := DefaultFloatTolerance
	if opts != nil && opts.FloatTolerance > 0 {
		tol = opts.FloatTolerance
	}
	// 归一：结构体/非基本形状经 JSON 往返变成 map/slice/标量，两侧同规则。
	if w, err := marshalToAny(want); err == nil {
		if g, err := marshalToAny(got); err == nil {
			want, got = w, g
		}
	}
	var diffs []Diff
	compareWalk("", want, got, tol, &diffs)
	return diffs
}

// CompareJSON 解析两段 JSON（数字保留 json.Number）后比较。
func CompareJSON(want, got []byte, opts *CompareOptions) ([]Diff, error) {
	var w, g any
	if err := decodeUseNumber(want, &w); err != nil {
		return nil, fmt.Errorf("simtest: 解析 want: %w", err)
	}
	if err := decodeUseNumber(got, &g); err != nil {
		return nil, fmt.Errorf("simtest: 解析 got: %w", err)
	}
	return Compare(w, g, opts), nil
}

// EqualState 是 Compare 无差异的简写。
func EqualState(want, got any, opts *CompareOptions) bool {
	return len(Compare(want, got, opts)) == 0
}

// FormatDiffs 把差异排成可读报告（超过 50 条截断）。
func FormatDiffs(diffs []Diff) string {
	if len(diffs) == 0 {
		return "无差异"
	}
	const cap = 50
	var b strings.Builder
	for i, d := range diffs {
		if i == cap {
			fmt.Fprintf(&b, "…… 共 %d 处差异（截断）\n", len(diffs))
			break
		}
		fmt.Fprintf(&b, "%s: want=%s got=%s（%s）\n", d.Path, d.Want, d.Got, d.Reason)
	}
	return b.String()
}

// HashState 对状态取稳定的 FNV-1a 64 哈希（十六进制）：数字先归一
// （整数收成十进制、浮点收成最短往返表示）再按 json.Marshal 的键序编码。
// 用于 30 游戏日长跑的一致性断言（P2.4）；跨语言比对请用 Compare，不靠此哈希。
func HashState(state any) (string, error) {
	norm, err := normalizeNumbers(state)
	if err != nil {
		return "", err
	}
	data, err := json.Marshal(norm) // map 键按字典序，输出确定
	if err != nil {
		return "", fmt.Errorf("simtest: 状态编码失败: %w", err)
	}
	h := fnv.New64a()
	h.Write(data)
	return strconv.FormatUint(h.Sum64(), 16), nil
}

func compareWalk(path string, want, got any, tol float64, diffs *[]Diff) {
	if isNumber(want) && isNumber(got) {
		compareNumber(path, want, got, tol, diffs)
		return
	}
	switch w := want.(type) {
	case map[string]any:
		g, ok := got.(map[string]any)
		if !ok {
			*diffs = append(*diffs, Diff{path, fmt.Sprintf("%v", want), fmt.Sprintf("%v", got), "类型不同"})
			return
		}
		keys := make([]string, 0, len(w)+len(g))
		for k := range w {
			keys = append(keys, k)
		}
		for k := range g {
			if _, ok := w[k]; !ok {
				keys = append(keys, k)
			}
		}
		sort.Strings(keys)
		for _, k := range keys {
			p := joinPath(path, k)
			wv, wok := w[k]
			gv, gok := g[k]
			switch {
			case !wok:
				*diffs = append(*diffs, Diff{p, "<缺失>", fmt.Sprintf("%v", gv), "多余键"})
			case !gok:
				*diffs = append(*diffs, Diff{p, fmt.Sprintf("%v", wv), "<缺失>", "缺失键"})
			default:
				compareWalk(p, wv, gv, tol, diffs)
			}
		}
	case []any:
		g, ok := got.([]any)
		if !ok {
			*diffs = append(*diffs, Diff{path, fmt.Sprintf("%v", want), fmt.Sprintf("%v", got), "类型不同"})
			return
		}
		if len(w) != len(g) {
			*diffs = append(*diffs, Diff{path, fmt.Sprintf("len=%d", len(w)), fmt.Sprintf("len=%d", len(g)), "数组长度不等"})
			return
		}
		for i := range w {
			compareWalk(fmt.Sprintf("%s[%d]", path, i), w[i], g[i], tol, diffs)
		}
	case string:
		g, ok := got.(string)
		if !ok || w != g {
			*diffs = append(*diffs, Diff{path, fmt.Sprintf("%v", want), fmt.Sprintf("%v", got), "字符串不等"})
		}
	case bool:
		g, ok := got.(bool)
		if !ok || w != g {
			*diffs = append(*diffs, Diff{path, fmt.Sprintf("%v", want), fmt.Sprintf("%v", got), "布尔不等"})
		}
	case nil:
		if got != nil {
			*diffs = append(*diffs, Diff{path, "null", fmt.Sprintf("%v", got), "null 不等"})
		}
	default:
		// 标量对非标量：类型不同直接记差异。⚠ 别经 marshalToAny 递归——
		// 数字回转成还是数字，与非标量配对会 compareWalk↔marshalToAny 打转栈溢出（⑩ 实证）。
		if isScalarJSON(want) || isScalarJSON(got) {
			*diffs = append(*diffs, Diff{path, fmt.Sprintf("%v", want), fmt.Sprintf("%v", got), "类型不同"})
			return
		}
		// 结构体等非 map/切片形状：编码成 JSON 再递归（保证与手写快照同规则）。
		wj, werr := marshalToAny(want)
		gj, gerr := marshalToAny(got)
		if werr != nil || gerr != nil {
			*diffs = append(*diffs, Diff{path, fmt.Sprintf("%v", want), fmt.Sprintf("%v", got), "类型不同"})
			return
		}
		compareWalk(path, wj, gj, tol, diffs)
	}
}

// compareNumber：两边都是整数值 → 必须严格相等；否则浮点容差比较。
func compareNumber(path string, want, got any, tol float64, diffs *[]Diff) {
	w, wok := numVal(want)
	g, gok := numVal(got)
	if !wok || !gok {
		*diffs = append(*diffs, Diff{path, fmt.Sprintf("%v", want), fmt.Sprintf("%v", got), "类型不同"})
		return
	}
	if w.isInt && g.isInt {
		if w.i != g.i {
			*diffs = append(*diffs, Diff{path, formatNum(w), formatNum(g), "整数不等"})
		}
		return
	}
	scale := math.Max(1, math.Max(math.Abs(w.f), math.Abs(g.f)))
	if math.Abs(w.f-g.f) > tol*scale {
		*diffs = append(*diffs, Diff{path, formatNum(w), formatNum(g), "浮点超容差"})
	}
}

type num struct {
	isInt bool
	i     int64
	f     float64
}

func isNumber(v any) bool {
	switch v.(type) {
	case json.Number, float64, float32, int, int32, int64, uint, uint32, uint64:
		return true
	}
	return false
}

func numVal(v any) (num, bool) {
	switch x := v.(type) {
	case json.Number:
		if i, err := x.Int64(); err == nil {
			return num{isInt: true, i: i, f: float64(i)}, true
		}
		f, err := x.Float64()
		if err != nil {
			return num{}, false
		}
		return num{f: f}, true
	case float64:
		return num{isInt: isIntegral(x), i: int64(x), f: x}, true
	case float32:
		f := float64(x)
		return num{isInt: isIntegral(f), i: int64(f), f: f}, true
	case int:
		return num{isInt: true, i: int64(x), f: float64(x)}, true
	case int32:
		return num{isInt: true, i: int64(x), f: float64(x)}, true
	case int64:
		return num{isInt: true, i: x, f: float64(x)}, true
	case uint:
		return num{isInt: true, i: int64(x), f: float64(x)}, true
	case uint32:
		return num{isInt: true, i: int64(x), f: float64(x)}, true
	case uint64:
		if x > math.MaxInt64 {
			// 超出 int64 的无符号值按浮点路径比较，避免收窄溢出。
			return num{f: float64(x)}, true
		}
		return num{isInt: true, i: int64(x), f: float64(x)}, true
	default:
		return num{}, false
	}
}

func isIntegral(f float64) bool {
	return !math.IsNaN(f) && !math.IsInf(f, 0) && f == math.Trunc(f) && math.Abs(f) < 1<<53
}

func formatNum(n num) string {
	if n.isInt {
		return strconv.FormatInt(n.i, 10)
	}
	return strconv.FormatFloat(n.f, 'g', -1, 64)
}

func joinPath(path, key string) string {
	if path == "" {
		return key
	}
	return path + "." + key
}

// normalizeNumbers 把 json.Number 归一成 int64 / float64，供 HashState 稳定编码。
func normalizeNumbers(v any) (any, error) {
	switch x := v.(type) {
	case json.Number:
		n, ok := numVal(x)
		if !ok {
			return nil, fmt.Errorf("simtest: 无法解析数字 %q", x)
		}
		if n.isInt {
			return n.i, nil
		}
		return n.f, nil
	case map[string]any:
		out := make(map[string]any, len(x))
		for k, item := range x {
			nv, err := normalizeNumbers(item)
			if err != nil {
				return nil, err
			}
			out[k] = nv
		}
		return out, nil
	case []any:
		out := make([]any, len(x))
		for i, item := range x {
			nv, err := normalizeNumbers(item)
			if err != nil {
				return nil, err
			}
			out[i] = nv
		}
		return out, nil
	default:
		// 结构体等：走 JSON 往返统一形状。
		if _, ok := v.(string); ok {
			return x, nil
		}
		if _, ok := v.(bool); ok {
			return x, nil
		}
		if v == nil {
			return nil, nil
		}
		return marshalToAny(v)
	}
}

// isScalarJSON 是标量（数字 / 字符串 / 布尔 / nil / json.Number）：与结构体形状对不上时只记差异。
func isScalarJSON(v any) bool {
	switch v.(type) {
	case map[string]any, []any:
		return false
	case nil:
		return true
	default:
		return true
	}
}

// marshalToAny 把任意值经 JSON 编码/解码成 map/slice/标量 形状（数字为 json.Number）。
func marshalToAny(v any) (any, error) {
	data, err := json.Marshal(v)
	if err != nil {
		return nil, err
	}
	var out any
	if err := decodeUseNumber(data, &out); err != nil {
		return nil, err
	}
	return out, nil
}
