package sim

// buildmotion.go（TS core/buildMotion 1:1，P9.2）：施工动画的时间轴——
// 一根骨在施工进度（0~1，拆场段越过 1）上怎么进场、什么时候退场。
//
// 只算姿态（可见性、抬升、缩放、倾斜、揭开线），不碰渲染——骨的数据
// （BuildBone）在导出的骨架表里，按姿态摆件是渲染层（internal/render）的事。
//
// 动作口径（对齐真实施工）：立杆插桩是长起来、料与帽是落下来放到地上、
// 旗是升上去、点火是窜起来、帆布是铺开再沿高度扫上去——
// 落下的都带落地回弹，长条的件落地前还带着倾角、落定时摆正。
// 建完停一拍，然后按进场**倒序**逐件退场（拆场），拆完正好接下一轮放线。

import "math"

// BuildEnterKind 是进场动作：grow 从地面长起来 / fall 落下来放到地上 / lift 从地面升上去 /
// pop 缩放弹出 / unfurl 铺开再撑起来。
type BuildEnterKind string

const (
	BuildEnterGrow   BuildEnterKind = "grow"
	BuildEnterFall   BuildEnterKind = "fall"
	BuildEnterLift   BuildEnterKind = "lift"
	BuildEnterPop    BuildEnterKind = "pop"
	BuildEnterUnfurl BuildEnterKind = "unfurl"
)

// BuildEnter 是一根骨的进场：时间窗都在施工进度轴（0~1）上（TS BuildEnter）。
type BuildEnter struct {
	Kind BuildEnterKind `json:"kind"`
	// At 起步时刻。
	At float64 `json:"at"`
	// Span 进场时长。
	Span float64 `json:"span"`
	// Until 退场时刻：被换掉 / 被拆走的件在这之后不画（拆场段的窗在 1 之后）。nil = 不退场。
	Until *float64 `json:"until,omitempty"`
	// Drop 落下的起点高度（世界单位）：fall 用，缺省 FALL_HEIGHT。
	Drop *float64 `json:"drop,omitempty"`
	// Tilt 落下时的倾角（弧度）：落地前歪着、落定时摆正——长条的件才给。
	Tilt *float64 `json:"tilt,omitempty"`
	// Settle 落地回弹的幅度（0~1，缺省 1）：0 是落地即停不回弹——轻的装饰件用。
	Settle *float64 `json:"settle,omitempty"`
	// From 进场锚点（格心坐标）：铺开从哪儿起、弹出绕哪儿缩；没给就是件自己的中心。
	From *struct {
		X float64 `json:"x"`
		Z float64 `json:"z"`
	} `json:"from,omitempty"`
	// Reveal 被同一条上升的揭开线裁："below" 线下才画（帆布）、"above" 线上才画（骨架）。
	// nil = 不裁。线的高度由 unfurl 骨的 reveal 推进。
	Reveal *string `json:"reveal,omitempty"`
}

// BonePose 是一根骨在某一进度上的姿态（TS BonePose）。
type BonePose struct {
	// Visible 窗前与退场后不可见。
	Visible bool
	// Lift 落 / 升的高度差（地面长起与弹出是 0）。
	Lift float64
	// Scale 三向缩放（铺开用）。
	Scale float64
	// ScaleY 竖向缩放（地面长起与落地回弹用）。
	ScaleY float64
	// Tilt 落下的倾角（弧度，绕锚点）：落地时归零。
	Tilt float64
	// Reveal 揭开线的高度（0 地面 ~ 1 件顶）：unfurl 推进它，其余动作不裁。
	Reveal float64
}

// 落下的起点高度（世界单位）。
const fallHeight = 0.55

// 升起的起点深度（世界单位）：升旗从杆腰起步。
const liftHeight = 0.34

// 下落段占进场窗的比例：剩下的时间留给落地回弹。
const fallPortion = 0.62

// 落地回弹的第一下压多扁。
const settleSquash = 0.16

// 铺开的布压在多高（揭开线的 0~1 分数）：铺完从这里开始往上扫。
const flatReveal = 0.08

// 铺开占进场窗的前四成半，其余时间是往上扫。
const spreadPortion = 0.45

// BuildSettled 是落定姿态（TS SETTLED）。
var BuildSettled = BonePose{Visible: true, Lift: 0, Scale: 1, ScaleY: 1, Tilt: 0, Reveal: 1}

// 落定：前快后慢。
func easeOut(u float64) float64 { return 1 - math.Pow(1-u, 3) }

// 下落：越掉越快。
func easeIn(u float64) float64 { return u * u }

// 弹出：落定前冲过头一点再收回来。
func easeBack(u float64) float64 {
	c1 := 1.2
	return 1 + (c1+1)*math.Pow(u-1, 3) + c1*math.Pow(u-1, 2)
}

