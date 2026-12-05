package sim

import "math"

// 经验（TS core/experience 1:1）：涨跌规则、读数与变动通知。
// 只做涨跌，不做消费 / 解锁：平安日 +3，断粮 / 维护欠费按小时扣，值域 [0, 当前上限]。
// 每小时跟着消耗的节拍结算一次（SettleExperienceHour），凌晨 4 点发日奖励。
// 每一次实际生效的涨跌都排进变动队列（notices），顶部 toast 按它报消息；队列瞬时，不入档。
// 只产出数据，不依赖 three / DOM。

// ExperienceReason 是变动的原因："camp" | "daily" | "starve" | "upkeep"，四类各一句 toast 文案。
type ExperienceReason = string

// ExperienceChange 是一次经验变动：Delta 是实际生效的量（封顶 / 托底后，正涨负跌）。
type ExperienceChange struct {
	Reason ExperienceReason `json:"reason"`
	Delta  float64          `json:"delta"`
}

// ExperienceNotice 是入了队的经验变动：ID 自增，事件流按它认新旧。
type ExperienceNotice struct {
	Reason ExperienceReason `json:"reason"`
	Delta  float64          `json:"delta"`
	ID     int              `json:"id"`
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
}

// ExperienceCapOf 是当前纪元的经验上限：AGE I 是总最大值，AGE II 因科技限制只到 20。
// 这是上限的唯一来源：规则与 UI 都跟着走，不用再动经验其它部分。
func ExperienceCapOf(age int) float64 {
	if age >= 2 {
		return ExperienceAge2Max
	}
	return ExperienceMax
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

// ExperienceViewOf 是状态 → 条的读数。
func ExperienceViewOf(state ExperienceState, notices []ExperienceNotice) ExperienceView {
	return ExperienceView{
		Value:   state.Value,
		Cap:     ExperienceCapOf(state.Age),
		Max:     ExperienceMax,
		Age:     state.Age,
		Notices: notices,
	}
}

// UpgradeExperience 是升级换代：经验清零、age 换 2。清零不是四类变动，不排 notice。
func UpgradeExperience(state ExperienceState) ExperienceState {
	if state.Value == 0 && state.Age == 2 {
		return state
	}
	next := state
	next.Value = 0
	next.Age = 2
	return next
}

// AddExperience 是加经验（扣就传负数）：托底 0、封顶在当前上限，涨不过去就丢掉、不攒。
// `cap` 缺省按当前纪元的上限；显式传是给测试留的口子。
func AddExperience(state ExperienceState, delta float64, cap ...float64) ExperienceState {
	limit := ExperienceCapOf(state.Age)
	if len(cap) > 0 {
		limit = cap[0]
	}
	value := math.Min(math.Max(state.Value+delta, 0), limit)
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
		entry := ExperienceNotice{Reason: change.Reason, Delta: change.Delta, ID: id + 1}
		notices = append(append([]ExperienceNotice(nil), notices...), entry)
	}
	if len(notices) > noticeKeep {
		notices = notices[len(notices)-noticeKeep:]
	}
	return ExperienceRuntime{State: state, Notices: notices}
}

// SettleExperienceHour 是一小时的经验结算：先按事件记事 / 累计 / 扣分，
// 再在 04:00 结算点发日奖励（这一小时出的事也算这个日里的，先记事再发奖；同一个结算点只发一次）。
// `at` 是这一小时结束时刻的游戏秒。这一小时的实际涨跌按发生顺序排进变动队列。
func SettleExperienceHour(runtime ExperienceRuntime, events ExperienceEvents, at float64, cap ...float64) ExperienceRuntime {
	limit := ExperienceCapOf(runtime.State.Age)
	if len(cap) > 0 {
		limit = cap[0]
	}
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
			commit(AddExperience(next, -1, limit), "starve")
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
			commit(AddExperience(next, -1, limit), "upkeep")
		} else {
			next := state
			next.UpkeepHours = upkeepHours
			state = next
		}
	}
	gate := settleGateAt(at)
	if gate > state.SettledAt {
		daily := 0.0
		if !state.Incident {
			daily = ExperienceDailyGain
		}
		next := state
		next.SettledAt = gate
		next.Incident = false
		commit(AddExperience(next, daily, limit), "daily")
	}
	return NoticeExperience(runtime, state, changes)
}
