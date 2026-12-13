// 村民类型与共用常量（TS villagerTypes + 各模块常量汇总）：状态枚举、运行态、节奏常数。
package render

import (
	"tiny-town-go/internal/sim"
)

// 走路与作息常量（TS sceneVillagers.ts 头部，单位 = 场景秒 / 世界单位）。
const (
	walkSpeed    = 1.2
	enterSeconds = 0.45
	idleMin      = 2.0
	idleMax      = 10.0
	exitDelayMax = 2.0
	paceMin      = 0.85
	paceMax      = 1.15
	laneWidth    = 0.12 // 闲逛时往一侧让开的幅度
	workLane     = 0.16 // 上工路线上的横向车道（两工位一左一右）
	doorGap      = 0.15 // 门口并排的间距
	backExitCos  = -0.5 // 背面开口：目标方向与门朝向余弦小于它才从背面出来
	walkSalt     = 7717
	laneSalt     = 8819
	phaseSalt    = 9901
	paceSalt     = 4451
)

// edgeSeconds 上工路线每走一格的场景秒：跟世界的到岗时间同源（赶路比闲逛快）。

// walkerMode 村民的当下状态（3a 子集；3b 补 toGather/gather/cart）。
type walkerMode int

const (
	walkerHidden   walkerMode = iota // 在屋里 / 等出门
	walkerIdle                       // 站在空位上歇
	walkerWalk                       // 闲逛（家门口空位间溜达）
	walkerBackHome                   // 收工沿路回家
	walkerToWork                     // 上工路上
	walkerAtWork                     // 在工位上（敲不敲看工地状态）
	walkerEnter                      // 走一步进建筑
	walkerGone                       // 建完进屋 / 收工不再出来
	walkerStaff                      // 仓库边上待机
	walkerToGather                   // 采集路上（3b）
	walkerGather                     // 站定采集：砍 / 采 / 钓（3b）
	walkerCart                       // 推车往返：位置全按世界进度摆（3b）
	walkerFest                       // 围欢：到位举手踊到散场（5.9-3）
)

// villagerWalker 一个村民的运行态（TS Walker 的 Go 面）。

// villagerWalker 一个村民的运行态（TS Walker 的 Go 面）。
type villagerWalker struct {
	villager sim.Villager
	figure   *villagerFigure
	slot     int // 站位圈槽位（= ID % SpotSlots）
	lane     float64
	phase    float64 // 摆姿相位（逐人错开）
	pace     float64
	rng      func() float64 // 逐人随机（mixSeed(seed, walkSalt) 驱动）

	mode         walkerMode
	at           *sim.TileCoord // 站着的格子（在屋里为 nil）
	toSpot       *sim.TileCoord // 走到空位后站在哪儿（回门口为 nil）
	fromX, fromZ float64
	toX, toZ     float64
	timer        float64 // 待机剩余 / 走路已走（场景秒）
	duration     float64
	exitDelay    float64 // 出门倒计时：>0 在屋里等
	yaw, x, z    float64

	workplace  *sim.TileCoord // 工作地（nil = 闲人）
	workSlot   int            // 工地上的第几个工位
	route      []sim.TileCoord
	routeIndex int
	tool       string // 手里的家伙（动作名；"" = 空手）
	visible    bool

	harvest    *sim.TileCoord // 这一趟去采哪一格（nil = 正在走回去收工）（3b）
	returning  bool           // 收工路上：不重算路线（3b）
	fishing    bool           // 站在栈桥上钓（3b）
	gatherPose string         // 采集动作名（chop/quarry/harvest/fish；"" = 不是采集）（3b）

	cart bool // 推车在手上（采集推车往返，P4.5-3b）
}

// newVillagerWalker 造一个村民的运行态（TS spawn）：一切个性走 hashUnit，
// rng 流留给出门延迟 / 歇脚时长 / 目标抽选（顺序 = TS）。

// containsCoord 格子表里有没有这一格。
func containsCoord(list []sim.TileCoord, coord sim.TileCoord) bool {
	for _, one := range list {
		if one == coord {
			return true
		}
	}
	return false
}

// walkerByID 按村民 id 找运行态（TS walkers Map<number, Walker> 同款身份键）；没有就 nil。
