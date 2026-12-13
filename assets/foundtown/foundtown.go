// Package foundtown 是建镇纪念图组（TS public/images/found-town/ 10 张 webp，
// 报告面板随机抽一张）。照 assets/fonts 惯例 go:embed 暴露字节；照片级位图
// 照 TS 格式原样拷贝，不重烘。
package foundtown

import (
	"embed"
	"math/rand"
)

//go:embed *.webp
var fs embed.FS

// Names 是图名（保序，TS FOUND_TOWN_IMAGES 同序）。
var Names = []string{
	"01-day-town", "02-dawn-lake", "03-bright-day", "04-dusk-fire", "05-growth-panorama",
	"06-great-tent-day", "07-great-tent-dusk", "08-great-tent-relit",
	"09-great-tent-day-toned", "10-bright-day-toned",
}

// Pick 随机抽一张的字节（TS pickFoundTownImage）。
func Pick() []byte {
	name := Names[rand.Intn(len(Names))]
	data, err := fs.ReadFile(name + ".webp")
	if err != nil {
		return nil
	}
	return data
}

// PickIndex 随机抽一张的序号（纪念图存索引用）。
func PickIndex() int { return rand.Intn(len(Names)) }

// Bytes 是第 i 张的字节；越界 / 找不到是 nil（调用方走占位）。
func Bytes(i int) []byte {
	if i < 0 || i >= len(Names) {
		return nil
	}
	data, err := fs.ReadFile(Names[i] + ".webp")
	if err != nil {
		return nil
	}
	return data
}
