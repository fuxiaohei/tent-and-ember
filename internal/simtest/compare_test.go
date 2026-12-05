package simtest

import (
	"strings"
	"testing"
)

func mustJSON(t *testing.T, raw string) any {
	t.Helper()
	var v any
	if err := decodeUseNumber([]byte(raw), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestCompareIntsExact(t *testing.T) {
	want := mustJSON(t, `{"a": 3, "b": 17179869184}`)
	if diffs := Compare(want, mustJSON(t, `{"a": 3, "b": 17179869184}`), nil); len(diffs) != 0 {
		t.Fatalf("同值整数应无差异: %v", diffs)
	}
	diffs := Compare(want, mustJSON(t, `{"a": 4, "b": 17179869184}`), nil)
	if len(diffs) != 1 || diffs[0].Path != "a" || diffs[0].Reason != "整数不等" {
		t.Fatalf("整数不等应报一处: %+v", diffs)
	}
	// 整数值对整数值：容差不适用（4 与 3 差 1）。
	diffs = Compare(mustJSON(t, `{"a": 3}`), mustJSON(t, `{"a": 3.0000000001}`), nil)
	if len(diffs) != 0 {
		t.Fatalf("非整数值走浮点容差应通过: %+v", diffs)
	}
}

func TestCompareFloatTolerance(t *testing.T) {
	want := mustJSON(t, `{"x": 0.5}`)
	if diffs := Compare(want, mustJSON(t, `{"x": 0.5000000001}`), nil); len(diffs) != 0 {
		t.Fatalf("1e-10 漂移应在容差内: %+v", diffs)
	}
	diffs := Compare(want, mustJSON(t, `{"x": 0.501}`), nil)
	if len(diffs) != 1 || diffs[0].Reason != "浮点超容差" {
		t.Fatalf("1e-3 漂移应超容差: %+v", diffs)
	}
	// 大数量级按相对容差。
	if diffs := Compare(mustJSON(t, `{"x": 1000000.0}`), mustJSON(t, `{"x": 1000000.00001}`), nil); len(diffs) != 0 {
		t.Fatalf("相对漂移 1e-11 应在容差内: %+v", diffs)
	}
	// 自定义容差收紧。
	diffs = Compare(want, mustJSON(t, `{"x": 0.50001}`), &CompareOptions{FloatTolerance: 1e-6})
	if len(diffs) != 1 {
		t.Fatalf("收紧容差应报差异: %+v", diffs)
	}
}

func TestCompareStructure(t *testing.T) {
	want := mustJSON(t, `{"a": {"b": [1, 2, 3]}, "s": "x", "ok": true, "n": null, "gone": 1}`)
	// 数组长度 / 多余键 / 布尔 / 字符串 / null 值不等 / 缺失键。
	got := mustJSON(t, `{"a": {"b": [1, 2], "c": 1}, "s": "y", "ok": false, "n": 5}`)
	diffs := Compare(want, got, nil)
	reasons := map[string]int{}
	for _, d := range diffs {
		reasons[d.Reason]++
	}
	for _, want := range []string{"数组长度不等", "多余键", "缺失键", "布尔不等", "字符串不等", "null 不等"} {
		if reasons[want] == 0 {
			t.Errorf("缺少差异类型 %q: %s", want, FormatDiffs(diffs))
		}
	}
}

func TestCompareNestedPaths(t *testing.T) {
	diffs := Compare(
		mustJSON(t, `{"tiles": [{"wood": 5}, {"wood": 7}]}`),
		mustJSON(t, `{"tiles": [{"wood": 5}, {"wood": 8}]}`),
		nil)
	if len(diffs) != 1 || diffs[0].Path != "tiles[1].wood" {
		t.Fatalf("路径定位不对: %+v", diffs)
	}
	if msg := FormatDiffs(diffs); !strings.Contains(msg, "tiles[1].wood") {
		t.Fatalf("报告不可读: %s", msg)
	}
}

func TestCompareStructShapes(t *testing.T) {
	type res struct {
		Wood int     `json:"wood"`
		Rate float64 `json:"rate"`
	}
	diffs := Compare(res{Wood: 5, Rate: 0.5}, map[string]any{"wood": mustJSON(t, "5"), "rate": mustJSON(t, "0.5000000001")}, nil)
	if len(diffs) != 0 {
		t.Fatalf("结构体应与 JSON 形状同规则比较: %s", FormatDiffs(diffs))
	}
	diffs = Compare(res{Wood: 5}, map[string]any{"wood": mustJSON(t, "6"), "rate": mustJSON(t, "0")}, nil)
	if len(diffs) != 1 || diffs[0].Reason != "整数不等" {
		t.Fatalf("结构体整数不等应报一处差异: %s", FormatDiffs(diffs))
	}
}

func TestHashState(t *testing.T) {
	a := mustJSON(t, `{"b": 1, "a": [1.5, "x"], "n": 3}`)
	b := mustJSON(t, `{"n": 3, "a": [1.5, "x"], "b": 1}`) // 键序不同
	h1, err := HashState(a)
	if err != nil {
		t.Fatal(err)
	}
	h2, err := HashState(b)
	if err != nil {
		t.Fatal(err)
	}
	if h1 != h2 {
		t.Fatalf("键序不同不应影响哈希: %s vs %s", h1, h2)
	}
	h3, _ := HashState(mustJSON(t, `{"b": 2, "a": [1.5, "x"], "n": 3}`))
	if h1 == h3 {
		t.Fatal("内容不同哈希应不同")
	}
	// json.Number 的 3 与 3.0 归一后应同哈希。
	h4, _ := HashState(map[string]any{"n": mustJSON(t, "3.0")})
	h5, _ := HashState(map[string]any{"n": mustJSON(t, "3")})
	if h4 != h5 {
		t.Fatalf("3.0 与 3 归一后应同哈希: %s vs %s", h4, h5)
	}
}
