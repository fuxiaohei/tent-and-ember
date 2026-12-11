package i18n

import "fmt"

// 与语种无关的读数格式（TS strings/format.ts）：数字、单位符号与补零规则不随语言变。
// 5.2 先迁启动页用得到的 clockValue；其余（signedDelta/zoomValue/triangleValue…）
// 随各自消费者在 5.3+ 落。

// ClockValue 是时钟读数，如 "11:10"；时与分都补零到两位（TS format.clockValue）。
func ClockValue(hours, minutes int) string {
	return fmt.Sprintf("%02d:%02d", hours, minutes)
}
