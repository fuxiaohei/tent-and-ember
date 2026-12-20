package i18n

// i18n_p95.go（P9.5 对差补值）：TS strings 的缺 key 批量补齐（map 键型）。
// 运行时填 map（struct 字段已在 strings.go/dictionaries57.go 声明）；生成器口径见 i18n_diff_test。

func init() {
	fillMaps(&zhCN, &en)
}

func fillMaps(zh, enDict *Strings) {
	zh.Goals.Intro = mergeMap2(zh.Goals.Intro, map[string][]string{
		"residence":       []string{"40 木起，住 4 人。", "买「石院居所」科技后可升级：50 木 50 石，两格 8 床位。"},
		"winter-stock":    []string{"冬 D1 一整天内，口粮份数要凑满整冬的消耗。", "份数按人口计：食物、鱼各算 1 份，熏鱼 1 件算 3 份。"},
		"new-land":        []string{"买「开拓土地」科技，在图上开出第二块地。", "新地块各有物产，牧野这类地没有石头。"},
		"plank-stock":     []string{"仓储里攒到 20 木板。", "锯木厂用木头做木板，注意给它留木头。"},
		"brick-stock":     []string{"仓储里攒到 40 石砖。", "砖窑烧制，注意给它留木头和黏土。"},
		"wood-stock":      []string{"仓储里攒到 150 木头。", "主要靠伐木场、林场产出。"},
		"machinery":       []string{"买下后所有生产效率提升（含采集），是 AGE III 的收尾科技。"},
		"workshop":        []string{"要先买「工具厂」科技；一格、3 个工人，建造费 120 木 60 石 60 金属。", "2 木 + 2 金属打 1 件工具，与砖窑同速。", "工具放住址工具架加效率，也进商队订单。"},
		"plantation":      []string{"2 个工人，30 木 10 石起。", "田里种浆果、玉米、包菜、小麦，按季收；后三种要先买「玉米」「包菜」「小麦」科技。", "产出食物口粮。"},
		"grand-festival":  []string{"办一场节庆即达成。", "节庆花粮换心情，镇民心情好干活快。"},
		"smokehouse":      []string{"2 个工人，60 木 10 石起。", "把鱼做成熏鱼：1 件算 3 份口粮，是过冬的主力储备。"},
		"first-delivery":  []string{"产地攒够 10 件，小车装一车运回仓储，到货进资源栏。", "第一车货送到即达成。"},
		"smoked-stock":    []string{"仓储里攒到 20 件熏鱼。", "熏鱼坊把鱼做成熏鱼，1 件顶 3 份口粮。"},
		"quarry":          []string{"落在石头旁的空地，2 个工人，40 木起。", "白天每 2 游戏小时产 1 石头，是伐木场的一半。", "石头是建造与升级的主料；「石料场」科技让它可以升级成石料场。"},
		"migrant-camp":    []string{"只建在新土地、每片一座：4 个床位、600 仓储，建造费 120 木，要接路网。", "新地上的采土场、采矿场要等它建成才能落。"},
		"iron-mine":       []string{"一格、2 个工人，六邻贴着铁矿矿点，建造费 100 木 20 石；同片土地要有建成的迁移者营地。", "采出金属进仓储，矿点会采空；金属喂给工坊。"},
		"lumber-camp":     []string{"落在树林旁的空地，2 个工人，20 木起。", "白天每游戏小时产 1 木头，夜里减半。", "木头供建造、锯木厂与冬天的柴火；能升级成林场，「植树」科技让它可以补种树。"},
		"people-grown":    []string{"镇上人口到 16 人。", "床位要够住才有人迁入：营地、居住营地、石院居所都给床位。"},
		"brick-kiln":      []string{"要先买「砖头」科技；一格、3 个工人，建造费 100 木 50 黏土 50 石。", "2 木 + 2 黏土烧 1 石砖，白天 4.5 游戏小时一块。", "石砖供建造与卖货，「石板路」科技也要石砖。"},
		"coin-purse":      []string{"攒到 100 金币。", "主要靠卖给商队货；「税收」科技让镇民每天缴税。"},
		"tool-stock":      []string{"仓储里攒到 30 件工具。", "工坊打造，注意给它留木头和金属。"},
		"fishery":         []string{"挨着水岸落，2 个工人，20 木起。", "白天每游戏小时 1 条鱼；水面鱼量有限，捕过要等恢复，冬天结冰不产。", "鱼是口粮，也能进熏鱼坊做成熏鱼。"},
		"clay-pit":        []string{"一格、2 个工人，六邻贴着黏土矿点，建造费 80 木 20 石；同片土地要有建成的迁移者营地。", "采出黏土进仓储，矿点会采空；黏土喂给砖窑。"},
		"warehouse":       []string{"1 个工人，50 木 10 石起。", "提供 1200 仓储上限，与营地的仓储合计使用。"},
		"winter-clean":    []string{"春 D1 回望整个冬天：没断粮、没出事故就算过。", "柴火与口粮都要在入冬前备足。"},
		"sawmill":         []string{"3 个工人，60 木 20 石起。", "把木头做成木板；木板是大营升级与卖货的高价值货。"},
		"first-trade":     []string{"商队按年到访，在集市做一笔买卖即达成。", "集市 2 个工人，80 木 20 石起；卖货换金币，买货补缺口。"},
		"stone-residence": []string{"居住营地升级而来：50 木 50 石，两格 8 床位。", "要先买「石院居所」科技。"},
	})
	enDict.Goals.Intro = mergeMap2(enDict.Goals.Intro, map[string][]string{
		"residence":       []string{"40 wood; houses 4.", "With the stone residence tech it upgrades: 50 wood + 50 stone, 8 beds over two tiles."},
		"winter-stock":    []string{"By winter day 1 (any time that day), rations must cover the whole winter.", "Per person: food and fish count 1 each, smoked fish counts 3."},
		"new-land":        []string{"Buy the land expansion tech to open a second parcel.", "Each parcel has its own terrain; pasture has no stone."},
		"plank-stock":     []string{"Save up 20 planks.", "The sawmill makes them from wood — keep wood coming."},
		"brick-stock":     []string{"Save up 40 bricks.", "The brick kiln fires them — keep wood and clay coming."},
		"wood-stock":      []string{"Save up 150 wood in storage.", "Mostly from lumber camps and timber camps."},
		"machinery":       []string{"Boosts all production, gathering included; the closing tech of AGE III."},
		"workshop":        []string{"Needs the tool forge tech first; one tile, 3 workers, 120 wood + 60 stone + 60 metal.", "Forges 2 wood + 2 metal into 1 tool, same pace as the brick kiln.", "Tools go on home tool racks for efficiency and into caravan orders."},
		"plantation":      []string{"2 workers, 30 wood + 10 stone.", "Grows berries, corn, cabbage and wheat by season; the last three need their techs.", "Produces food."},
		"grand-festival":  []string{"Hold one festival.", "Festivals spend food for mood, and happy townsfolk work faster."},
		"smokehouse":      []string{"2 workers, 60 wood + 10 stone.", "Cures fish into smoked fish: 1 counts as 3 rations, the winter staple."},
		"first-delivery":  []string{"Once a site gathers 10 goods, a cart hauls them back to storage.", "Done when the first cart arrives."},
		"smoked-stock":    []string{"Save up 20 smoked fish.", "The smokehouse cures fish, 1 smoked fish counting as 3 rations."},
		"quarry":          []string{"Open ground next to stone; 2 workers, 40 wood.", "Produces 1 stone per 2 game hours by day — half the lumber camp pace.", "Stone is the main building and upgrade material; the stone yard tech unlocks its upgrade."},
		"migrant-camp":    []string{"New parcels only, one per parcel: 4 beds, 600 storage, 120 wood, must link to the road network.", "Clay pits and iron mines on that parcel need it built first."},
		"iron-mine":       []string{"One tile, 2 workers, on a tile beside an iron deposit, 100 wood + 20 stone; the parcel needs a built migrant camp.", "Gathers metal into storage until the deposit runs out; metal feeds the workshop."},
		"lumber-camp":     []string{"Open ground next to forest; 2 workers, 20 wood.", "Produces 1 wood per game hour by day, half at night.", "Wood feeds building, the sawmill and winter fuel; upgrades to a timber camp, and the tree planting tech lets it replant."},
		"people-grown":    []string{"Reach 16 people.", "Newcomers need free beds: the camp, residence and stone residence all provide beds."},
		"brick-kiln":      []string{"Needs the bricks tech first; one tile, 3 workers, 100 wood + 50 clay + 50 stone.", "Fires 2 wood + 2 clay into 1 brick, one per 4.5 game hours by day.", "Bricks go into building and trade, and the stone roads tech costs bricks."},
		"coin-purse":      []string{"Save up 100 coins.", "Mostly from selling to caravans; the tax tech adds a daily tax."},
		"tool-stock":      []string{"Save up 30 tools.", "The workshop forges them — keep wood and metal coming."},
		"fishery":         []string{"On the shore; 2 workers, 20 wood.", "Produces 1 fish per game hour by day; fish stocks take time to recover and freeze over in winter.", "Fish is food, and the smokehouse cures it into smoked fish."},
		"clay-pit":        []string{"One tile, 2 workers, on a tile beside a clay deposit, 80 wood + 20 stone; the parcel needs a built migrant camp.", "Gathers clay into storage until the deposit runs out; clay feeds the brick kiln."},
		"warehouse":       []string{"1 worker, 50 wood + 10 stone.", "Adds 1200 storage, shared with the camp."},
		"winter-clean":    []string{"On spring day 1, looking back: no starvation and no incidents.", "Stock fuel and rations before winter sets in."},
		"sawmill":         []string{"3 workers, 60 wood + 20 stone.", "Turns wood into planks; planks are prime goods for the great camp upgrade and for trade."},
		"first-trade":     []string{"Caravans visit by the year; one deal at the market completes this.", "Market: 2 workers, 80 wood + 20 stone. Sell for coins, buy to cover gaps."},
		"stone-residence": []string{"Upgraded from a residence: 50 wood + 50 stone, 8 beds over two tiles.", "Needs the stone residence tech first."},
	})
	zh.Assets.Parts = mergeMap(zh.Assets.Parts, map[string]string{
		"tent-round":       "圆帐",
		"barrel-lying":     "卧木桶",
		"log-stack-2":      "原木堆 2",
		"sawhorse-rough":   "锯木架（粗坯）",
		"campfire-unlit":   "火塘（没点）",
		"bundles":          "行囊堆",
		"tent-work3":       "圆窗干活帐",
		"plank-stack":      "板堆",
		"sawhorse":         "锯木架",
		"firewood":         "柴堆",
		"signpost":         "路标桩",
		"flagpole":         "旗杆",
		"totem-mask":       "面具图腾",
		"barrel":           "木桶（带水）",
		"totem-rough":      "图腾柱（粗坯）",
		"fence-site":       "木栏（工地）",
		"tent-tall":        "高帐",
		"sawhorse-2":       "锯木架 2",
		"totem-bird":       "鸟图腾",
		"tripod-pot":       "吊锅三脚架",
		"fish":             "鱼",
		"plank-stack-2":    "板堆 2",
		"totem":            "图腾柱",
		"stump":            "树桩",
		"totem-ribbons":    "幡图腾",
		"tent-work4":       "高腰带干活帐",
		"log-stack":        "原木堆",
		"tent-work5":       "齿边干活帐",
		"sawhorse-rough-2": "锯木架 2（粗坯）",
		"tent-living":      "精致帐篷",
		"stump-2":          "树桩 2",
		"tent-mini":        "小帐",
		"tent-work2":       "方窗干活帐",
		"fence-2":          "木栏 2",
		"totem-ring":       "石环图腾",
		"fence-site-2":     "木栏 2（工地）",
		"tent-work1":       "宽腰带干活帐",
		"tent-painted":     "彩纹帐",
		"signpost-rough":   "路标桩（板没钉）",
		"fence":            "木栏",
		"tent-home":        "家常帐篷",
		"campfire":         "火塘（点着）",
		"tent-site":        "帐篷工地",
		"flagpole-site":    "旗杆（卷旗）",
		"smoke":            "烟柱",
	})
	enDict.Assets.Parts = mergeMap(enDict.Assets.Parts, map[string]string{
		"tent-round":       "Round tent",
		"barrel-lying":     "Barrel (lying)",
		"log-stack-2":      "Log stack 2",
		"sawhorse-rough":   "Sawhorse (rough)",
		"campfire-unlit":   "Campfire (unlit)",
		"bundles":          "Travel bundles",
		"tent-work3":       "Work tent (round window)",
		"plank-stack":      "Plank stack",
		"sawhorse":         "Sawhorse",
		"firewood":         "Firewood stack",
		"signpost":         "Signpost",
		"flagpole":         "Flagpole",
		"totem-mask":       "Mask totem",
		"barrel":           "Barrel",
		"totem-rough":      "Totem pole (rough)",
		"fence-site":       "Wooden fence (site)",
		"tent-tall":        "Tall tent",
		"sawhorse-2":       "Sawhorse 2",
		"totem-bird":       "Bird totem",
		"tripod-pot":       "Tripod pot",
		"fish":             "Fish",
		"plank-stack-2":    "Plank stack 2",
		"totem":            "Totem pole",
		"stump":            "Stump",
		"totem-ribbons":    "Streamer totem",
		"tent-work4":       "Work tent (high band)",
		"log-stack":        "Log stack",
		"tent-work5":       "Work tent (toothed band)",
		"sawhorse-rough-2": "Sawhorse 2 (rough)",
		"tent-living":      "Refined tent",
		"stump-2":          "Stump 2",
		"tent-mini":        "Mini tent",
		"tent-work2":       "Work tent (square window)",
		"fence-2":          "Fence 2",
		"totem-ring":       "Stone-ring totem",
		"fence-site-2":     "Fence 2 (site)",
		"tent-work1":       "Work tent (wide band)",
		"tent-painted":     "Painted tent",
		"signpost-rough":   "Signpost (boards off)",
		"fence":            "Wooden fence",
		"tent-home":        "Home tent",
		"campfire":         "Campfire (lit)",
		"tent-site":        "Tent frame (site)",
		"flagpole-site":    "Flagpole (furled)",
		"smoke":            "Smoke column",
	})
	zh.Assets.Builds = mergeMap(zh.Assets.Builds, map[string]string{
		"migrant-camp-build":    "迁移者营地施工",
		"grand-camp-build":      "大营扩建",
		"lumber-camp-build":     "伐木场施工",
		"quarry-build":          "采石场施工",
		"plantation-build":      "种植园施工",
		"great-camp-build":      "大帐扩建",
		"timber-camp-build":     "林场扩建",
		"tavern-build":          "酒馆施工",
		"base-camp-build":       "营地施工",
		"market-build":          "市场施工",
		"stone-residence-build": "石院居所扩建",
		"sawmill-build":         "锯木厂施工",
		"workshop-build":        "工坊施工",
		"festival-center-build": "节庆布场",
		"clay-pit-build":        "采土场施工",
		"fishery-build":         "渔场施工",
		"warehouse-build":       "仓库施工",
		"stone-yard-build":      "石料场扩建",
		"smokehouse-build":      "熏鱼坊施工",
		"iron-mine-build":       "采矿场施工",
		"brick-kiln-build":      "砖窑施工",
		"residence-build":       "居所施工",
	})
	enDict.Assets.Builds = mergeMap(enDict.Assets.Builds, map[string]string{
		"migrant-camp-build":    "Migrant camp construction",
		"grand-camp-build":      "Grand camp expansion",
		"lumber-camp-build":     "Lumber camp construction",
		"quarry-build":          "Quarry construction",
		"plantation-build":      "Plantation construction",
		"great-camp-build":      "Great camp expansion",
		"timber-camp-build":     "Timber camp expansion",
		"tavern-build":          "Tavern construction",
		"base-camp-build":       "Base camp construction",
		"market-build":          "Market construction",
		"stone-residence-build": "Courtyard residence expansion",
		"sawmill-build":         "Sawmill construction",
		"workshop-build":        "Workshop construction",
		"festival-center-build": "Festival setup",
		"clay-pit-build":        "Clay pit construction",
		"fishery-build":         "Fishery construction",
		"warehouse-build":       "Warehouse construction",
		"stone-yard-build":      "Stone yard expansion",
		"smokehouse-build":      "Smokehouse construction",
		"iron-mine-build":       "Mine construction",
		"brick-kiln-build":      "Brick kiln construction",
		"residence-build":       "Residence construction",
	})
	zh.Assets.Terrain = mergeMap(zh.Assets.Terrain, map[string]string{
		"gravel-tile":   "砾石地",
		"grass-tile":    "草地",
		"deeplake-tile": "深水",
		"forest-tile":   "林间地",
		"rocky-tile":    "石板地",
		"lake-tile":     "浅水",
		"meadow-tile":   "野花草甸",
		"flat-tile":     "平地",
	})
	enDict.Assets.Terrain = mergeMap(enDict.Assets.Terrain, map[string]string{
		"gravel-tile":   "Gravel ground",
		"grass-tile":    "Grass ground",
		"deeplake-tile": "Deep water",
		"forest-tile":   "Forest floor",
		"rocky-tile":    "Stone ground",
		"lake-tile":     "Shallow water",
		"meadow-tile":   "Flower meadow",
		"flat-tile":     "Flat ground",
	})
	zh.Assets.PartFamilies = mergeMap(zh.Assets.PartFamilies, map[string]string{
		"goods": "货具与其它",
		"camp":  "营地杂件",
		"marks": "旗与图腾",
		"wood":  "木作",
		"fire":  "火",
		"tents": "帐篷",
	})
	enDict.Assets.PartFamilies = mergeMap(enDict.Assets.PartFamilies, map[string]string{
		"goods": "Goods & misc",
		"camp":  "Camp gear",
		"marks": "Flags & totems",
		"wood":  "Woodwork",
		"fire":  "Fire",
		"tents": "Tents",
	})
	zh.Assets.Stage = mergeMap(zh.Assets.Stage, map[string]string{
		"animation":    "施工动画",
		"finished":     "建成",
		"foundation":   "地基",
		"construction": "建造中",
		"label":        "建造阶段与动画",
	})
	enDict.Assets.Stage = mergeMap(enDict.Assets.Stage, map[string]string{
		"animation":    "Construction animation",
		"finished":     "Finished",
		"foundation":   "Foundation",
		"construction": "Under construction",
		"label":        "Build stages and animation",
	})
	zh.Assets.Groups = mergeMap(zh.Assets.Groups, map[string]string{
		"terrain": "地表",
		"parts":   "构件",
	})
	zh.Season.Name = mergeMap(zh.Season.Name, map[string]string{
		"winter-snow": "冬雪",
	})
	zh.Settings.Sections = mergeMap(zh.Settings.Sections, map[string]string{
		"saves":    "保存游戏",
		"dev":      "开发者模式",
		"controls": "操作",
		"audio":    "声音",
	})
	enDict.Assets.Groups = mergeMap(enDict.Assets.Groups, map[string]string{
		"terrain": "Terrain",
		"parts":   "Parts",
	})
	enDict.Season.Name = mergeMap(enDict.Season.Name, map[string]string{
		"winter-snow": "Winter Snow",
	})
	enDict.Settings.Sections = mergeMap(enDict.Settings.Sections, map[string]string{
		"saves":    "Save game",
		"dev":      "Developer mode",
		"controls": "Controls",
		"audio":    "Audio",
	})
	zh.Debug.FPS = "FPS"
	zh.Resources.Less = "收起"
	zh.Resources.More = "更多"
	zh.Settings.Save = "保存游戏"
	zh.Settings.AutoSave = "自动保存"
	zh.Settings.Load = "载入游戏"
	zh.Start.Settings = "游戏设置"
	zh.Start.GithubUrl = "https://github.com/fuxiaohei/tent-and-ember"
	zh.Start.RandomNameHint = "随机换一个地名（不影响种子）"
	enDict.Debug.FPS = "FPS"
	enDict.Resources.Less = "Less"
	enDict.Resources.More = "More"
	enDict.Settings.Save = "Save game"
	enDict.Settings.AutoSave = "Auto-save"
	enDict.Settings.Load = "Load game"
	enDict.Start.Settings = "Game settings"
	enDict.Start.GithubUrl = "https://github.com/fuxiaohei/tent-and-ember"
	enDict.Start.RandomNameHint = "Pick a random name (keeps the seed)"
	zh.Town.PeopleRow = "None"
	enDict.Town.PeopleRow = "None"
	zh.Town.StoresRow = "None"
	enDict.Town.StoresRow = "None"
	zh.Town.StoresSum = "None"
	enDict.Town.StoresSum = "None"
	zh.Town.PeopleSum = "None"
	enDict.Town.PeopleSum = "None"
	zh.Debug.FPS = "FPS"
	enDict.Debug.FPS = "FPS"
	zh.Debug.CountValue = "None"
	enDict.Debug.CountValue = "None"
	zh.Debug.TriangleValue = "None"
	enDict.Debug.TriangleValue = "None"
	zh.Debug.FpsValue = "None"
	enDict.Debug.FpsValue = "None"
	zh.Omen.TownLine = "None"
	enDict.Omen.TownLine = "None"
	zh.Omen.Opening = "None"
	enDict.Omen.Opening = "None"
	zh.Omen.Toast = "None"
	enDict.Omen.Toast = "None"
	zh.Omen.NextYear = "None"
	enDict.Omen.NextYear = "None"
	zh.Omen.ThisYear = "None"
	enDict.Omen.ThisYear = "None"
	zh.Report.DeparturesValue = "None"
	enDict.Report.DeparturesValue = "None"
	zh.Report.FestivalsValue = "None"
	enDict.Report.FestivalsValue = "None"
	zh.Report.PopulationValue = "None"
	enDict.Report.PopulationValue = "None"
	zh.Report.Founded = "None"
	enDict.Report.Founded = "None"
	zh.Report.TradeValue = "None"
	enDict.Report.TradeValue = "None"
	zh.Report.BuildingCount = "None"
	enDict.Report.BuildingCount = "None"
	zh.Petition.Done = "None"
	enDict.Petition.Done = "None"
	zh.Petition.Wish = "None"
	enDict.Petition.Wish = "None"
	zh.Petition.Left = "None"
	enDict.Petition.Left = "None"
	zh.Petition.Fall = "None"
	enDict.Petition.Fall = "None"
	zh.Petition.Want = "None"
	enDict.Petition.Want = "None"
	zh.Petition.Raised = "None"
	enDict.Petition.Raised = "None"
	zh.Guests.Arrived = "None"
	enDict.Guests.Arrived = "None"
	zh.Guests.Waiting = "None"
	enDict.Guests.Waiting = "None"
	zh.Guests.Joined = "None"
	enDict.Guests.Joined = "None"
	zh.Build.CostAria = "None"
	enDict.Build.CostAria = "None"
	zh.Build.UpgradeResidenceHint = "None"
	enDict.Build.UpgradeResidenceHint = "None"
	zh.Build.PeopleAria = "None"
	enDict.Build.PeopleAria = "None"
	zh.Build.WorkersAria = "None"
	enDict.Build.WorkersAria = "None"
	zh.Build.UpgradeGreatHint = "None"
	enDict.Build.UpgradeGreatHint = "None"
	zh.Build.UpgradeHint = "None"
	enDict.Build.UpgradeHint = "None"
	zh.Chronicle.Arrival = "None"
	enDict.Chronicle.Arrival = "None"
	zh.Chronicle.Count = "None"
	enDict.Chronicle.Count = "None"
	zh.Chronicle.Departure = "None"
	enDict.Chronicle.Departure = "None"
	zh.Assets.VillagerCrowd = "None"
	enDict.Assets.VillagerCrowd = "None"
	zh.Assets.Deposits = "None"
	enDict.Assets.Deposits = "None"
	zh.Assets.Stones = "None"
	enDict.Assets.Stones = "None"
	zh.Assets.IconCount = "None"
	enDict.Assets.IconCount = "None"
	zh.Assets.Note = "None"
	enDict.Assets.Note = "None"
	zh.Assets.Group = "None"
	enDict.Assets.Group = "None"
	zh.Assets.IconSection = "None"
	enDict.Assets.IconSection = "None"
	zh.Assets.Trees = "None"
	enDict.Assets.Trees = "None"
	zh.Assets.TrianglesValue = "None"
	enDict.Assets.TrianglesValue = "None"
	zh.CityReport.Completed = "None"
	enDict.CityReport.Completed = "None"
	zh.CityReport.PopulationValue = "None"
	enDict.CityReport.PopulationValue = "None"
	zh.CityReport.BuildingCount = "None"
	enDict.CityReport.BuildingCount = "None"
	zh.CityReport.FestivalsValue = "None"
	enDict.CityReport.FestivalsValue = "None"
	zh.CityReport.TradeValue = "None"
	enDict.CityReport.TradeValue = "None"
	zh.CityReport.DeparturesValue = "None"
	enDict.CityReport.DeparturesValue = "None"
	zh.Villager.SupplyValue = "None"
	enDict.Villager.SupplyValue = "None"
	zh.Festival.Cost = "None"
	enDict.Festival.Cost = "None"
	zh.Festival.Next = "None"
	enDict.Festival.Next = "None"
	zh.Festival.Tomorrow = "None"
	enDict.Festival.Tomorrow = "None"
	zh.Festival.Short = "None"
	enDict.Festival.Short = "None"
	zh.Festival.Opened = "None"
	enDict.Festival.Opened = "None"
	zh.Tile.SupplyBonusValue = "None"
	enDict.Tile.SupplyBonusValue = "None"
	zh.Tile.PauseAria = "None"
	enDict.Tile.PauseAria = "None"
	zh.Tile.StorageAria = "None"
	enDict.Tile.StorageAria = "None"
	zh.Tile.MissingWorkers = "None"
	enDict.Tile.MissingWorkers = "None"
	zh.Tile.ResidentsValue = "None"
	enDict.Tile.ResidentsValue = "None"
	zh.Tile.StorageValue = "None"
	enDict.Tile.StorageValue = "None"
	zh.Tile.RateValue = "None"
	enDict.Tile.RateValue = "None"
	zh.Tile.ResourceItem = "None"
	enDict.Tile.ResourceItem = "None"
	zh.Tile.GrowthValue = "None"
	enDict.Tile.GrowthValue = "None"
	zh.Tile.InventoryValue = "None"
	enDict.Tile.InventoryValue = "None"
	zh.Tile.CropValue = "None"
	enDict.Tile.CropValue = "None"
	zh.Weather.Countdown = "None"
	enDict.Weather.Countdown = "None"
	zh.Weather.Hours = "None"
	enDict.Weather.Hours = "None"
	zh.Weather.Minutes = "None"
	enDict.Weather.Minutes = "None"
	zh.Experience.Hint = "None"
	enDict.Experience.Hint = "None"
	zh.Experience.Aria = "None"
	enDict.Experience.Aria = "None"
	zh.Mood.DepartToast = "None"
	enDict.Mood.DepartToast = "None"
	zh.Mood.LeavingToast = "None"
	enDict.Mood.LeavingToast = "None"
	zh.Trade.Total = "None"
	enDict.Trade.Total = "None"
	zh.Trade.Rate = "None"
	enDict.Trade.Rate = "None"
	zh.Trade.BuyTotal = "None"
	enDict.Trade.BuyTotal = "None"
	zh.Goals.Aria = "None"
	enDict.Goals.Aria = "None"
	zh.Goals.Toast = "None"
	enDict.Goals.Toast = "None"
	zh.Timeline.CalendarValue = "None"
	enDict.Timeline.CalendarValue = "None"
	zh.Timeline.Speed = "None"
	enDict.Timeline.Speed = "None"
	zh.Timeline.ClockValue = "None"
	enDict.Timeline.ClockValue = "None"
	zh.Resources.ItemAria = "None"
	enDict.Resources.ItemAria = "None"
	zh.Cart.DeliveredAria = "None"
	enDict.Cart.DeliveredAria = "None"
	zh.Population.JobsAria = "None"
	enDict.Population.JobsAria = "None"
	zh.Harvest.GatheredAria = "None"
	enDict.Harvest.GatheredAria = "None"
	zh.Toolbar.ZoomValue = "None"
	enDict.Toolbar.ZoomValue = "None"
	zh.Experience.Toast = mergeMap(zh.Experience.Toast, map[string]string{
		"camp":     "None",
		"petition": "None",
		"starve":   "None",
		"tech":     "None",
		"festival": "None",
		"daily":    "None",
		"market":   "None",
		"upkeep":   "None",
	})
	enDict.Experience.Toast = mergeMap(enDict.Experience.Toast, map[string]string{
		"camp":     "None",
		"petition": "None",
		"starve":   "None",
		"tech":     "None",
		"festival": "None",
		"daily":    "None",
		"market":   "None",
		"upkeep":   "None",
	})
	zh.Assets.CropName = mergeMap(zh.Assets.CropName, map[string]string{
		"harvested": "已收获",
		"label":     "作物茬口",
		"sown":      "已播种",
		"ripe":      "成熟",
		"growing":   "生长中",
	})
	enDict.Assets.CropName = mergeMap(enDict.Assets.CropName, map[string]string{
		"harvested": "Harvested",
		"label":     "Crop stage",
		"sown":      "Sown",
		"ripe":      "Ripe",
		"growing":   "Growing",
	})
	zh.Assets.StageName = mergeMap(zh.Assets.StageName, map[string]string{
		"foundation":   "地基",
		"animation":    "施工动画",
		"finished":     "建成",
		"construction": "建造中",
	})
	enDict.Assets.StageName = mergeMap(enDict.Assets.StageName, map[string]string{
		"foundation":   "Foundation",
		"animation":    "Construction animation",
		"finished":     "Finished",
		"construction": "Under construction",
	})
	zh.Start.Terrain = mergeMap(zh.Start.Terrain, map[string]string{
		"stone":    "多石",
		"standard": "标准",
		"forest":   "多林",
		"label":    "地形",
		"lake":     "多湖",
	})
	enDict.Start.Terrain = mergeMap(enDict.Start.Terrain, map[string]string{
		"stone":    "Rocky",
		"standard": "Standard",
		"forest":   "Forest",
		"label":    "Terrain",
		"lake":     "Lakes",
	})
	zh.Build.UpgradeNeed.NoAnnex = "营地旁边要有一个空格"
	zh.Trade.Locked = mergeMap(zh.Trade.Locked, map[string]string{"noCaravan": "等商队来"})
	zh.Assets.CropName = mergeMap(zh.Assets.CropName, map[string]string{"harvested": "已收获"})
	zh.Assets.CropName = mergeMap(zh.Assets.CropName, map[string]string{"sown": "已播种"})
	zh.Trade.Locked = mergeMap(zh.Trade.Locked, map[string]string{"noMarket": "先建一座市场"})
	zh.Build.UpgradeNeed.NotFinished = "营地还没建好"
	zh.Assets.StageName = mergeMap(zh.Assets.StageName, map[string]string{"animation": "施工动画"})
	zh.Assets.StageName = mergeMap(zh.Assets.StageName, map[string]string{"construction": "建造中"})
	zh.Assets.CropName = mergeMap(zh.Assets.CropName, map[string]string{"ripe": "成熟"})
	zh.Assets.StageName = mergeMap(zh.Assets.StageName, map[string]string{"foundation": "地基"})
	zh.Assets.CropName = mergeMap(zh.Assets.CropName, map[string]string{"growing": "生长中"})
	zh.Assets.StageName = mergeMap(zh.Assets.StageName, map[string]string{"finished": "建成"})
	zh.Goals.Age3 = "完成 AGE III 目标就能建城"
	zh.Goals.Age3Title = "AGE III"
	zh.Goals.Age3Done = "建城完成"
	zh.Goals.Age1 = "经验攒满就能升级营地"
	zh.Goals.Age2 = "经验攒满就能建镇"
	enDict.Build.UpgradeNeed.NoAnnex = "Needs a free hex beside the camp"
	enDict.Trade.Locked = mergeMap(enDict.Trade.Locked, map[string]string{"noCaravan": "Wait for the caravan"})
	enDict.Assets.CropName = mergeMap(enDict.Assets.CropName, map[string]string{"harvested": "Harvested"})
	enDict.Assets.CropName = mergeMap(enDict.Assets.CropName, map[string]string{"sown": "Sown"})
	enDict.Trade.Locked = mergeMap(enDict.Trade.Locked, map[string]string{"noMarket": "Build a market first"})
	enDict.Build.UpgradeNeed.NotFinished = "Camp still under construction"
	enDict.Assets.StageName = mergeMap(enDict.Assets.StageName, map[string]string{"animation": "Construction animation"})
	enDict.Assets.StageName = mergeMap(enDict.Assets.StageName, map[string]string{"construction": "Under construction"})
	enDict.Assets.CropName = mergeMap(enDict.Assets.CropName, map[string]string{"ripe": "Ripe"})
	enDict.Assets.StageName = mergeMap(enDict.Assets.StageName, map[string]string{"foundation": "Foundation"})
	enDict.Assets.CropName = mergeMap(enDict.Assets.CropName, map[string]string{"growing": "Growing"})
	enDict.Assets.StageName = mergeMap(enDict.Assets.StageName, map[string]string{"finished": "Finished"})
	enDict.Goals.Age3 = "Complete the AGE III goals to finish the town"
	enDict.Goals.Age3Title = "AGE III"
	enDict.Goals.Age3Done = "Town complete"
	enDict.Goals.Age1 = "Fill the experience bar to upgrade the camp"
	enDict.Goals.Age2 = "Fill the experience bar to found the town"
}

func mergeMap(base, add map[string]string) map[string]string {
	if base == nil {
		base = map[string]string{}
	}
	for k, v := range add {
		base[k] = v
	}
	return base
}

func mergeMap2(base, add map[string][]string) map[string][]string {
	if base == nil {
		base = map[string][]string{}
	}
	for k, v := range add {
		base[k] = v
	}
	return base
}
