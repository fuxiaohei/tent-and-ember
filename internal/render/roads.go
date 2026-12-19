package render

// roads.go：土路批次（P4.3）——TS models/nature/roadModel.ts 的移植。
//
// 每段的落点从格心偏一点，每片泥痕再各自错开、转一点角度 —— 一条路就自己弯起来，
// 不沿格心拉直线。穿过院子时泥痕收在院子外；几条路碰头的格子中间只铺一块泥，
// 各条路停在它边上。所有偏移只由格子与地图种子决定，重画不会换样子。
// 对拍：testdata/golden/models/roads.json（roads_test.go）。

import (
	"math"

	"tiny-town-go/internal/sim"
)

const (
	// roadY 是路面层高（TS ROAD_Y = FIELD_TOP_Y(0.002) + 0.001）：盖在地表草皮之上、
	// 院子里的泥地与树影之下。
	roadY = 0.003
	// nodeOffset 是路格落点最多离格心多远：路线在这儿打弯，不贴着格心拉直线。
	nodeOffset = 0.28
	// yardEdge 是离建筑格心多远才开始铺：院子的边就在这一圈。
	yardEdge = 0.9
	// junctionEdge 是离三岔口多远才开始铺：中间那块泥只铺一次。
	junctionEdge = 0.5
	// dashOffset / dashSkew 是泥痕沿路两侧错开、各自转角：同一段路上不排成一条虚线。
	dashOffset = 0.12
	dashSkew   = 0.18
	// dashPitch 是两片泥痕之间的平均间距：决定一段路上撒几片。
	dashPitch = 0.32
	// dashMinSpan 是短于这个长度就不撒：两座院子挨着时中间不剩路。
	dashMinSpan = 0.3
	// dashSides 是一片泥痕的边数：椭圆轮廓再逐角收缩，圆乎乎的一块泥。
	dashSides = 10
	// junctionLength / junctionWidth 是三岔口中间那块泥的大小。
	junctionLength = 0.3
	junctionWidth  = 0.26

	// roadColor 是泥痕颜色（TS PALETTE.dirt '#c8b58d' 的线性 RGB）。
	roadColorHex     = "#c8b58d"
	roadStoneHex     = "#b0a594"
	roadStoneCutHex  = "#d6cbb2"
	roadStoneDarkHex = "#8a7f70"
	// roadShadingAmbient / roadShadingDiffuse 是路那一档假光照
	// （TS kit/light.ts 底部 export 的 makeShading(0.64, 0.42)）。
	roadShadingAmbient = 0.64
	roadShadingDiffuse = 0.42
)

var (
	// dashLength / dashWidth 是一片泥痕的长 / 宽；同一段路上长短不定。
	dashLength = [2]float64{0.14, 0.34}
	dashWidth  = [2]float64{0.13, 0.26}
	// dashShade 是深浅浮动：一片片深浅不一。
	dashShade = [2]float64{0.92, 1.06}
)

// roadBatch 是路网合成的几何（全部路段一份缓冲，一个 draw）。
type roadBatch struct {
	Positions []float32
	Colors    []float32
}

// roadNode 是路面落点：格心偏一点。
type roadNode struct{ x, z float64 }

// roadContext 是一段路的摆位语境（院子 / 三岔口 / 固定落点 / 种子）。
type roadContext struct {
	yards     map[string]bool
	degrees   map[string]int
	fixedKeys map[string]bool
	seed      uint32
	stone     bool
}

// roadBaseOf 一片泥痕的底色：土路用 dirt；石板路按 tone 分三档（TS roadModel.ts）。
func roadBaseOf(stone bool, tone float64) [3]float64 {
	if !stone {
		return hexLinear(roadColorHex)
	}
	if tone < 0.36 {
		return hexLinear(roadStoneCutHex)
	}
	if tone < 0.7 {
		return hexLinear(roadStoneHex)
	}
	return hexLinear(roadStoneDarkHex)
}

func rangeAt(r [2]float64, unit float64) float64 {
	return r[0] + (r[1]-r[0])*unit
}

