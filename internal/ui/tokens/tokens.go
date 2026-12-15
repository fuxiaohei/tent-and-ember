// Package tokens 是 P5.1 的设计令牌：TS src/styles/app.css（v0.4.0，3108 行）里的
// 字面值提炼成语义常量——颜色 / 字阶 / 字重 / 行高 / 间距 / 圆角 / 阴影 / 叠放层级。
// 5.2+ 的页面样式只引用这里，不散落魔数（P2 review 教训：屏幕样式表照抄进
// 常量块 + 单测逐值钉，见 tokens_test.go）。
//
// 字体：Baloo 2（latin 子集本地自托管，assets/fonts；根节点 RegisterFont 注册，
// 缺中文字符回退系统 CJK 字体——P0.5 口径）。TS 的 --font-ui 回退栈
// 'PingFang SC' 等由系统文本引擎的回落接管，不逐个登记。
//
// 数值出处都在注释里（TS 选择器 + 出现次数）；TS 升级改样式表时对照重提炼。
package tokens

import (
	"github.com/nsgo-dev/nsgo/core"
)

// —— 字体 ——

// FontUI 是默认字体（TS --font-ui）。
const FontUI = "Baloo 2"

// TextStyle 是 UI 文本样式：Baloo 2 + 行高 1.5（TS 的「font-size: 15px;
// font-weight: 600; line-height: 1」标签一族的公共部分——但行高不跟 1：
// CSS 的 line-height:1 在浏览器不裁字面（溢出可见），NSGo 的文本盒会裁——
// Baloo 2 + CJK 回退的字面 ≈ 1.2–1.4× 字号，行高 1 把纯 CJK 文本顶部削掉
// （P5.2 实测）。首版抬到 1.3 仍贴着上缘，自适应高的文本盒在实机偶发削底
// （P5.4 提示胶囊实测）——1.5 才有余量：行盒 ≥ 字面 1.4× 再富 7%。
// TS 显式 line-height:1 的单行标签在 flex 行里居中，盒子高一点看不出来。

func TextStyle(size core.Points, weight core.FontWeight, color core.Color) core.Style {
	return core.Style{
		FontFamily:         FontUI,
		FontSize:           size,
		FontWeight:         weight,
		Color:              color,
		LineHeightMultiple: 1.5,
	}
}

// —— 字阶（TS font-size 实测：15px 独大 81 处）——

const (
	SizeBody  core.Points = 15 // 正文 / 数值 / 标签（主力）
	SizeSm    core.Points = 16 // 次级正文
	SizeName  core.Points = 17 // 条目名（.home_build-item-name）/ 标语（.start_tagline）
	SizeTitle core.Points = 18 // 建造卡标题（.home_build-name）
	SizeCard  core.Points = 19 // 卡片标题（.home_villager-name / .home_tile-coord）
	SizeHead  core.Points = 20 // 弹窗 / 报表标题（.save_slot-title）
	SizeLogo  core.Points = 46 // 启动页 Logo（.start_logo-text）
)

// —— 字重（TS font-weight 实测：600 主力 36 处）——

const (
	WeightRegular   core.FontWeight = 400
	WeightMedium    core.FontWeight = 500
	WeightSemiBold  core.FontWeight = 600 // 主力
	WeightBold      core.FontWeight = 700
	WeightExtraBold core.FontWeight = 800
)

// —— 行高（TS line-height 实测：1.2 主力 18 处 / 1 11 处 / 1.3 10 处）——

const (
	LineTight   = 1   // 单行标签（配 TextStyle）
	LineSnug    = 1.2 // 正文主力
	LineEasy    = 1.25
	LineNormal  = 1.3 // 说明文字
	LineRelaxed = 1.35
	LineLoose   = 1.5
)

// —— 颜色（0xRRGGBB 语义化；调用点 core.RGB / core.RGBA）——