// BonePoseAt 施工进度 0~1 转一根骨的姿态：窗前与退场后不可见，窗内按动作插值，窗后落定（TS bonePoseAt）。
func BonePoseAt(enter BuildEnter, progress float64) BonePose {
	started := progress >= enter.At
	u := 0.0
	if started {
		if enter.Span > 0 {
			u = math.Min(1, (progress-enter.At)/enter.Span)
		} else {
			u = 1
		}
	}
	// 揭开线只往前走：退场不把线放回去（布拆了，骨架也不重新露出来）
	reveal := 0.0
	if enter.Kind == BuildEnterUnfurl && started && u < 1 {
		if u < spreadPortion {
			reveal = flatReveal
		} else {
			reveal = flatReveal + (1-flatReveal)*easeOut((u-spreadPortion)/(1-spreadPortion))
		}
	} else if started {
		reveal = 1
	}
	if !started || (enter.Until != nil && progress >= *enter.Until) {
		return BonePose{Visible: false, Lift: 0, Scale: 1, ScaleY: 1, Tilt: 0, Reveal: reveal}
	}
	if u >= 1 {
		return BuildSettled
	}
	switch enter.Kind {
	case BuildEnterGrow:
		return BonePose{Visible: true, Lift: 0, Scale: 1, ScaleY: easeOut(u), Tilt: 0, Reveal: reveal}
	case BuildEnterFall:
		height := fallHeight
		if enter.Drop != nil {
			height = *enter.Drop
		}
		if u < fallPortion {
			// 越掉越快：从起点高度落到地上，落下的途中倾角慢慢摆正
			v := u / fallPortion
			lift := height * (1 - easeIn(v))
			tilt := 0.0
			if enter.Tilt != nil {
				tilt = *enter.Tilt
			}
			return BonePose{Visible: true, Lift: lift, Scale: 1, ScaleY: 1, Tilt: tilt * (lift / height), Reveal: reveal}
		}
		// 落地回弹：压扁 → 弹起一点 → 落定；settle 调回弹幅度，轻件调小就柔落不弹
		v := (u - fallPortion) / (1 - fallPortion)
		settle := 1.0
		if enter.Settle != nil {
			settle = *enter.Settle
		}
		squash := settle * settleSquash * math.Pow(1-v, 2) * math.Cos(v*3*math.Pi)
		return BonePose{Visible: true, Lift: 0, Scale: 1, ScaleY: 1 - squash, Tilt: 0, Reveal: reveal}
	case BuildEnterLift:
		return BonePose{Visible: true, Lift: -(1 - easeOut(u)) * liftHeight, Scale: 1, ScaleY: 1, Tilt: 0, Reveal: reveal}
	case BuildEnterPop:
		scale := easeBack(u)
		return BonePose{Visible: true, Lift: 0, Scale: scale, ScaleY: scale, Tilt: 0, Reveal: reveal}
	case BuildEnterUnfurl:
		// 先铺：摊开的布从锚点往外铺，揭开线压在最低处；再撑：线往上扫，布沿骨架揭开
		if u < spreadPortion {
			return BonePose{Visible: true, Lift: 0, Scale: easeOut(u / spreadPortion), ScaleY: 1, Tilt: 0, Reveal: reveal}
		}
		return BonePose{Visible: true, Lift: 0, Scale: 1, ScaleY: 1, Tilt: 0, Reveal: reveal}
	}
	return BuildSettled
}

// 施工动画一轮的节奏：建 5.5 秒、停 2.5 秒、再拆 0.75 秒。
const (
	buildSeconds = 5.5
	holdSeconds  = 2.5
	tearSeconds  = 0.75
)

// TearDown 是拆场段在进度轴上的宽度：拆场进度按建造的速率越过 1（TS TEAR_DOWN）。
const TearDown = tearSeconds / buildSeconds

// BuildProgressOf 走过的现实秒转施工进度：建 0~1、停在 1、拆场越过 1，一轮之后从头再来（TS buildProgressOf）。
func BuildProgressOf(elapsedSeconds float64) float64 {
	t := math.Mod(elapsedSeconds, buildSeconds+holdSeconds+tearSeconds)
	if t <= buildSeconds {
		return math.Min(1, t/buildSeconds)
	}
	if t <= buildSeconds+holdSeconds {
		return 1
	}
	return 1 + (t-buildSeconds-holdSeconds)/buildSeconds
}

// Shifted 给错帧排队的骨：在基准时间窗上往后挪 offset（TS shifted）。
func Shifted(enter BuildEnter, offset float64) BuildEnter {
	if offset == 0 {
		return enter
	}
	enter.At += offset
	return enter
}
