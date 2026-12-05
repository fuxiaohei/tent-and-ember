// Package fonts 是资产源的字体目录：go:embed 把字体字节暴露给应用（P3 起经 resources/ 打包）。
package fonts

import _ "embed"

// Baloo2 是 Baloo 2 可变字体（OFL，Google Fonts；400–800 字重）。
// tiny-town 的 public/fonts/baloo2-latin.woff2 是 woff2，NSGo 的 RegisterFont
// 只收 TrueType/OpenType，故这里用 TTF 源（P3 烘焙时统一转码）。
//
//go:embed Baloo2.ttf
var Baloo2 []byte