// 文字（TS color 实测：#3f3f46 数值 49 处 / #71717a 次要 42 处）
const (
	TextBody   uint32 = 0x333333 // body 底文字（body{color:#333333}）
	TextStrong uint32 = 0x3f3f46 // 数值 / 标题（.home_time-name/.home_time-value…）
	TextMuted  uint32 = 0x71717a // 次要文字（.home_time-clock/.home_trade-stock…）
	TextFaint  uint32 = 0xa1a1aa // 弱化文字（.home_town-cost-label…）
	TextInk    uint32 = 0x18181b // 报表数值（.home_report-value）
)

// 面板 / 描边（#d4d4d8 描边 39 处 / #e4e4e7 分隔 24 处）
const (
	Border     uint32 = 0xd4d4d8 // 面板描边（.home_time/.home_res…）
	BorderSoft uint32 = 0xe4e4e7 // 分隔线 / 禁用描边（.home_sep/.save_slot-btn:disabled）
	SepLine    uint32 = 0xececec // 地块卡条目隔线（.home_tile-sep/.home_tile-block/.home_villager-panel）
	HoverBg    uint32 = 0xf4f4f5 // 悬停底（.home_time-btn:hover）
	PageBg     uint32 = 0xeaeaea // 页面底色（:root --page-bg；画布透明浮其上）
)

// 品牌色（TS --brand-*，v0.4.8）：只管启动页 / 品牌物料；页面底色 PageBg 与
// 地图渲染色（models/kit/palette.ts）口径不变，游戏内 UI 不换装。
const (
	BrandCanvas uint32 = 0xdbd3bf // 帆布奶白
	BrandPaper  uint32 = 0xf6f5f2 // 纸面米白
	BrandGrass  uint32 = 0xcad89f // 草地浅绿
	BrandPine   uint32 = 0x526f46 // 松针绿
	BrandWood   uint32 = 0x9c704f // 木杆棕
	BrandEmber  uint32 = 0xe0894c // 篝火橙
	BrandFlag   uint32 = 0xbf563c // 三角旗红
	BrandInk    uint32 = 0x3f4a36 // 深绿墨色
	BrandGold   uint32 = 0xd1a547 // 篷彩姜黄
)

// 主行动绿（.home_modal-btn-go / .start_go / .start_card-active 一族）
const (
	Accent      uint32 = 0x44663d // 主绿（按钮边 / 底缘 3D 影）
	AccentDeep  uint32 = 0x4a7043 // 按钮渐变深
	AccentMid   uint32 = 0x5c8f56 // 按钮渐变浅
	AccentSoft  uint32 = 0x62965c
	AccentHover uint32 = 0x7caf74 // 悬停（.start_go:hover）
)

// 警示（#b91c1c 11 处：缺口 / 满仓一族）
const (
	Danger     uint32 = 0xb91c1c // 警示文字（.home_town-cost-short/.home_tile-full）
	DangerSoft uint32 = 0xfecaca // 警示气泡底（.home_bubble-shortage）
	Warn       uint32 = 0xb45309 // 提示文字（.home_photo-hint）
	WarnDeep   uint32 = 0xa16207 // 贸易文字（.home_trade）
	Gold       uint32 = 0xefb64e // 目标条经验（.home_goal-xp）
)

// Focus 是键盘焦点环（.home_time-btn:focus-visible）。
const Focus uint32 = 0x94a3b8

// FocusMuted/FocusBlue 是另两档焦点环色（TS :focus-visible outline 2px：
// .home_tool/.home_bubble 用 #a1a1aa；.home_tile-person/.home_villager-link 用 #3b82f6）。
const (
	FocusMuted uint32 = 0xa1a1aa
	FocusBlue  uint32 = 0x3b82f6
)

// FocusRing 是 :focus-visible 焦点环样式（TS `outline: 2px solid c; outline-offset: npx`
// 逐值直描）——NSGo 有原生 outline 三件（OutlineWidth/Offset/Color）；各处 offset
// 不同（0/1/2/-2）照 CSS 抄。
func FocusRing(color uint32, offset core.Points) *core.Style {
	return &core.Style{OutlineWidth: 2, OutlineOffset: offset, OutlineColor: core.RGB(color)}
}

