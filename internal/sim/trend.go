package sim

// trend.go（TS core/trend 1:1）：资源趋势的「持有量」：仓储里 + 生产建筑场里 +
// 还没卸货的车里 + 成熟田里没采的。
// 只看仓储会让趋势卡在送货车到达的那一刻；把场里的存量和在途车算进来，
// 生产一开始就能看到上升，装车 / 到货只是换了存放位置，不会误报成涨落。
// 成熟田的产量同理：熟了就该看得见，采进种植园库存后改记在库存上，不重复。

// addKind 是给某一类资源加一点持有量；非正数不动（原样交回）。
func addKind(stock ResourceStock, kind string, amount float64) ResourceStock {
	if !(amount > 0) {
		return stock
	}
	return stock.With(kind, stock.At(kind)+amount)
}

// TotalHeldResources 是仓储合计 + 每座生产建筑场里的存量 + 锯木厂与熏鱼坊的
// 原料与产品 + 未卸货的车 + 成熟田未采的产量；已卸货返程的车不重复算。
func TotalHeldResources(storage ResourceStock, sites []BuildSite, harvests []SiteHarvest, farms []PlantationFarm, sawmills []SawmillWork, smokehouses []SmokehouseWork, carts []CartTrip) ResourceStock {
	total := storage

	for _, harvest := range harvests {
		var site *BuildSite
		for i := range sites {
			if SameCoord(&sites[i].Coord, &harvest.Camp) {
				site = &sites[i]
				break
			}
		}
		if site == nil {
			continue
		}
		spec, ok := GatherSpecs[site.Building]
		if !ok {
			continue
		}
		total = addKind(total, spec.Resource, harvest.Stored)
	}
	for _, mill := range sawmills {
		total = addKind(total, "wood", mill.Raw)
		total = addKind(total, "plank", mill.Stored)
	}
	for _, shop := range smokehouses {
		total = addKind(total, "wood", shop.RawWood)
		total = addKind(total, "fish", shop.RawFish)
		total = addKind(total, "smoked-fish", shop.Stored)
	}
	for _, farm := range farms {
		total = addKind(total, "food", farm.Stored)
		for _, field := range farm.Fields {
			if stage, ok := FieldStageOf(field); ok && stage == "ripe" {
				total = addKind(total, "food", FieldRemainingOf(field))
			}
		}
	}
	for _, trip := range carts {
		if !trip.Delivered {
			total = addKind(total, trip.Kind, trip.Load)
		}
	}
	return total
}
