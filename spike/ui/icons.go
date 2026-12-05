package main

// tiny-town icons.tsx 的图标 SVG 字符串（24×24 线性，currentColor 描边）。
// 迁移方案：733 行 inline SVG 按此形式转成字符串，core.ParseSVG + DrawSVGIn 渲染。

import "github.com/nsgo-dev/nsgo/core"

// panSVG 是 IconPan（平移：四向箭头）。
const panSVG = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
<polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/>
<polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/>
<line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/>
</svg>`

// woodSVG 是资源图标（木头）：浅填充 + 深描边，同 tiny-town 的资源图标风格。
const woodSVG = `<svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
<rect x="3" y="8" width="18" height="8" rx="2" fill="#d8b98c" stroke="#8a6a45"/>
<line x1="7" y1="8" x2="7" y2="16"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="17" y1="8" x2="17" y2="16"/>
</svg>`

// mustSVG 解析 SVG 字符串（启动时一次）。
func mustSVG(s string) *core.SVG {
	svg, err := core.ParseSVG([]byte(s))
	if err != nil {
		panic(err)
	}
	return svg
}
