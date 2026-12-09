package render

// 商队层（P4.5-3c，ADR-003）：sceneCaravan.ts 的行为 1:1 —— 走动 / 歇脚 / 扎营 / 回程四段，
// 阶段一换整组重挂，位置逐帧跟（caravanSpotOf），人 / 驴每帧摆姿（摆姿表共用）。
//
// 渲染：人走村民蒙皮批（12 骨），驴走 14 骨变体，牵绳与营地是静态几何。
// 世界按时刻算好 Stage / Route / Progress 送进来，这里只负责摆与动。

import (
	"math"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// caravanMoving 走 / 停的分家：走动与回程共用一套纵队挂件（TS movingOf）。
func caravanMoving(stage sim.CaravanStage) bool {
	return stage == "walking" || stage == "returning"
}

// caravanPerson 一个商队人的运行态：拼装几何 + 站位 + 动作。
type caravanPerson struct {
	seed   int
	spot   assets.Spot
	action string // walk / idle
	figure *villagerFigure
}

// caravanDonkey 一头商队驴的运行态。
type caravanDonkey struct {
	seed    int
	spot    assets.Spot
	action  string
	grazing bool
	lying   bool
	scale   float64
	figure  *villagerFigure
	bodyY   float64 // body 关节绑定高度（摆姿的起伏基准）
	pose    donkeyPose
}

// caravanLayer 商队的场景运行态（TS createCaravanLayer 的 Go 面，先行为后渲染）。
type caravanLayer struct {
	assets *villagerAssets

	view    *world.CaravanView // 当前挂上的行程
	shape   string             // 挂着的队形："" / "rest" / "walk" / "camp"
	people  []*caravanPerson
	donkeys []*caravanDonkey
	// 位置（逐帧跟）：整体格位与朝向
	x, z, yaw float64
}

// newCaravanLayer 建一层商队（资产已装载）。
func newCaravanLayer(assets *villagerAssets) *caravanLayer {
	return &caravanLayer{assets: assets}
}

// applyCaravan 同步行程：阶段一换整组重挂，返回有没有变；位置每帧都跟（TS applyCaravan）。
// 此层只挂人 / 驴的运行态；几何批次（绳 / 营地）在渲染侧按 shape 重建。
func (c *caravanLayer) applyCaravan(view *world.CaravanView) bool {
	if view == nil {
		if c.view == nil {
			return false
		}
		c.view, c.shape = nil, ""
		c.people, c.donkeys = nil, nil
		return true
	}
	shape := "rest"
	if caravanMoving(view.Stage) {
		shape = "walk"
	} else if view.Stage == "camped" {
		shape = "camp"
	}
	sameShape := c.view != nil && c.shape == shape &&
		sameRoute(c.view.Route, view.Route)
	if !sameShape {
		c.mount(view, shape)
	}
	c.view = view
	c.place(view)
	return caravanMoving(view.Stage)
}

// sameRoute 路线对比（TS 只比引用；Go 比内容——世界每帧新建视图）。
func sameRoute(a, b []sim.TileCoord) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// mount 整组重挂：按阶段取资产侧的站位表（rest / walk / camp）。
func (c *caravanLayer) mount(view *world.CaravanView, shape string) {
	c.people, c.donkeys = nil, nil
	if shape == "camp" {
		for _, one := range c.assets.kit.Caravan.Camp.Donkeys {
			figure := c.assets.donkeys[one.Seed]
			if figure == nil {
				continue
			}
			c.donkeys = append(c.donkeys, &caravanDonkey{
				seed: one.Seed, spot: one.Spot, lying: true, scale: one.Scale,
				figure: figure,
			})
		}
		c.shape = shape
		return
	}
	state := c.assets.kit.Caravan.Rest
	if shape == "walk" {
		state = c.assets.kit.Caravan.Walk
	}
	for _, one := range state.People {
		action := "idle"
		if shape == "walk" {
			action = "walk"
		}
		figure, err := c.assets.assemble(uint32(one.Seed))
		if err != nil {
			continue // 拼不出来的人不挂（assemble 已记日志）
		}
		c.people = append(c.people, &caravanPerson{
			seed: one.Seed, spot: one.Spot, action: action, figure: figure,
		})
	}
	for _, one := range state.Donkeys {
		figure := c.assets.donkeys[one.Seed]
		if figure == nil {
			continue
		}
		action := "idle"
		if shape == "walk" {
			action = "walk"
		}
		c.donkeys = append(c.donkeys, &caravanDonkey{
			seed: one.Seed, spot: one.Spot, action: action, grazing: one.Grazing, scale: 1,
			figure: figure,
		})
	}
	c.shape = shape
}

// place 队形挂在格心：走动时整体转向跟着路线走，停着时按素材的摆位正放（TS place）。
func (c *caravanLayer) place(view *world.CaravanView) {
	if caravanMoving(view.Stage) {
		pos, yaw := sim.CaravanSpotOf(view.Route, view.Progress, view.Stage == "returning")
		c.x, c.z, c.yaw = pos.X, pos.Z, yaw
		return
	}
	pos, _ := sim.CaravanSpotOf(view.Route, 1, false)
	c.x, c.z, c.yaw = pos.X, pos.Z, 0
}

// worldSpot 站位的整组世界坐标与朝向（组位姿 × 本地站位，TS 里 group×mount 两层）。
func (c *caravanLayer) worldSpot(spot assets.Spot) (x, z, yaw float64) {
	cos, sin := math.Cos(c.yaw), math.Sin(c.yaw)
	x = c.x + spot.X*cos + spot.Z*sin
	z = c.z - spot.X*sin + spot.Z*cos
	return x, z, c.yaw + spot.Yaw
}

// step 每帧摆姿态：走路的步态 / 呼吸（TS step）。
func (c *caravanLayer) step(seconds float64) {
	for _, donkey := range c.donkeys {
		scale := donkey.scale
		if scale <= 0 {
			scale = 1
		}
		bodyY := float64(donkey.figure.bones[0].pivot[1]) * scale // 枢轴已随 scale 缩（趴驴 0.8）
		donkey.pose = donkeyPoseOf(donkey.action, donkey.grazing, donkey.lying, seconds,
			c.assets.donkeyHalter.GrazeNeckX, c.assets.donkeyHalter.GrazeHeadX, bodyY)
	}
}

// 站位局部点 → 世界（绕 y 转朝向再平移，TS worldPoint）：牵绳 / 特效对位用。
func caravanWorldPoint(spot assets.Spot, local [3]float64) [3]float64 {
	cos, sin := math.Cos(spot.Yaw), math.Sin(spot.Yaw)
	return [3]float64{
		spot.X + local[0]*cos + local[2]*sin,
		local[1],
		spot.Z - local[0]*sin + local[2]*cos,
	}
}
