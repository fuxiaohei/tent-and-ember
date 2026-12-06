package sim

import "testing"

// jscompat 共享原语的 JS 语义回归（非 TS 测试镜像）：toFixed/jsRound/u32/imul/插入序容器。

func TestJSFixedSanity(t *testing.T) {
	cases := []struct {
		x    float64
		d    int
		want string
	}{
		{1.125, 2, "1.13"}, {1.135, 2, "1.14"}, {1.005, 2, "1.00"},
		{999.999, 2, "1000.00"}, {0.005, 2, "0.01"}, {2.5, 0, "3"},
		{-2.5, 0, "-2"}, {-2.7, 0, "-3"}, {123.456, 1, "123.5"}, {5, 2, "5.00"},
		// x < 0 恒带 "-"（JS toFixed 规范）；-0 不算 < 0，不带号
		{-0.001, 2, "-0.00"}, {-0.0001, 0, "-0"}, {0, 2, "0.00"},
	}
	for _, c := range cases {
		if got := jsFixed(c.x, c.d); got != c.want {
			t.Fatalf("jsFixed(%v,%d)=%s ≠ %s", c.x, c.d, got, c.want)
		}
	}
}

// TestJSRound 钉 jsRound 的半数向 +∞（math.Round 半离零，2.5/-1.5 两值即区分）。
func TestJSRound(t *testing.T) {
	cases := []struct {
		x    float64
		want float64
	}{
		{0.5, 1}, {1.5, 2}, {2.5, 3}, // Go math.Round(2.5)=2 ✗
		{0.4, 0}, {2.4999, 2},
		{-0.5, 0}, {-1.5, -1}, // Go math.Round(-1.5)=-2 ✗
		{-1.6, -2}, {-2.5, -2},
	}
	for _, c := range cases {
		if got := jsRound(c.x); got != c.want {
			t.Fatalf("jsRound(%v)=%v ≠ %v", c.x, got, c.want)
		}
	}
}

// TestU32AndImul 钉 ToInt32 位模式与 32 位环绕乘/加。
func TestU32AndImul(t *testing.T) {
	if got := u32(-1); got != 4294967295 {
		t.Errorf("u32(-1)=%d ≠ 4294967295", got)
	}
	if got := u32(1 << 32); got != 0 {
		t.Errorf("u32(2^32)=%d ≠ 0", got)
	}
	if got := u32(1<<32 + 5); got != 5 {
		t.Errorf("u32(2^32+5)=%d ≠ 5", got)
	}
	if got := imul(4294967295, 2); got != 4294967294 {
		t.Errorf("imul(0xffffffff,2)=%d ≠ 4294967294", got)
	}
	if got := u32sum(4294967295, 1); got != 0 {
		t.Errorf("u32sum(0xffffffff,1)=%d ≠ 0", got)
	}
}

// TestOrdContainersOrdering 钉 JS Set/Map 插入序语义：删后重加排尾、已存在键 set 不换位。
func TestOrdContainersOrdering(t *testing.T) {
	s := newOrdSet()
	s.add(1)
	s.add(2)
	s.add(3)
	s.delete(2)
	s.add(2)
	if got, want := s.iter(), []int32{1, 3, 2}; !equalInt32s(got, want) {
		t.Errorf("ordSet 删后重加序 = %v ≠ %v", got, want)
	}
	m := newOrdMap[int]()
	m.set(10, 1)
	m.set(20, 2)
	m.set(10, 3)
	if got, want := m.iterKeys(), []int32{10, 20}; !equalInt32s(got, want) {
		t.Errorf("ordMap 已有键 set 不换位 = %v ≠ %v", got, want)
	}
}

func equalInt32s(a, b []int32) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
