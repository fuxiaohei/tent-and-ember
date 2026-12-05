package ecs

import "testing"

func TestClockValidation(t *testing.T) {
	for _, rate := range []int{0, -1, -60} {
		if _, err := NewClock(rate); err == nil {
			t.Fatalf("rate=%d 应报错（TS throw）", rate)
		}
	}
}

func TestClockAdvance(t *testing.T) {
	c, err := NewClock(2) // 每秒 2 步：单步 0.5s
	if err != nil {
		t.Fatal(err)
	}
	if steps := c.Advance(1.0); steps != 2 {
		t.Fatalf("1s 应跑 2 步，得到 %d", steps)
	}
	if steps := c.Advance(0.25); steps != 0 {
		t.Fatalf("0.25s 不足一步应 0 步，得到 %d", steps)
	}
	if steps := c.Advance(0.25); steps != 1 {
		t.Fatalf("补齐一步应 1 步，得到 %d", steps)
	}
	if steps := c.Advance(-1); steps != 0 {
		t.Fatalf("负 delta 应 0 步，得到 %d", steps)
	}
	if steps := c.Advance(0); steps != 0 {
		t.Fatalf("零 delta 应 0 步，得到 %d", steps)
	}

	// 防御性限幅：单次最多 rate*5 = 10 步，触顶丢弃累积。
	if steps := c.Advance(1000); steps != 10 {
		t.Fatalf("限幅应 10 步，得到 %d", steps)
	}
	if steps := c.Advance(0.1); steps != 0 {
		t.Fatalf("触顶后累积应清零，得到 %d", steps)
	}

	c.Advance(0.75) // 累积 0.75s = 1 步余 0.25
	c.Reset()
	if steps := c.Advance(0.25); steps != 0 {
		t.Fatalf("Reset 后累积应清零，得到 %d", steps)
	}
}
