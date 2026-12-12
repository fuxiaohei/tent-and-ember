package home

// avatar.go：村民头像（TS VillagerAvatar 118 行）。
//
// 一格圆角矩形里画这身行头的半身像——肤色、发型、帽子、上装，配方取
// render.VillagerSwatchOf（与场景里那个小人同一份），所以头像和人对得上。
// 名字由外层画在头像右边，头像本身对读屏隐藏（aria-hidden）。
//
// 缓存口径：头像只依赖种子——解析好的 SVG 按种子入表，卡片重建不重解析。

import (
	"fmt"
	"strings"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/render"
)

// avatarCache 每个种子一份解析好的 32×32 SVG（UI 全在 app goroutine，不加锁）。
var avatarCache = map[uint32]*core.SVG{}

// VillagerAvatar 是村民头像节点：32×32 视框，size 是边长（名片用 48、名单用 28）。
func VillagerAvatar(seed uint32, size core.Points) core.Node {
	return core.SVGView{
		SVG: avatarSVG(seed),
		Style: core.Style{
			Width:  core.Pt(size),
			Height: core.Pt(size),
		},
	}
}

// avatarSVG 是头像文档：TS VillagerAvatar 的 32×32 SVG 段逐属性照抄，
// 唯一差别是 clipPath id 固定——每份 SVG 是独立文档，id 不跨文档冲突。
func avatarSVG(seed uint32) *core.SVG {
	if svg, ok := avatarCache[seed]; ok {
		return svg
	}
	look := render.VillagerSwatchOf(seed)
	var b strings.Builder
	b.WriteString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`)
	b.WriteString(`<defs><clipPath id="c"><rect width="32" height="32" rx="9"/></clipPath></defs>`)
	b.WriteString(`<g clip-path="url(#c)">`)
	// 底布 + 上装色薄罩
	fmt.Fprintf(&b, `<rect width="32" height="32" fill="#f3ecdd"/><rect width="32" height="32" fill="%s" opacity="0.16"/>`, look.Shirt)
	// 脖子压在肩线下：先画，肩再盖住下半截
	fmt.Fprintf(&b, `<rect x="14.7" y="18.8" width="2.6" height="5" rx="1" fill="%s"/>`, look.Skin)
	// 肩线按体型横缩（TS translate(16 32) scale(girth 1) translate(-16 -32)）
	fmt.Fprintf(&b, `<g transform="translate(16 32) scale(%g 1) translate(-16 -32)">`, look.Girth)
	fmt.Fprintf(&b, `<path d="M4.6 32c0-5.2 5.2-8.6 11.4-8.6S27.4 26.8 27.4 32Z" fill="%s"/>`, look.Shirt)
	switch look.Coat {
	case "apron":
		fmt.Fprintf(&b, `<path d="M12.2 24.4h7.6l1.5 7.6H10.7z" fill="%s"/>`, look.Trim)
		fmt.Fprintf(&b, `<path d="M12.2 24.4h7.6" stroke="%s" stroke-width="1.4"/>`, look.Trim)
	case "patched":
		fmt.Fprintf(&b, `<rect x="18.2" y="25.2" width="4.4" height="3.8" rx="0.7" fill="%s" stroke="#c4ae86" stroke-width="0.45"/>`, look.Trim)
	}
	b.WriteString(`</g>`)
	// 后脑勺的头发 / 发髻 / 辫子都在脸后面
	switch look.HairKind {
	case "bun":
		fmt.Fprintf(&b, `<circle cx="16" cy="6.2" r="2.7" fill="%s"/>`, look.Hair)
	case "tail":
		fmt.Fprintf(&b, `<ellipse cx="24.3" cy="17.6" rx="2.1" ry="3.5" fill="%s"/>`, look.Hair)
	}
	// 耳朵 / 脸 / 刘海
	fmt.Fprintf(&b, `<circle cx="8.9" cy="15.6" r="1.3" fill="%s"/>`, look.Skin)
	fmt.Fprintf(&b, `<circle cx="23.1" cy="15.6" r="1.3" fill="%s"/>`, look.Skin)
	fmt.Fprintf(&b, `<circle cx="16" cy="15.4" r="6.9" fill="%s"/>`, look.Skin)
	fmt.Fprintf(&b, `<path d="M9.3 13.6c.5-3.3 3-5.7 6.7-5.7s6.2 2.4 6.7 5.7c-1.9-1.7-4-2.5-6.7-2.5s-4.8.8-6.7 2.5z" fill="%s"/>`, look.Hair)
	// 帽子（bare 不带帽，HatColor 为 nil）
	if look.HatColor != nil {
		hat := *look.HatColor
		b.WriteString(`<g>`)
		switch look.Hat {
		case "straw":
			fmt.Fprintf(&b, `<ellipse cx="16" cy="11.5" rx="10.2" ry="3" fill="%s"/>`, hat)
			fmt.Fprintf(&b, `<path d="M16 2.4 7.9 11.1h16.2z" fill="%s"/>`, hat)
			b.WriteString(`<path d="M16 2.4 13.4 11.1h5.2z" fill="#000000" opacity="0.06"/>`)
		case "wide":
			fmt.Fprintf(&b, `<ellipse cx="16" cy="11.8" rx="11" ry="2.8" fill="%s"/>`, hat)
			fmt.Fprintf(&b, `<path d="M10.4 11.8a5.6 5.6 0 0 1 11.2 0z" fill="%s"/>`, hat)
		case "bandana":
			fmt.Fprintf(&b, `<path d="M9.3 12.5a6.7 6.7 0 0 1 13.4 0z" fill="%s"/>`, hat)
			fmt.Fprintf(&b, `<circle cx="22.4" cy="6.4" r="1.7" fill="%s"/>`, hat)
			fmt.Fprintf(&b, `<path d="M23.2 7.6q1.6 1.4 0.8 3.4" fill="none" stroke="%s" stroke-width="1.3" stroke-linecap="round"/>`, hat)
		case "cap":
			fmt.Fprintf(&b, `<path d="M9.3 12.5a6.7 6.7 0 0 1 13.4 0z" fill="%s"/>`, hat)
			fmt.Fprintf(&b, `<rect x="8.4" y="12.1" width="15.2" height="2.3" rx="1.15" fill="%s"/>`, hat)
		}
		b.WriteString(`</g>`)
	}
	// 眼睛 / 腮红 / 嘴
	b.WriteString(`<circle cx="13.2" cy="15.9" r="0.8" fill="#3b3028"/><circle cx="18.8" cy="15.9" r="0.8" fill="#3b3028"/>`)
	fmt.Fprintf(&b, `<circle cx="11.4" cy="17.9" r="1.05" fill="%s" opacity="0.38"/>`, look.Blush)
	fmt.Fprintf(&b, `<circle cx="20.6" cy="17.9" r="1.05" fill="%s" opacity="0.38"/>`, look.Blush)
	b.WriteString(`<path d="M15 18.4q1 0.9 2 0" fill="none" stroke="#8a5a44" stroke-width="0.7" stroke-linecap="round"/>`)
	b.WriteString(`</g></svg>`)
	svg := core.MustParseSVG([]byte(b.String()))
	avatarCache[seed] = svg
	return svg
}
