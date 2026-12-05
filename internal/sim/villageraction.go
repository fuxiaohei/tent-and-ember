package sim

// 村民的动作名（TS core/villagerAction 1:1）：素材样张与渲染端的关节树共用这一份词表。
// 只产出一个类型，不依赖 three / DOM / models。

// VillagerAction 是动作名：站着待机、走路、推车送货，
// 以及干活的五样（伐木 / 采石 / 钓鱼 / 摘果 / 建造）。
type VillagerAction = string