// nodeOf 落点：普通格子偏一点，院子与三岔口正对格心（边上要按距离收）。
func nodeOf(coord sim.TileCoord, ctx roadContext) roadNode {
	center := sim.TileCenter(coord.Col, coord.Row)
	key := sim.TileKey(coord)
	if ctx.fixedKeys[key] {
		return roadNode{x: center.X, z: center.Z}
	}
	salt := sim.MixSeed(ctx.seed, uint32(coord.Col), uint32(coord.Row))
	angle := sim.HashUnit(salt, 1) * math.Pi * 2
	radius := nodeOffset * (0.25 + 0.75*sim.HashUnit(salt, 2))
	return roadNode{x: center.X + math.Cos(angle)*radius, z: center.Z + math.Sin(angle)*radius}
}

// pushDash 一片泥痕：以 (cx, cz) 为心、ux/uz 为沿路方向的椭圆。
func pushDash(positions, colors []float32, cx, cz, ux, uz, halfLength, halfWidth, skew, shade float64, base [3]float64, salt uint32, jitter int) ([]float32, []float32) {
	cos, sin := math.Cos(skew), math.Sin(skew)
	// 这一片自己的轴：沿路方向转一点，再铺开宽度
	ax := ux*cos - uz*sin
	az := ux*sin + uz*cos
	bx, bz := -az, ax
	center := [3]float64{cx, roadY, cz}
	rim := make([][3]float64, dashSides)
	for side := 0; side < dashSides; side++ {
		angle := (float64(side) / dashSides) * 2 * math.Pi
		// 每个角各自收缩：轮廓不齐，才像踩出来的一块
		rake := 0.72 + 0.28*sim.HashUnit(salt, uint32(jitter+side))
		lengthSide := math.Cos(angle) * halfLength * rake
		widthSide := math.Sin(angle) * halfWidth * rake
		rim[side] = [3]float64{
			cx + ax*lengthSide + bx*widthSide,
			roadY,
			cz + az*lengthSide + bz*widthSide,
		}
	}
	up := [3]float64{0, 1, 0}
	for side := 0; side < dashSides; side++ {
		next := rim[(side+1)%dashSides]
		positions, colors = fakeTri(roadShadingAmbient, roadShadingDiffuse,
			positions, colors, center, rim[side], next, base, shade, &up)
	}
	return positions, colors
}

// pushLink 一段路：按两格间距定片数，两头的院子 / 三岔口收一截，每片的形状都各自掷。
func pushLink(positions, colors []float32, from, to sim.TileCoord, ctx roadContext) ([]float32, []float32) {
	fromKey, toKey := sim.TileKey(from), sim.TileKey(to)
	a, b := nodeOf(from, ctx), nodeOf(to, ctx)
	dx, dz := b.x-a.x, b.z-a.z
	length := math.Hypot(dx, dz)
	if !(length > 0) {
		return positions, colors
	}
	ux, uz := dx/length, dz/length
	// 路的法线：泥痕往两侧错开用
	nx, nz := -uz, ux
	start := math.Max(
		ternaryF(ctx.yards[fromKey], yardEdge, 0),
		ternaryF(ctx.degrees[fromKey] > 2, junctionEdge, 0))
	end := length - math.Max(
		ternaryF(ctx.yards[toKey], yardEdge, 0),
		ternaryF(ctx.degrees[toKey] > 2, junctionEdge, 0))
	span := end - start
	if !(span > dashMinSpan) {
		return positions, colors
	}
	salt := sim.MixSeed(ctx.seed, uint32(from.Col), uint32(from.Row), uint32(to.Col), uint32(to.Row))
	count := int(math.Max(1, math.Round(span/dashPitch)))
	pitch := span / float64(count)

	for index := 0; index < count; index++ {
		order := index * 16
		along := start + pitch*(float64(index)+0.5+(sim.HashUnit(salt, uint32(10+order))-0.5)*0.16)
		across := (sim.HashUnit(salt, uint32(11+order)) - 0.5) * 2 * dashOffset
		halfLength := math.Min(
			rangeAt(dashLength, sim.HashUnit(salt, uint32(12+order)))/2,
			pitch*0.42)
		base := roadBaseOf(ctx.stone, sim.HashUnit(salt, uint32(16+order)))
		positions, colors = pushDash(positions, colors,
			a.x+ux*along+nx*across,
			a.z+uz*along+nz*across,
			ux, uz,
			halfLength,
			rangeAt(dashWidth, sim.HashUnit(salt, uint32(13+order)))/2,
			(sim.HashUnit(salt, uint32(14+order))-0.5)*2*dashSkew,
			rangeAt(dashShade, sim.HashUnit(salt, uint32(15+order))),
			base,
			salt,
			30+order)
	}
	return positions, colors
}

