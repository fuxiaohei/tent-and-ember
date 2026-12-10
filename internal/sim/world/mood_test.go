package world

// mood_test.go（TS test/world/mood.test.ts 的「断粮往下掉，吃饱往基准线走」1:1 翻译）。
// 另两例（心情→产出倍率 / 旧档没心情字段）随 W2 效率接线与 ⑩ save 换代走。

import (
	"testing"

	sim "tiny-town-go/internal/sim"
)

// TestMoodSettleStarveAndRecover 断粮往下掉，吃饱往基准线走。
func TestMoodSettleStarveAndRecover(t *testing.T) {
	seed := uint32(77)
	empty := sim.EmptyResources
	hungry := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, Resources: &empty})
	PlaceCamp(hungry, nil)
	AdvanceTo(hungry, hungry.View().Seconds+4*3600)

	fedStock := sim.EmptyResources
	fedStock.Food = 100
	fedStock.Fish = 100
	fed := CreateGameWorld(GameWorldOptions{Frame: sim.GridFrame, Seed: &seed, Resources: &fedStock})
	PlaceCamp(fed, nil)
	// 爬基准最慢 +1/小时，给足 12 小时都进带
	AdvanceTo(fed, fed.View().Seconds+12*3600)

	for _, villager := range hungry.View().Villagers {
		if villager.Mood >= 60 {
			t.Errorf("断粮 4h：%s 心情 %v 该低于 60", villager.Name, villager.Mood)
		}
	}
	// 抖动 ±J 叠上回归的过冲：稳态带是基准 ±(1 + J) 以内
	for _, villager := range fed.View().Villagers {
		base := sim.MoodBaseOf(villager, nil)
		diff := villager.Mood - base
		if diff < 0 {
			diff = -diff
		}
		if diff > 1+sim.MoodJitterAmp {
			t.Errorf("吃饱 12h：%s 心情 %v 离基准 %v 超 ±%v",
				villager.Name, villager.Mood, base, 1+sim.MoodJitterAmp)
		}
	}
}
