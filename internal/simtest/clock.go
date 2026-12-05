package simtest

import (
	"sync"
	"time"
)

// Clock 是被测代码的确定性时间源（代替 time.Now）：同一测试里所有读数只由
// 测试推进，保证重复运行完全一致。
type Clock interface {
	Now() time.Time
}

// FakeClock 是手动推进的时钟。零值不可用，用 NewFakeClock。
type FakeClock struct {
	mu  sync.Mutex
	now time.Time
}

// NewFakeClock 返回停在 start 的假时钟。
func NewFakeClock(start time.Time) *FakeClock {
	return &FakeClock{now: start}
}

// Now 实现 Clock。
func (c *FakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

// Advance 把时钟推进 d。
func (c *FakeClock) Advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}

// Set 把时钟拨到 t。
func (c *FakeClock) Set(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = t
}

// Stepper 是固定步长的确定性步进时钟：每次 Advance 恰好 +dt，
// 与墙钟完全脱钩，同一步序列必得同一时间线（golden 重放用）。
type Stepper struct {
	mu  sync.Mutex
	dt  time.Duration
	now time.Time
}

// NewStepper 返回从 start 起、步长 dt 的步进时钟（dt 必须 > 0）。
func NewStepper(start time.Time, dt time.Duration) *Stepper {
	if dt <= 0 {
		panic("simtest: Stepper 的步长必须为正")
	}
	return &Stepper{dt: dt, now: start}
}

// Now 实现 Clock。
func (s *Stepper) Now() time.Time {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.now
}

// Advance 走一个固定步。
func (s *Stepper) Advance() {
	s.AdvanceN(1)
}

// AdvanceN 走 n 个固定步（n < 0 视为 0）。
func (s *Stepper) AdvanceN(n int) {
	if n < 0 {
		n = 0
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.now = s.now.Add(time.Duration(n) * s.dt)
}

// Step 返回单步时长。
func (s *Stepper) Step() time.Duration {
	return s.dt
}
