package i18n

// dictionaries57.go：5.7-1 i18n 全表补全（对照 TS src/strings 逐 key 对账生成，
// 值逐字取自 v0.4.0 冻结拷贝 zh-CN.ts / en.ts）：5.8/5.9 面的预置文案（目标条/镇志/
// 建镇总结/照片模式等）+ 各段散键。fn 键（插值文案）落 XxxFmt 模板（%v 依 TS 参数序，
// 乱序用 %[n]v）。init 填充是为批量迁移的编排选择，语义与 dictionaries.go 字面量等同。

// 新段类型（TS strings 对应段）。

// CartStrings 是 cart 段（TS strings.cart）。
type CartStrings struct {
	DeliveredAria    string // cart.deliveredAria（P9.5）
	DeliveredAriaFmt string // cart.deliveredAria
}

// ChronicleStrings 是 chronicle 段（TS strings.chronicle）。
type ChronicleStrings struct {
	Arrival      string // chronicle.arrival（P9.5）
	Count        string // chronicle.count（P9.5）
	Departure    string // chronicle.departure（P9.5）
	Age1         string // chronicle.age1
	Age2         string // chronicle.age2
	Age3         string // chronicle.age3
	ArrivalFmt   string // chronicle.arrival
	CountFmt     string // chronicle.count
	DepartureFmt string // chronicle.departure
	Done         string // chronicle.done
	Events       string // chronicle.events
	Pending      string // chronicle.pending
	Title        string // chronicle.title
}

// ConsumptionStrings 是 consumption 段（TS strings.consumption）。
type ConsumptionStrings struct {
	NoFood       string // consumption.noFood
	NoFoodOrWood string // consumption.noFoodOrWood
	NoWood       string // consumption.noWood
}

// GoalsStrings 是 goals 段（TS strings.goals）。
type GoalsStrings struct {
	Aria       string              // goals.aria（P9.5）
	Toast      string              // goals.toast（P9.5）
	AriaPrefix string              // goals.aria 前缀："目标："/"Goal: "
	AriaXP     string              // goals.aria 经验后缀：" 经验"/" experience"
	Camp       string              // goals.camp
	Founded    string              // goals.founded
	Label      string              // goals.label
	ToastFmt   string              // goals.toast
	Age1       string              // goals.age.1
	Age2       string              // goals.age.2
	Age3       string              // goals.age.3
	Age3Done   string              // goals.age3.done
	Age3Tasks  []string            // goals.age3.tasks（旧占位保留）
	Age3Title  string              // goals.age3.title
	Age4Tasks  []string            // goals.age4.tasks
	Age4Title  string              // goals.age4.title
	Name       map[string]string   // 28 键：goals（v0.4.16 AGE III 按生产线路十条）
	Intro      map[string][]string // 任务介绍行（P9.4 左栏，多行）
	CampIntro  []string            // 放下营地的介绍（P9.4，不是清单行）
}

// CityReportStrings 是建城总结弹框文案（TS strings.cityReport）。
type CityReportStrings struct {
	Completed          string // cityReport.completed（P9.5）
	PopulationValue    string // cityReport.populationValue（P9.5）
	BuildingCount      string // cityReport.buildingCount（P9.5）
	FestivalsValue     string // cityReport.festivalsValue（P9.5）
	TradeValue         string // cityReport.tradeValue（P9.5）
	DeparturesValue    string // cityReport.departuresValue（P9.5）
	Title              string // cityReport.title
	CompletedFmt       string // cityReport.completed
	Population         string
	PopulationValueFmt string
	Buildings          string
	BuildingCountFmt   string
	Milestones         string
	Trade              string
	TradeValueFmt      string
	Festivals          string
	FestivalsValueFmt  string
	Departures         string
	DeparturesValueFmt string
	Continue           string
	ImageAlt           string
	Placeholder        string
}

// PhotoStrings 是 photo 段（TS strings.photo）。
type PhotoStrings struct {
	Capture   string            // photo.capture
	Exit      string            // photo.exit
	Failed    string            // photo.failed
	Label     string            // photo.label
	Phase     string            // photo.phase
	PhaseName map[string]string // 4 键：photo
}

