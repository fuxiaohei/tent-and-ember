package sim

import "math"

// 经验（TS core/experience 1:1）：涨跌规则、读数与变动通知。
// 只做涨跌，不做消费：平安日 +3，断粮 / 维护欠费按小时扣，值域 [0, 当前上限]。
// 上限跟着纪元与解锁项走（ExperienceCapOf）：AGE I 满格，AGE II 按解锁项（市场 / 科技）抬。
// 每小时跟着消耗的节拍结算一次（SettleExperienceHour），凌晨 4 点发日奖励。
// 每一次实际生效的涨跌都排进变动队列（notices），顶部 toast 按它报消息；队列瞬时，不入档。
// 只产出数据，不依赖 three / DOM。

// ExperienceReason 是变动的原因："camp" | "daily" | "starve" | "upkeep" | "market" | "tech"，
// 六类各一句 toast 文案。
type ExperienceReason = string

// ExperienceChange 是一次经验变动：Delta 是实际生效的量（封顶 / 托底后，正涨负跌）。
type ExperienceChange struct {
	Reason ExperienceReason `json:"reason"`
	Delta  float64          `json:"delta"`
	// Goal / Order 是提示卡的附带信息（v0.4.0）：里程碑带哪一条、订单带哪几种货。
	Goal  string   `json:"goal,omitempty"`
	Order []string `json:"order,omitempty"`
}

// ExperienceNotice 是入了队的经验变动：ID 自增，事件流按它认新旧。
type ExperienceNotice struct {
	Reason ExperienceReason `json:"reason"`
	Delta  float64          `json:"delta"`
	ID     int              `json:"id"`
	Goal   string           `json:"goal,omitempty"`
	Order  []string         `json:"order,omitempty"`
}

// ExperienceState 是经验状态：随存档走。
type ExperienceState struct {
	Value       float64 `json:"value"`       // 当前值
	Age         int     `json:"age"`         // 当前纪元（1 起）：升级换代，上限跟着 ExperienceCapOf 走
	SettledAt   float64 `json:"settledAt"`   // 上一次 04:00 结算点；同一个结算点只发一次奖
	Incident    bool    `json:"incident"`    // 这个日里出过事：出过就不发当天的 +3
	StarveHours int     `json:"starveHours"` // 断粮累计小时，满 ExperienceStarveHours 扣 1 清零
	UpkeepHours int     `json:"upkeepHours"` // 维护欠费累计小时，满 ExperienceUpkeepHours 扣 1 清零
}

// ExperienceRuntime 是经验的运行时：状态随存档走，变动队列瞬时（只留最近几条）。
type ExperienceRuntime struct {
	State   ExperienceState    `json:"state"`
	Notices []ExperienceNotice `json:"notices"`
}

// ExperienceView 是经验条读数：当前值 / 当前上限 / 总最大值 / 当前纪元 + 还没被事件流取走的变动。
type ExperienceView struct {
	Value   float64            `json:"value"`
	Cap     float64            `json:"cap"`
	Max     float64            `json:"max"`
	Age     int                `json:"age"`
	Notices []ExperienceNotice `json:"notices"`
}

// ExperienceEvents 是一小时里出的事。
type ExperienceEvents struct {
	Starved     bool `json:"starved"`
	UpkeepShort bool `json:"upkeepShort"`
	Inhabited   bool `json:"inhabited"`
}

// ExperienceCapOf 是当前纪元的经验上限：AGE I 是总最大值；AGE II 从 20 起，
// 每解锁一项（Age2Unlocks）抬 20；AGE III 同样从 20 起，每买一张常规 AGE III 科技
// （Age3Unlocks）抬 10，封在总最大值。这是上限的唯一来源。
func ExperienceCapOf(age, unlocks int) float64 {
	if age < 2 {
		return ExperienceMax
	}
	if age >= 3 {
		return math.Min(ExperienceAgeStartMax+float64(unlocks)*ExperienceAge3UnlockCap, ExperienceMax)
	}
	return math.Min(ExperienceAgeStartMax+float64(unlocks)*ExperienceAge2UnlockCap, ExperienceMax)
}

