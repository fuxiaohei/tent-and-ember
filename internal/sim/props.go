package sim

// 地图上的活物（TS core/hex/props 1:1）：树与石头的位置 + 格子资源合计。

// MapProps 是地图活物：树、石头与新土地矿点。
type MapProps struct {
	Trees    []TreePlacement    `json:"trees"`
	Rocks    []RockPlacement    `json:"rocks"`
	Deposits []DepositPlacement `json:"deposits"`
}

// BuildMapProps 树按覆盖长，石头按地形摆。
func BuildMapProps(terrain *TerrainMap, seed uint32, covers *ordMap[TreeCover]) MapProps {
	return MapProps{
		Trees:    BuildTrees(terrain, seed, covers),
		Rocks:    BuildRocks(terrain, seed),
		Deposits: []DepositPlacement{},
	}
}

// TileResources 是一格的资源合计。
type TileResources struct {
	Wood  int
	Stone int
	// Clay / Iron 是黏土 / 铁矿石矿点的余量；没矿点是 0。
	Clay int
	Iron int
	Fish struct{ Current, Cap int }
}

// TileWoodOf 是这一格的木头总量。
func TileWoodOf(props *MapProps, coord TileCoord) int {
	wood := 0
	for _, tree := range props.Trees {
		if SameCoord(&tree.TileCoord, &coord) {
			wood += tree.Wood
		}
	}
	return wood
}

// TileStoneOf 是这一格的石头总量。
func TileStoneOf(props *MapProps, coord TileCoord) int {
	stone := 0
	for _, rock := range props.Rocks {
		if SameCoord(&rock.TileCoord, &coord) {
			stone += rock.Stone
		}
	}
	return stone
}

// WithoutRocks 去掉某一格的石头（交回新的一份；没石头时交回同一份）。
func WithoutRocks(props *MapProps, coord TileCoord) *MapProps {
	kept := filterRocks(props.Rocks, func(r RockPlacement) bool {
		return !SameCoord(&r.TileCoord, &coord)
	})
	if len(kept) == len(props.Rocks) {
		return props
	}
	return &MapProps{Trees: props.Trees, Rocks: kept, Deposits: props.Deposits}
}

// TileDepositOf 是这一格的矿点；没有就是 nil。
func TileDepositOf(props *MapProps, coord TileCoord) *DepositPlacement {
	for i := range props.Deposits {
		if SameCoord(&props.Deposits[i].TileCoord, &coord) {
			return &props.Deposits[i]
		}
	}
	return nil
}

// WithoutDeposits 去掉某一格的矿点（交回新的一份；本来没矿点时交回同一份）。
func WithoutDeposits(props *MapProps, coord TileCoord) *MapProps {
	kept := make([]DepositPlacement, 0, len(props.Deposits))
	for _, deposit := range props.Deposits {
		if SameCoord(&deposit.TileCoord, &coord) {
			continue
		}
		kept = append(kept, deposit)
	}
	if len(kept) == len(props.Deposits) {
		return props
	}
	return &MapProps{Trees: props.Trees, Rocks: props.Rocks, Deposits: kept}
}

// WithTrees 换掉某一格的树（幼林长成时用）。
func WithTrees(props *MapProps, coord TileCoord, trees []TreePlacement) *MapProps {
	rest := filterTrees(props.Trees, func(t TreePlacement) bool {
		return !SameCoord(&t.TileCoord, &coord)
	})
	if len(trees) == 0 && len(rest) == len(props.Trees) {
		return props
	}
	return &MapProps{Trees: append(rest, trees...), Rocks: props.Rocks, Deposits: props.Deposits}
}

// WithoutTrees 去掉某一格的树。
func WithoutTrees(props *MapProps, coord TileCoord) *MapProps {
	kept := filterTrees(props.Trees, func(t TreePlacement) bool {
		return !SameCoord(&t.TileCoord, &coord)
	})
	if len(kept) == len(props.Trees) {
		return props
	}
	return &MapProps{Trees: kept, Rocks: props.Rocks, Deposits: props.Deposits}
}

// TileResourcesOf 是这一格的资源合计（树出木头、石头出石头、矿点出黏土/铁矿石、水面格有鱼）。
func TileResourcesOf(props *MapProps, fish *ordMap[FishStock], frame TileFrame, coord TileCoord) TileResources {
	stock, ok := fish.get(LocalKey(frame, coord.Col, coord.Row))
	res := TileResources{
		Wood:  TileWoodOf(props, coord),
		Stone: TileStoneOf(props, coord),
	}
	for _, deposit := range props.Deposits {
		if !SameCoord(&deposit.TileCoord, &coord) {
			continue
		}
		if deposit.Kind == DepositClay {
			res.Clay += deposit.Amount
		} else {
			res.Iron += deposit.Amount
		}
	}
	if ok {
		res.Fish.Current = stock.Current
		res.Fish.Cap = stock.Cap
	}
	return res
}

func filterTrees(trees []TreePlacement, keep func(TreePlacement) bool) []TreePlacement {
	var out []TreePlacement
	for _, t := range trees {
		if keep(t) {
			out = append(out, t)
		}
	}
	return out
}

func filterRocks(rocks []RockPlacement, keep func(RockPlacement) bool) []RockPlacement {
	var out []RockPlacement
	for _, r := range rocks {
		if keep(r) {
			out = append(out, r)
		}
	}
	return out
}
