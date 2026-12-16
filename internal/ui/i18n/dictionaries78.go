package i18n

// dictionaries78.go：v0.4.8 新增文案（AGE III 建筑/资源/工具架/科技卡/升级项/
// 采速/暂停档等）。在 init 里覆盖/补全，结构与双语 parity 由 parity_test 守。

func init() {
	// —— 资源（AGE III 四项） ——
	zhCN.Resources.Name["clay"] = "黏土"
	zhCN.Resources.Name["brick"] = "砖"
	zhCN.Resources.Name["metal"] = "金属"
	zhCN.Resources.Name["tools"] = "工具"
	en.Resources.Name["clay"] = "Clay"
	en.Resources.Name["brick"] = "Bricks"
	en.Resources.Name["metal"] = "Metal"
	en.Resources.Name["tools"] = "Tools"

	// —— 建造菜单四页 + 新建筑简介/门控/升级 ——
	zhCN.Build.Menu.Tab["food"] = "食物"
	zhCN.Build.Menu.Tab["production"] = "生产"
	en.Build.Menu.Tab["food"] = "Food"
	en.Build.Menu.Tab["production"] = "Production"
	zhCN.Build.Menu.Blurb["brick-kiln"] = "窑火与砖坯"
	zhCN.Build.Menu.Blurb["workshop"] = "铁砧与工具"
	zhCN.Build.Menu.Blurb["clay-pit"] = "黏土与砖坯"
	zhCN.Build.Menu.Blurb["iron-mine"] = "金属与矿石"
	zhCN.Build.Menu.Blurb["migrant-camp"] = "路人的歇脚地"
	en.Build.Menu.Blurb["brick-kiln"] = "Kiln fire and clay bricks"
	en.Build.Menu.Blurb["workshop"] = "Anvil and tools"
	en.Build.Menu.Blurb["clay-pit"] = "Clay and bricks"
	en.Build.Menu.Blurb["iron-mine"] = "Metal and ore"
	en.Build.Menu.Blurb["migrant-camp"] = "Travelers' rest stop"

	zhCN.Build.UpgradeQuarry = "升级为石料场"
	zhCN.Build.UpgradeResidence = "升级为石造住宅"
	en.Build.UpgradeQuarry = "Upgrade to Stone yard"
	en.Build.UpgradeResidence = "Upgrade to Stone residence"
	zhCN.Build.UpgradeResidenceHintFmt = "木头 %v · 石头 %v"
	en.Build.UpgradeResidenceHintFmt = "Wood %v · Stone %v"
	zhCN.Build.UpgradeGreatHintFmt = "EXP %v · 木头 %v · 石头 %v · 食物 %v · 木板 %v"
	en.Build.UpgradeGreatHintFmt = "EXP %v · Wood %v · Stone %v · Food %v · Plank %v"
	zhCN.Build.UpgradeNeed.QuarryNotFinished = "采石场还没建好"
	zhCN.Build.UpgradeNeed.ResidenceNotFinished = "住宅还没建好"
	zhCN.Build.UpgradeNeed.QuarryNoAnnex = "等采集完再升级"
	zhCN.Build.UpgradeNeed.ResidenceNoAnnex = "住宅旁边要有一个空格"
	en.Build.UpgradeNeed.QuarryNotFinished = "Quarry still under construction"
	en.Build.UpgradeNeed.ResidenceNotFinished = "Residence still under construction"
	en.Build.UpgradeNeed.QuarryNoAnnex = "Wait until the stones are mined out"
	en.Build.UpgradeNeed.ResidenceNoAnnex = "Needs a free hex beside the residence"

	// 落位原因：v0.4.8 新增/对齐
	zhCN.Build.Blocked["deposits"] = "有矿挡着"
	zhCN.Build.Blocked["no-iron-ore"] = "旁边要有铁矿石"
	zhCN.Build.Blocked["no-clay"] = "旁边要有黏土"
	zhCN.Build.Blocked["no-migrant-camp"] = "先建好迁移者营地"
	zhCN.Build.Blocked["new-land-only"] = "只能建在新开的土地上"
	zhCN.Build.Blocked["one-per-parcel"] = "这片土地已有迁移者营地"
	zhCN.Build.Blocked["no-road"] = "走不到最近的道路"
	en.Build.Blocked["deposits"] = "Ore deposit in the way"
	en.Build.Blocked["no-iron-ore"] = "Needs iron ore next door"
	en.Build.Blocked["no-clay"] = "Needs clay next door"
	en.Build.Blocked["no-migrant-camp"] = "Needs a finished migrant camp"
	en.Build.Blocked["new-land-only"] = "Only on newly opened land"
	en.Build.Blocked["one-per-parcel"] = "This land already has a migrant camp"
	en.Build.Blocked["no-road"] = "No path to the nearest road"

	// —— 建筑名八座新建筑 ——
	zhNames := map[string]string{
		"migrant-camp": "迁移者营地", "clay-pit": "采土场", "iron-mine": "采矿场",
		"brick-kiln": "砖窑", "workshop": "工坊", "stone-residence": "石院居所",
		"stone-yard": "石料场", "tavern": "酒馆",
	}
	enNames := map[string]string{
		"migrant-camp": "Migrant camp", "clay-pit": "Clay pit", "iron-mine": "Mine",
		"brick-kiln": "Brick kiln", "workshop": "Workshop", "stone-residence": "Courtyard residence",
		"stone-yard": "Stone yard", "tavern": "Tavern",
	}
	for id, v := range zhNames {
		zhCN.Assets.Buildings[id] = v
	}
	for id, v := range enNames {
		en.Assets.Buildings[id] = v
	}

	// —— 地块卡：新作物、产速、工具架、元素、暂停读屏 ——
	zhCN.Tile.CropType["cabbage"] = "包菜"
	zhCN.Tile.CropType["wheat"] = "小麦"
	en.Tile.CropType["cabbage"] = "Cabbage"
	en.Tile.CropType["wheat"] = "Wheat"
	zhCN.Tile.ElementName["clay"] = "黏土"
	zhCN.Tile.ElementName["iron-ore"] = "铁矿石"
	en.Tile.ElementName["clay"] = "Clay"
	en.Tile.ElementName["iron-ore"] = "Iron ore"
	zhCN.Tile.Rate = "产速"
	en.Tile.Rate = "Rate"
	zhCN.Tile.RateValueFmt = "%v %v/h"
	en.Tile.RateValueFmt = "%v %v/h"
	zhCN.Tile.Supplies = "工具加成"
	en.Tile.Supplies = "Tool bonus"
	zhCN.Tile.SupplyBonusValueFmt = "+%v%%"
	en.Tile.SupplyBonusValueFmt = "+%v%%"
	zhCN.Villager.Supply = "工具加成"
	en.Villager.Supply = "Tool bonus"
	zhCN.Villager.SupplyValueFmt = "+%v%%"
	en.Villager.SupplyValueFmt = "+%v%%"

	// —— 贸易科技：v0.4.8 全部科技名/说明 + 数字卡模板 ——
	zhTech := map[string]string{
		"tree-planting": "植树", "corn": "玉米", "tax": "税收",
		"cabbage-head": "包菜", "wheat-ear": "小麦", "stone-residence": "石院居所",
		"bricks": "砖头", "dig-stone": "石料场", "tool-forge": "工具厂",
		"machinery": "机械", "stone-roads": "石板路", "land1": "开拓土地",
	}
	enTech := map[string]string{
		"tree-planting": "Tree planting", "corn": "Corn", "tax": "Taxation",
		"cabbage-head": "Cabbage", "wheat-ear": "Wheat", "stone-residence": "Stone residence",
		"bricks": "Bricks", "dig-stone": "Stone yard", "tool-forge": "Tool forge",
		"machinery": "Machinery", "stone-roads": "Stone roads", "land1": "New lands",
	}
	zhBlurb := map[string]string{
		"tree-planting":   "伐木场可以补种树",
		"cabbage-head":    "种植园支持包菜田",
		"wheat-ear":       "种植园支持小麦田",
		"stone-residence": "居所可以升级成石院居所",
		"bricks":          "解锁砖窑",
		"dig-stone":       "采石场可以升级成石料场",
		"tool-forge":      "解锁工坊",
		"land1":           "解锁第二片地图",
	}
	enBlurb := map[string]string{
		"tree-planting":   "Lumber camps can replant trees",
		"cabbage-head":    "Plantations can grow cabbage",
		"wheat-ear":       "Plantations can grow wheat",
		"stone-residence": "Residences can upgrade to stone residences",
		"bricks":          "Unlocks the brick kiln",
		"dig-stone":       "Quarries can upgrade to stone yards",
		"tool-forge":      "Unlocks the workshop",
		"land1":           "Unlocks a second map",
	}
	for id, v := range zhTech {
		zhCN.Trade.Tech.Name[id] = v
	}
	for id, v := range enTech {
		en.Trade.Tech.Name[id] = v
	}
	for id, v := range zhBlurb {
		zhCN.Trade.Tech.Blurb[id] = v
	}
	for id, v := range enBlurb {
		en.Trade.Tech.Blurb[id] = v
	}
	zhCN.Trade.Tech.CornBlurbFmt = "种植园可以种玉米：每块田多产 %v%% 食物"
	en.Trade.Tech.CornBlurbFmt = "Plantations can grow corn: %v%% more food per field"
	zhCN.Trade.Tech.TaxBlurbFmt = "每 %v 人每天 %v 金币"
	en.Trade.Tech.TaxBlurbFmt = "%[2]v coins a day per %[1]v citizens"
	zhCN.Trade.Tech.MachineryBlurbFmt = "所有生产效率提升 %v%%（含采集）"
	en.Trade.Tech.MachineryBlurbFmt = "All production efficiency +%v%% (including gathering)"
	zhCN.Trade.Tech.StoneRoadsBlurbFmt = "所有道路变成石板路：路面上的行人与推车速度 +%v%%"
	en.Trade.Tech.StoneRoadsBlurbFmt = "All roads become stone roads: walkers and carts %v%% faster on them"
}