// Age2Unlocks 是 AGE II 的解锁项数：已落位的市场（全场至多一座）+ 已买下的 AGE II 科技。
func Age2Unlocks(sites []BuildSite, tech *TechState) int {
	unlocks := 0
	for _, site := range sites {
		if site.Building == "market" {
			unlocks = 1 // TS some()：全场至多一座市场
			break
		}
	}
	if tech != nil {
		ids := map[string]struct{}{}
		for _, spec := range TechSpecs {
			ids[spec.ID] = struct{}{}
		}
		seen := map[string]struct{}{}
		for _, id := range tech.Owned {
			if _, ok := ids[id]; !ok {
				continue
			}
			if _, ok := seen[id]; ok {
				continue
			}
			seen[id] = struct{}{}
			unlocks++
		}
	}
	return unlocks
}

// Age3Unlocks 是 AGE III 的解锁项数：已买下的 8 张常规 AGE III 科技（land1 不算）。
func Age3Unlocks(tech *TechState) int {
	if tech == nil {
		return 0
	}
	ids := map[string]struct{}{}
	for _, spec := range Age3TechSpecs {
		if spec.ID != "land1" {
			ids[spec.ID] = struct{}{}
		}
	}
	seen := map[string]struct{}{}
	for _, id := range tech.Owned {
		if _, ok := ids[id]; !ok {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
	}
	return len(seen)
}

// ExperienceUnlocksOf 是当前纪元的解锁项数：AGE III 数常规科技，其余走 AGE II 口径
// （市场 + AGE II 科技）；AGE I 恒 0。
func ExperienceUnlocksOf(age int, sites []BuildSite, tech *TechState) int {
	if age < 2 {
		return 0
	}
	if age >= 3 {
		return Age3Unlocks(tech)
	}
	return Age2Unlocks(sites, tech)
}

// ClampExperience 把经验值夹进 [0, cap]：读旧档 / 视图用，不往回补数。
func ClampExperience(state ExperienceState, cap float64) ExperienceState {
	value := math.Min(math.Max(state.Value, 0), cap)
	if value == state.Value {
		return state
	}
	next := state
	next.Value = value
	return next
}

// InitialExperience 是初始状态：AGE I、值 0、无事、两个计数 0；
// `settledAt` 记开局那一刻（还没发过奖）。
func InitialExperience(settledAt float64) ExperienceState {
	return ExperienceState{Value: 0, Age: 1, SettledAt: settledAt, Incident: false, StarveHours: 0, UpkeepHours: 0}
}

// settleGateAt 是 `at` 这一刻之前、最近的 04:00 结算点。
func settleGateAt(at float64) float64 {
	day := math.Floor(at/DayGameSeconds) * DayGameSeconds
	gate := day + ExperienceSettleHour*3600
	if at >= gate {
		return gate
	}
	return gate - DayGameSeconds
}

// ExperienceViewOf 是状态 → 条的读数；unlocks 见 Age2Unlocks，上限按它算。
func ExperienceViewOf(state ExperienceState, unlocks int, notices []ExperienceNotice) ExperienceView {
	cap := ExperienceCapOf(state.Age, unlocks)
	return ExperienceView{
		Value:   math.Min(math.Max(state.Value, 0), cap),
		Cap:     cap,
		Max:     ExperienceMax,
		Age:     state.Age,
		Notices: notices,
	}
}

// UpgradeExperience 是升级换代：经验清零、age 进一位。清零不是六类变动，不排 notice。
func UpgradeExperience(state ExperienceState) ExperienceState {
	next := state
	next.Value = 0
	next.Age = state.Age + 1
	return next
}

// AddExperience 是加经验（扣就传负数）：托底 0、封顶在 cap（ExperienceCapOf 派生），
// 涨不过去就丢掉、不攒。
func AddExperience(state ExperienceState, delta, cap float64) ExperienceState {
	value := math.Min(math.Max(state.Value+delta, 0), cap)
	if value == state.Value {
		return state
	}
	next := state
	next.Value = value
	return next
}

// noticeKeep 是队列只留最近几条：够事件流认新旧就行。
const noticeKeep = 8

// NoticeExperience 换上新状态、把变动排进队列：ID 接着队尾自增（事件流按它认新旧），
// Delta 为 0 的（顶格 / 触底没真变）不进队。
func NoticeExperience(runtime ExperienceRuntime, state ExperienceState, changes []ExperienceChange) ExperienceRuntime {
	notices := runtime.Notices
	for _, change := range changes {
		if change.Delta == 0 {
			continue
		}
		id := 0
		if len(notices) > 0 {
			id = notices[len(notices)-1].ID
		}
		entry := ExperienceNotice{Reason: change.Reason, Delta: change.Delta, ID: id + 1, Goal: change.Goal, Order: change.Order}
		notices = append(append([]ExperienceNotice(nil), notices...), entry)
	}
	if len(notices) > noticeKeep {
		notices = notices[len(notices)-noticeKeep:]
	}
	return ExperienceRuntime{State: state, Notices: notices}
}

// ExperienceGrant 是送一笔经验的请求：原因 + 送多少（TS grantExperience 的 change 形参）。
type ExperienceGrant struct {
	Reason ExperienceReason
	Amount float64
	Goal   string   // 里程碑 id（提示卡用）
	Order  []string // 订单带哪几种货（提示卡用）
}

// GrantExperience 是送一笔经验（营地 / 市场 / 科技的赠送）并排进变动队列：上限按此刻的解锁项现算，
// 调用方先把解锁项写进世界（市场落位、科技进 owned）再调，抬过的上限才接得住这一笔。
func GrantExperience(runtime ExperienceRuntime, sites []BuildSite, tech *TechState, change ExperienceGrant) ExperienceRuntime {
	cap := ExperienceCapOf(runtime.State.Age, ExperienceUnlocksOf(runtime.State.Age, sites, tech))
	state := AddExperience(runtime.State, change.Amount, cap)
	return NoticeExperience(runtime, state, []ExperienceChange{
		{Reason: change.Reason, Delta: state.Value - runtime.State.Value, Goal: change.Goal, Order: change.Order},
	})
}

// SettleExperienceHour 是一小时的经验结算：先按事件记事 / 累计 / 扣分，
// 再在 04:00 结算点发日奖励（这一小时出的事也算这个日里的，先记事再发奖；同一个结算点只发一次）。
// `at` 是这一小时结束时刻的游戏秒，`cap` 是 ExperienceCapOf 派生的当前上限。
// 这一小时的实际涨跌按发生顺序排进变动队列。
func SettleExperienceHour(runtime ExperienceRuntime, events ExperienceEvents, at, cap float64) ExperienceRuntime {
	state := runtime.State
	var changes []ExperienceChange
	// commit 换新状态；值真变了就记一条变动（扣到 0 / 涨到顶都算没真变）
	commit := func(next ExperienceState, reason ExperienceReason) {
		if next.Value != state.Value {
			changes = append(changes, ExperienceChange{Reason: reason, Delta: next.Value - state.Value})
		}
		state = next
	}
	incident := state.Incident || events.Starved || events.UpkeepShort
	if incident != state.Incident {
		next := state
		next.Incident = incident
		state = next
	}
	if events.Starved {
		starveHours := state.StarveHours + 1
		if starveHours >= ExperienceStarveHours {
			next := state
			next.StarveHours = 0
			commit(AddExperience(next, -1, cap), "starve")
		} else {
			next := state
			next.StarveHours = starveHours
			state = next
		}
	}
	if events.UpkeepShort {
		upkeepHours := state.UpkeepHours + 1
		if upkeepHours >= ExperienceUpkeepHours {
			next := state
			next.UpkeepHours = 0
			commit(AddExperience(next, -1, cap), "upkeep")
		} else {
			next := state
			next.UpkeepHours = upkeepHours
			state = next
		}
	}
	gate := settleGateAt(at)
	if gate > state.SettledAt {
		daily := 0.0
		if !state.Incident && events.Inhabited {
			daily = ExperienceDailyGain
		}
		next := state
		next.SettledAt = gate
		next.Incident = false
		commit(AddExperience(next, daily, cap), "daily")
	}
	return NoticeExperience(runtime, state, changes)
}