// RenderStrings 是 render 段（TS strings.render）。
type RenderStrings struct {
	Unsupported string // render.unsupported
}

// ReportStrings 是 report 段（TS strings.report）。
type ReportStrings struct {
	DeparturesValue    string // report.departuresValue（P9.5）
	FestivalsValue     string // report.festivalsValue（P9.5）
	PopulationValue    string // report.populationValue（P9.5）
	Founded            string // report.founded（P9.5）
	TradeValue         string // report.tradeValue（P9.5）
	BuildingCount      string // report.buildingCount（P9.5）
	BuildingCountFmt   string // report.buildingCount
	Buildings          string // report.buildings
	Continue           string // report.continue
	Departures         string // report.departures
	DeparturesValueFmt string // report.departuresValue
	Festivals          string // report.festivals
	FestivalsValueFmt  string // report.festivalsValue
	FoundedFmt         string // report.founded
	ImageAlt           string // report.imageAlt
	Milestones         string // report.milestones
	Placeholder        string // report.placeholder
	Population         string // report.population
	PopulationValueFmt string // report.populationValue
	Title              string // report.title
	Trade              string // report.trade
	TradeValueFmt      string // report.tradeValue
}

func init() {
	// —— assets 散键 ——
	zhCN.Assets.Back = "回到 Tent & Ember"
	zhCN.Assets.CaravanCampCrew = "1 顶帐篷、1 处篝火、2 头驮驴"
	zhCN.Assets.CaravanCrew = "2 头驮驴、2 个村民"
	zhCN.Assets.DepositsFmt = "%v 处矿点"
	zhCN.Assets.Gallery = "素材列表"
	zhCN.Assets.GroupFmt = "%v（%v）"
	zhCN.Assets.IconCountFmt = "%v 个图标"
	zhCN.Assets.IconSectionFmt = "图标 · %v"
	zhCN.Assets.Icons = "图标"
	zhCN.Assets.Label = "素材页"
	zhCN.Assets.NoteFmt = "%v —— %v"
	zhCN.Assets.Open = "素材页 —— 在新标签页打开"
	zhCN.Assets.Restore = "还原"
	zhCN.Assets.SmokePlay = "放烟"
	zhCN.Assets.SmokeStop = "停烟"
	zhCN.Assets.StonesFmt = "%v 块石头"
	zhCN.Assets.Title = "素材"
	zhCN.Assets.ToDay = "切到白天"
	zhCN.Assets.ToGrownForest = "显示成林"
	zhCN.Assets.ToNight = "切到夜晚"
	zhCN.Assets.ToSaplings = "显示幼林"
	zhCN.Assets.TreesFmt = "%v 棵树"
	zhCN.Assets.Triangles = "三角形"
	zhCN.Assets.TrianglesValueFmt = "三角形：%v"
	zhCN.Assets.Views = "四个角度：45°、135°、225°、315°"
	zhCN.Assets.VillagerCrowdFmt = "%v 个村民"
	zhCN.Assets.Zoom = "放大"
	zhCN.Assets.CropLabel = "作物茬口"
	zhCN.Assets.CropName = map[string]string{"growing": "生长中", "harvested": "已收获", "ripe": "成熟", "sown": "已播种"}
	zhCN.Assets.Fields = map[string]string{"berry-field": "浆果田", "cabbage-field": "卷心菜田", "corn-field": "玉米田", "wheat-field": "小麦田"}
	zhCN.Assets.Groups = map[string]string{"buildings": "建筑", "fields": "田地", "resources": "资源", "villagers": "村民"}
	zhCN.Assets.IconGroups = map[string]string{"buildings": "建筑", "general": "一般", "resources": "资源", "tech": "科技"}
	zhCN.Assets.StageLabel = "建造阶段"
	zhCN.Assets.StageName = map[string]string{"construction": "建造中", "finished": "建成", "foundation": "地基"}
	zhCN.Assets.Villagers = map[string]string{"villagers": "村民", "villagers-build": "建造", "villagers-caravan-camp": "商队扎营", "villagers-caravan-rest": "商队歇脚", "villagers-caravan-walk": "商队赶路", "villagers-cart": "推车", "villagers-chop": "伐木", "villagers-clay": "挖黏土", "villagers-fish": "钓鱼", "villagers-harvest": "摘果", "villagers-quarry": "采石", "villagers-walk": "走路"}
	en.Assets.Back = "Back to Tent & Ember"
	en.Assets.CaravanCampCrew = "1 tent, 1 campfire, 2 donkeys"
	en.Assets.CaravanCrew = "2 donkeys, 2 villagers"
	en.Assets.DepositsFmt = "%v deposits"
	en.Assets.Gallery = "Asset list"
	en.Assets.GroupFmt = "%v (%v)"
	en.Assets.IconCountFmt = "%v icons"
	en.Assets.IconSectionFmt = "Icons · %v"
	en.Assets.Icons = "Icons"
	en.Assets.Label = "Assets page"
	en.Assets.NoteFmt = "%v — %v"
	en.Assets.Open = "Assets — opens in a new tab"
	en.Assets.Restore = "Restore"
	en.Assets.SmokePlay = "Play the smoke"
	en.Assets.SmokeStop = "Stop the smoke"
	en.Assets.StonesFmt = "%v stones"
	en.Assets.Title = "Assets"
	en.Assets.ToDay = "Switch to day"
	en.Assets.ToGrownForest = "Show as grown trees"
	en.Assets.ToNight = "Switch to night"
	en.Assets.ToSaplings = "Show as saplings"
	en.Assets.TreesFmt = "%v trees"
	en.Assets.Triangles = "Triangles"
	en.Assets.TrianglesValueFmt = "Triangles: %v"
	en.Assets.Views = "Four angles: 45°, 135°, 225°, 315°"
	en.Assets.VillagerCrowdFmt = "%v villagers"
	en.Assets.Zoom = "Expand"
	en.Assets.CropLabel = "Crop stage"
	en.Assets.CropName = map[string]string{"growing": "Growing", "harvested": "Harvested", "ripe": "Ripe", "sown": "Sown"}
	en.Assets.Fields = map[string]string{"berry-field": "Berry field", "cabbage-field": "Cabbage field", "corn-field": "Corn field", "wheat-field": "Wheat field"}
	en.Assets.Groups = map[string]string{"buildings": "Buildings", "fields": "Fields", "resources": "Resources", "villagers": "Villagers"}
	en.Assets.IconGroups = map[string]string{"buildings": "Buildings", "general": "General", "resources": "Resources", "tech": "Tech"}
	en.Assets.StageLabel = "Build stage"
	en.Assets.StageName = map[string]string{"construction": "Under construction", "finished": "Finished", "foundation": "Foundation"}
	en.Assets.Villagers = map[string]string{"villagers": "Villager crowd", "villagers-build": "Building", "villagers-caravan-camp": "Caravan camp", "villagers-caravan-rest": "Caravan resting", "villagers-caravan-walk": "Caravan walking", "villagers-cart": "Hauling a cart", "villagers-chop": "Chopping wood", "villagers-clay": "Digging clay", "villagers-fish": "Fishing", "villagers-harvest": "Picking berries", "villagers-quarry": "Quarrying", "villagers-walk": "Walking"}
	// —— build 散键 ——
	zhCN.Build.CostAriaFmt = "%v %v"
	zhCN.Build.PausedAria = "生产已暂停"
	zhCN.Build.PeopleAriaFmt = "可住 %v 人"
	zhCN.Build.Stalled = "没有工人"
	zhCN.Build.StalledAria = "这座建筑没有工人"
	zhCN.Build.UpgradeGreatHintFmt = "EXP %v · 木头 %v · 石头 %v · 食物 %v · 木板 %v"
	zhCN.Build.WorkersAriaFmt = "%v 个工人"
	zhCN.Build.MenuDev = "开发中"
	en.Build.CostAriaFmt = "%v %v"
	en.Build.PausedAria = "Production paused"
	en.Build.PeopleAriaFmt = "Housing for %v"
	en.Build.Stalled = "No workers"
	en.Build.StalledAria = "This building has no workers"
	en.Build.UpgradeGreatHintFmt = "EXP %v · Wood %v · Stone %v · Food %v · Plank %v"
	en.Build.WorkersAriaFmt = "%v workers"
	en.Build.MenuDev = "In development"
	// —— cart ——
	zhCN.Cart = CartStrings{
		DeliveredAriaFmt: "送达 %v %v",
	}
	en.Cart = CartStrings{
		DeliveredAriaFmt: "%v delivered: %v",
	}
	// —— chronicle ——
	zhCN.Chronicle = ChronicleStrings{
		Age1:         "AGE I",
		Age2:         "AGE II",
		Age3:         "AGE III",
		ArrivalFmt:   "%v 迁入了",
		CountFmt:     "%v / %v",
		DepartureFmt: "%v 离乡了",
		Done:         "已达成",
		Events:       "大事记",
		Pending:      "未达成",
		Title:        "镇志",
	}
	en.Chronicle = ChronicleStrings{
		Age1:         "AGE I",
		Age2:         "AGE II",
		Age3:         "AGE III",
		ArrivalFmt:   "%v moved in",
		CountFmt:     "%v of %v",
		DepartureFmt: "%v departed",
		Done:         "Done",
		Events:       "Events",
		Pending:      "Not yet",
		Title:        "Chronicle",
	}
	// —— consumption ——
	zhCN.Consumption = ConsumptionStrings{
		NoFood:       "没有食物",
		NoFoodOrWood: "没有食物和木头",
		NoWood:       "没有木头",
	}
	en.Consumption = ConsumptionStrings{
		NoFood:       "No food",
		NoFoodOrWood: "No food or wood",
		NoWood:       "No wood",
	}
	// —— debug 散键 ——
	zhCN.Debug.MapPage = "地图页 —— 在新标签页打开"
	en.Debug.MapPage = "Map preview — opens in a new tab"
	// —— experience 散键 ——
	zhCN.Experience.ToastCampFmt = "经验 %v：放下营地"
	zhCN.Experience.ToastDailyFmt = "经验 %v：平安度过一天"
	zhCN.Experience.ToastFestivalFmt = "经验 %v：节庆"
	zhCN.Experience.ToastMarketFmt = "经验 %v：市场建成"
	zhCN.Experience.ToastPetitionFmt = "经验 %v：实现愿望"
	zhCN.Experience.ToastStarveFmt = "经验 %v：断粮"
	zhCN.Experience.ToastTechFmt = "经验 %v：解锁科技"
	zhCN.Experience.ToastUpkeepFmt = "经验 %v：欠维护费"
	en.Experience.ToastCampFmt = "Experience %v — base camp placed"
	en.Experience.ToastDailyFmt = "Experience %v — peaceful day"
	en.Experience.ToastFestivalFmt = "Experience %v — festival"
	en.Experience.ToastMarketFmt = "Experience %v — market built"
	en.Experience.ToastPetitionFmt = "Experience %v — wish granted"
	en.Experience.ToastStarveFmt = "Experience %v — starvation"
	en.Experience.ToastTechFmt = "Experience %v — technology unlocked"
	en.Experience.ToastUpkeepFmt = "Experience %v — unpaid upkeep"
	// —— festival 散键 ——
	zhCN.Festival.Missed = "今年的节就这么过了"
	zhCN.Festival.OpenedFmt = "%v开席"
	zhCN.Festival.TomorrowFmt = "明天是%v，还来得及确认"
	en.Festival.Missed = "The festival passed unheld this year"
	en.Festival.OpenedFmt = "The %v begins"
	en.Festival.TomorrowFmt = "Tomorrow is the %v — there is still time to confirm"
	// —— goals ——
	zhCN.Goals = GoalsStrings{
		AriaPrefix: "目标：",
		AriaXP:     " 经验",
		Camp:       "选一格放下营地",
		Founded:    "镇志",
		Label:      "目标",
		ToastFmt:   "目标达成：%v · 经验 %v",
		Age1:       "经验攒满就能升级营地",
		Age2:       "经验攒满就能建镇",
		Age3:       "完成 AGE III 目标就能建城",
		Age3Done:   "建城完成",
		Age3Tasks:  []string{"建造采土场", "研究拓土科技"},
		Age3Title:  "AGE III",
		Age4Tasks:  []string{"建造镇公所", "研究机械科技"},
		Age4Title:  "AGE IV",
		Name: map[string]string{
			"coin-purse": "攒下金币", "first-delivery": "收到第一车货", "first-trade": "做成第一笔交易",
			"fishery": "建一座渔场", "grand-festival": "一年一节", "lumber-camp": "建一座伐木场",
			"people-grown": "让镇子多住些人", "plank-stock": "囤够木板", "plantation": "建一座种植园",
			"quarry": "建一座采石场", "residence": "建一座居住营地", "sawmill": "建一座锯木厂",
			"smoked-stock": "囤够熏鱼", "smokehouse": "建一座熏鱼坊", "warehouse": "建一座仓库",
			"winter-clean": "平安过冬", "winter-stock": "备齐过冬的口粮", "wood-stock": "囤够木头",
			"new-land": "开出第二块土地", "migrant-camp": "建一座迁移者营地",
			"clay-pit": "建一座采土场", "iron-mine": "建一座采矿场",
			"brick-kiln": "建一座砖窑", "workshop": "建一座工坊",
			"brick-stock": "囤够石砖", "tool-stock": "囤够工具",
			"stone-residence": "建一座石院居所", "machinery": "研究机械科技",
		},
	}
	en.Goals = GoalsStrings{
		AriaPrefix: "Goal: ",
		AriaXP:     " experience",
		Camp:       "Place your camp",
		Founded:    "Chronicle",
		Label:      "Goal",
		ToastFmt:   "Goal reached: %v · Experience %v",
		Age1:       "Fill the experience bar to upgrade the camp",
		Age2:       "Fill the experience bar to found the town",
		Age3:       "Complete the AGE III goals to finish the town",
		Age3Done:   "Town complete",
		Age3Tasks:  []string{"Build the clay pit", "Research the land tech"},
		Age3Title:  "AGE III",
		Age4Tasks:  []string{"Build the town hall", "Research the machinery tech"},
		Age4Title:  "AGE IV",
		Name: map[string]string{
			"coin-purse": "Save up coins", "first-delivery": "Receive the first cart delivery",
			"first-trade": "Make your first trade", "fishery": "Build a fishery",
			"grand-festival": "One festival a year", "lumber-camp": "Build a lumber camp",
			"people-grown": "Grow the population", "plank-stock": "Stockpile planks",
			"plantation": "Build a plantation", "quarry": "Build a quarry",
			"residence": "Build a residence", "sawmill": "Build a sawmill",
			"smoked-stock": "Stockpile smoked fish", "smokehouse": "Build a smokehouse",
			"warehouse": "Build a warehouse", "winter-clean": "Get through winter without shortage",
			"winter-stock": "Stock enough food for winter", "wood-stock": "Stockpile wood",
			"new-land": "Open the second parcel", "migrant-camp": "Build a migrant camp",
			"clay-pit": "Build a clay pit", "iron-mine": "Build an iron mine",
			"brick-kiln": "Build a brick kiln", "workshop": "Build a workshop",
			"brick-stock": "Stockpile bricks", "tool-stock": "Stockpile tools",
			"stone-residence": "Build a stone residence", "machinery": "Research the machinery tech",
		},
	}
	// —— guests 散键 ——
	zhCN.Guests.ArrivedFmt = "门口来了 %v 个人"
	zhCN.Guests.BubbleAria = "有新人在等答复"
	zhCN.Guests.Gone = "门口的新人等不到答复，走了"
	zhCN.Guests.JoinedFmt = "%v 来镇上了"
	en.Guests.ArrivedFmt = "%v visitors arrived at the gate"
	en.Guests.BubbleAria = "Visitors are waiting for an answer"
	en.Guests.Gone = "The visitors left without an answer"
	en.Guests.JoinedFmt = "%v moved in"
	// —— harvest 散键 ——
	zhCN.Harvest.DepletedAria = "附近没有可采的资源了"
	zhCN.Harvest.GatheredAriaFmt = "%v +%v"
	en.Harvest.DepletedAria = "No resource left to harvest nearby"
	en.Harvest.GatheredAriaFmt = "%v +%v"
	// —— mood 散键 ——
	zhCN.Mood.DepartToastFmt = "%v 离乡了"
	zhCN.Mood.LeavingAria = "有村民想离开"
	zhCN.Mood.LeavingToastFmt = "%v 想离开了"
	en.Mood.DepartToastFmt = "%v departed"
	en.Mood.LeavingAria = "A villager wants to leave"
	en.Mood.LeavingToastFmt = "%v wants to leave"
	// —— omen 散键 ——
	zhCN.Omen.NextYearFmt = "明年%v天"
	zhCN.Omen.OpeningFmt = "今年年景：%v"
	zhCN.Omen.ThisYearFmt = "今年%v天"
	zhCN.Omen.ToastFmt = "入%v了 · %v：%v"
	en.Omen.NextYearFmt = "Next %v"
	en.Omen.OpeningFmt = "This year's omen: %v"
	en.Omen.ThisYearFmt = "This %v"
	en.Omen.ToastFmt = "%v begins · %v: %v"
	// —— petition 散键 ——
	zhCN.Petition.BubbleAria = "愿望"
	zhCN.Petition.DoneFmt = "%v 的愿望实现了"
	zhCN.Petition.FallFmt = "%v 的愿望落空了"
	zhCN.Petition.LeftFmt = "%v 天"
	zhCN.Petition.LeftOneFmt = "%v 天"
	zhCN.Petition.RaisedFmt = "%v 想要：%v"
	zhCN.Petition.WantFmt = "%v 想要：%v · 还剩 %v"
	en.Petition.BubbleAria = "A wish"
	en.Petition.DoneFmt = "%v's wish came true"
	en.Petition.FallFmt = "%v's wish went unfulfilled"
	en.Petition.LeftFmt = "%v days"
	en.Petition.LeftOneFmt = "%v day"
	en.Petition.LeftOneFmt = "%v day"
	zhCN.Petition.LeftOneFmt = "%v 天"
	en.Petition.RaisedFmt = "%v wants: %v"
	en.Petition.WantFmt = "%v wants: %v · %v left"
	// —— photo ——
	zhCN.Photo = PhotoStrings{
		Capture:   "拍照",
		Exit:      "退出",
		Failed:    "存不下照片",
		Label:     "照片模式",
		Phase:     "时段",
		PhaseName: map[string]string{"dawn": "清晨", "day": "白天", "dusk": "黄昏", "night": "夜晚"},
	}
	en.Photo = PhotoStrings{
		Capture:   "Capture",
		Exit:      "Exit",
		Failed:    "Save failed",
		Label:     "Photo mode",
		Phase:     "Time of day",
		PhaseName: map[string]string{"dawn": "Dawn", "day": "Day", "dusk": "Dusk", "night": "Night"},
	}
	// —— render ——
	zhCN.Render = RenderStrings{
		Unsupported: "这个浏览器不支持 WebGPU —— 无法渲染场景",
	}
	en.Render = RenderStrings{
		Unsupported: "WebGPU is not supported in this browser — cannot render the scene",
	}
	// —— report ——
	zhCN.Report = ReportStrings{
		BuildingCountFmt:   "%v × %v",
		Buildings:          "建筑",
		Continue:           "继续",
		Departures:         "离乡",
		DeparturesValueFmt: "%v 人",
		Festivals:          "节庆",
		FestivalsValueFmt:  "%v 场",
		FoundedFmt:         "%v · 第 %v 天",
		ImageAlt:           "建镇纪念图",
		Milestones:         "里程碑",
		Placeholder:        "建镇纪念图",
		Population:         "人口",
		PopulationValueFmt: "%v 人",
		Title:              "建镇了",
		Trade:              "贸易总额",
		TradeValueFmt:      "%v 金币",
	}
	en.Report = ReportStrings{
		BuildingCountFmt:   "%v × %v",
		Buildings:          "Buildings",
		Continue:           "Continue",
		Departures:         "Departures",
		DeparturesValueFmt: "%v left",
		Festivals:          "Festivals",
		FestivalsValueFmt:  "%v held",
		FoundedFmt:         "%v · Day %v",
		ImageAlt:           "Founding portrait",
		Milestones:         "Milestones",
		Placeholder:        "Founding portrait",
		Population:         "Population",
		PopulationValueFmt: "%v people",
		Title:              "Town founded",
		Trade:              "Trade value",
		TradeValueFmt:      "%v coins",
	}
	// —— save 散键 ——
	zhCN.Save.SlotManual1 = "手动存档 1"
	zhCN.Save.SlotManual2 = "手动存档 2"
	en.Save.SlotManual1 = "Manual save 1"
	en.Save.SlotManual2 = "Manual save 2"
	// —— cityReport ——
	zhCN.CityReport = CityReportStrings{
		Title: "建城总结", CompletedFmt: "%v · 第 %v 天",
		Population: "人口", PopulationValueFmt: "%v 人",
		Buildings: "建筑", BuildingCountFmt: "%v × %v",
		Milestones: "里程碑",
		Trade:      "贸易总额", TradeValueFmt: "%v 金币",
		Festivals: "节庆", FestivalsValueFmt: "%v 场",
		Departures: "离乡", DeparturesValueFmt: "%v 人",
		Continue: "继续经营", ImageAlt: "镇子照片", Placeholder: "镇子照片",
	}
	en.CityReport = CityReportStrings{
		Title: "Town complete", CompletedFmt: "%v · Day %v",
		Population: "Population", PopulationValueFmt: "%v people",
		Buildings: "Buildings", BuildingCountFmt: "%v × %v",
		Milestones: "Milestones",
		Trade:      "Trade value", TradeValueFmt: "%v coins",
		Festivals: "Festivals", FestivalsValueFmt: "%v held",
		Departures: "Departures", DeparturesValueFmt: "%v left",
		Continue: "Keep going", ImageAlt: "Town portrait", Placeholder: "Town portrait",
	}
	// —— timeline 散键 ——
	zhCN.Timeline.CalendarShortFmt = "%v · 第%v年"
	zhCN.Timeline.Collapse = "收起"
	zhCN.Timeline.DayNightOff = "日夜交替：关（定格白天）"
	zhCN.Timeline.DayNightOn = "日夜交替：开"
	zhCN.Timeline.Expand = "展开"
	zhCN.Timeline.WeatherFlowOff = "天气变化：关（定格晴天）"
	zhCN.Timeline.WeatherFlowOn = "天气变化：开"
	en.Timeline.CalendarShortFmt = "%v · Y%v"
	en.Timeline.Collapse = "Collapse"
	en.Timeline.DayNightOff = "Day/night cycle: off (stays daylight)"
	en.Timeline.DayNightOn = "Day/night cycle: on"
	en.Timeline.Expand = "Expand"
	en.Timeline.WeatherFlowOff = "Weather changes: off (stays sunny)"
	en.Timeline.WeatherFlowOn = "Weather changes: on"
	// —— trade 散键 ——
	zhCN.Trade.LockedNoCaravan = "等商队来"
	zhCN.Trade.LockedNoMarket = "先建一座市场"
	zhCN.Trade.OrderToastFmt = "订单成交：%v · 经验 %v"
	zhCN.Trade.TechDev = "科技开发中"
	en.Trade.LockedNoCaravan = "Wait for the caravan"
	en.Trade.LockedNoMarket = "Build a market first"
	en.Trade.OrderToastFmt = "Order filled: %v · Experience %v"
	en.Trade.TechDev = "In development"
	// —— weather 散键 ——
	zhCN.Weather.Paused = "暂停"
	en.Weather.Paused = "Paused"
}
