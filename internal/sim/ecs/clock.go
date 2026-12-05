package ecs

import (
	"errors"
	"math"
)

// FixedClock 是固定步长时钟（TS clock.ts 1:1）：渲染帧率变化不影响模拟步数。
type FixedClock struct {
	// HZ 是每秒固定步数。
	HZ int
	// StepSeconds 是单步秒数。
	StepSeconds float64
	accumulator float64
}

// NewClock 创建固定步长时钟（rate 必须为正整数，等价 TS Clock.hz 的校验）。
func NewClock(rate int) (*FixedClock, error) {
	if rate <= 0 {
		return nil, errors.New("NewClock 需要一个正整数：每秒的固定步数")
	}
	return &FixedClock{HZ: rate, StepSeconds: 1 / float64(rate)}, nil
}

// Advance 传入真实经过的秒数，返回本次应跑的固定步数。
// 非有限或非正的 delta 返回 0；单次最多补 rate*5 步（防切回标签页一次补千帧），
// 触顶时丢弃累积时间——与 TS 一致。
func (c *FixedClock) Advance(deltaSeconds float64) int {
	if math.IsNaN(deltaSeconds) || math.IsInf(deltaSeconds, 0) || deltaSeconds <= 0 {
		return 0
	}
	c.accumulator += deltaSeconds
	steps := 0
	maxSteps := c.HZ * 5
	for c.accumulator >= c.StepSeconds && steps < maxSteps {
		c.accumulator -= c.StepSeconds
		steps++
	}
	if steps == maxSteps {
		c.accumulator = 0
	}
	return steps
}

// Reset 丢弃累积的不足一步的时间。
func (c *FixedClock) Reset() { c.accumulator = 0 }