// —— 间距（TS padding/gap 实测：gap 6 主力 21 处 / 8 20 处）——

const (
	Space2  core.Points = 2
	Space4  core.Points = 4
	Space5  core.Points = 5
	Space6  core.Points = 6 // gap 主力（.home_res-item）
	Space7  core.Points = 7
	Space8  core.Points = 8  // gap 主力（.home_time-clock）
	Space10 core.Points = 10 // 栏内距（.home_res padding 10px 14px）
	Space12 core.Points = 12 // 分隔留白（.home_sep margin 0 12px）
	Space14 core.Points = 14 // 栏内距（.home_time padding 0 14px）
	Space16 core.Points = 16 // 页面四角（.home_topleft top/left 16px）
	Space24 core.Points = 24 // 弹窗内距（.home_modal padding 24px）
)

// —— 圆角（TS border-radius 实测：12 主力 17 处 / 8 14 处 / pill 9 处）——

const (
	Radius3    core.Points = 3
	Radius4    core.Points = 4
	Radius6    core.Points = 6
	Radius8    core.Points = 8  // 按钮（.home_time-btn）
	Radius10   core.Points = 10 // 图标托（buildMarks Badge）
	Radius12   core.Points = 12 // 面板主力（.home_time/.home_res）
	Radius14   core.Points = 14
	Radius16   core.Points = 16  // 弹窗（.home_modal）
	RadiusPill core.Points = 999 // 胶囊（.home_goal-bar）
)

// —— 阴影（TS box-shadow 五种，整句照抄）——

const (
	// ShadowPanelCSS 面板浮起（3 处，.home_tile 等）。
	ShadowPanelCSS = "0 3px 10px rgba(0, 0, 0, 0.08)"
	// ShadowLiftCSS 面板高一档浮起（.home_chron 镇志面板 0 10px 24px）。
	ShadowLiftCSS = "0 10px 24px rgba(0, 0, 0, 0.08)"
	// ShadowModalCSS 弹窗（2 处，.home_modal）。
	ShadowModalCSS = "0 10px 24px rgba(0, 0, 0, 0.08)"
	// ShadowFloatCSS 浮层（1 处）。
	ShadowFloatCSS = "0 8px 20px rgba(24, 24, 27, 0.1)"
	// ShadowBtn3CSS 主按钮 3px 底缘（立体感，.home_modal-btn-go）。
	ShadowBtn3CSS = "0 3px 0 #44663d"
	// ShadowBtn1CSS 主按钮 1px 底缘（.start_go）。
	ShadowBtn1CSS = "0 1px 0 #44663d"
)

// 解析好的阴影（core.ParseBoxShadows，CSS 语法整句照抄不重写）。
var (
	ShadowPanel = mustShadows(ShadowPanelCSS)
	ShadowLift  = mustShadows(ShadowLiftCSS)
	ShadowModal = mustShadows(ShadowModalCSS)
	ShadowFloat = mustShadows(ShadowFloatCSS)
	ShadowBtn3  = mustShadows(ShadowBtn3CSS)
	ShadowBtn1  = mustShadows(ShadowBtn1CSS)
)

func mustShadows(css string) []core.BoxShadow {
	out, err := core.ParseBoxShadows(css)
	if err != nil {
		panic("tokens: 阴影 CSS 解析失败：" + css + "：" + err.Error())
	}
	return out
}

// —— 叠放层级（:root --z-*：地图标注 < 常驻栏 < 弹层 < modal < toast < loading）——

const (
	ZWorld   = 10 // 地图标注
	ZHUD     = 20 // 常驻栏（时间 / 资源）
	ZDock    = 30 // 停靠面板（建造 / 贸易）
	ZModal   = 100
	ZToast   = 110
	ZLoading = 1000
)