// pushJunction 三岔口中间那一块：几条路都停这儿，只铺一次。
func pushJunction(positions, colors []float32, coord sim.TileCoord, roads []sim.RoadLink, seed uint32, stone bool) ([]float32, []float32) {
	key := sim.TileKey(coord)
	center := sim.TileCenter(coord.Col, coord.Row)
	// 朝向取连着它的几条路的平均方向
	dx, dz := 0.0, 0.0
	for _, link := range roads {
		fromKey, toKey := sim.TileKey(link.From), sim.TileKey(link.To)
		var other *sim.TileCoord
		switch key {
		case fromKey:
			other = &link.To
		case toKey:
			other = &link.From
		}
		if other == nil {
			continue
		}
		point := sim.TileCenter(other.Col, other.Row)
		dx += point.X - center.X
		dz += point.Z - center.Z
	}
	length := math.Hypot(dx, dz)
	salt := sim.MixSeed(seed, uint32(coord.Col), uint32(coord.Row))
	ux, uz := 1.0, 0.0
	if length > 0 {
		ux, uz = dx/length, dz/length
	}
	return pushDash(positions, colors,
		center.X, center.Z,
		ux, uz,
		junctionLength/2, junctionWidth/2,
		(sim.HashUnit(salt, 7)-0.5)*2*dashSkew,
		rangeAt(dashShade, sim.HashUnit(salt, 8)),
		roadBaseOf(stone, sim.HashUnit(salt, 9)),
		salt,
		60)
}

// buildRoadBatch 一组路段 → 一份贴地几何。
// yards 是有建筑的格：泥痕在院子边界上停住，从建筑后面过去。
// 同一段只画一次，重复的路段不会叠两层踩出 z-fighting。
func buildRoadBatch(roads []sim.RoadLink, yards []sim.TileCoord, seed uint32, stoneFlag ...bool) *roadBatch {
	stone := len(stoneFlag) > 0 && stoneFlag[0]
	batch := &roadBatch{}
	ctx := roadContext{
		yards:     make(map[string]bool, len(yards)),
		degrees:   map[string]int{},
		fixedKeys: map[string]bool{},
		seed:      seed,
		stone:     stone,
	}
	for _, yard := range yards {
		ctx.yards[sim.TileKey(yard)] = true
	}
	// 每格连了几段路（重复路段照 TS 原样计入）
	for _, link := range roads {
		for _, coord := range []sim.TileCoord{link.From, link.To} {
			key := sim.TileKey(coord)
			ctx.degrees[key]++
		}
	}
	// 落在格心上的格子：院子与三岔口
	for key := range ctx.yards {
		ctx.fixedKeys[key] = true
	}
	for key, degree := range ctx.degrees {
		if degree > 2 {
			ctx.fixedKeys[key] = true
		}
	}

	// 路段：按首见序去重画一次
	drawn := map[string]bool{}
	for _, link := range roads {
		key := linkKey(link)
		if drawn[key] {
			continue
		}
		drawn[key] = true
		batch.Positions, batch.Colors = pushLink(batch.Positions, batch.Colors, link.From, link.To, ctx)
	}

	// 三岔口：按格子首见序（TS Map 的插入序），院子格跳过
	type seenTile struct {
		key   string
		coord sim.TileCoord
	}
	var tiles []seenTile
	index := map[string]int{}
	for _, link := range roads {
		for _, coord := range []sim.TileCoord{link.From, link.To} {
			key := sim.TileKey(coord)
			if _, ok := index[key]; !ok {
				index[key] = len(tiles)
				tiles = append(tiles, seenTile{key: key, coord: coord})
			}
		}
	}
	for _, tile := range tiles {
		degree := ctx.degrees[tile.key]
		if degree < 3 || ctx.yards[tile.key] {
			continue
		}
		batch.Positions, batch.Colors = pushJunction(batch.Positions, batch.Colors, tile.coord, roads, seed, stone)
	}
	return batch
}

// linkKey 是路段键：两端按坐标排序，正着反着算同一段（TS roads.ts linkKey）。
func linkKey(link sim.RoadLink) string {
	from := sim.TileKey(link.From)
	to := sim.TileKey(link.To)
	if from < to {
		return from + "|" + to
	}
	return to + "|" + from
}

func ternaryF(cond bool, yes, no float64) float64 {
	if cond {
		return yes
	}
	return no
}
