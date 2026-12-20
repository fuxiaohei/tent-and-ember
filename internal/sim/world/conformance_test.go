// conformance_test.go（P2.6 对拍工具 Go 侧）：场景 trace 重放 + 跨实现比对。
//
// 格式与语义见 testdata/golden/traces/README.md 与 simtest/trace.go（P2.6 合同，
// 工作区另有 P26-CONTRACT.md 备查）：TS 侧生成 testdata/golden/traces/*.json 语料，
// 本文件把每条场景重放成 checkpoint 快照并与语料逐项比对（simtest.Compare）。
// 快照形状 = {"save": <Save() 原生 JSON>, "readings": <View() 去掉 grid/tiles/props/fish>}，
// 形状映射（UpgradeBlock "" ⇔ null、lumberUpgrade 三态、TS `T?` 缺键、数组 [] 不为 null）
// 全部在本文件的序列化层做，不改 sim 语义。
package world

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/simtest"
)

// pinnedTSRev 是语料生成时 ../tiny-town 的 git rev（合同 §场景 JSON）。
// 语料再生成时同步改这个常量。
// 7B.9 语料已按 v0.4.8（354c5b9）重生成（14 既有场景 + AGE III 完整线 + 雪/趋势）。
// P9.0（2026-12-18）：参考已升 v0.4.16（a6b4819）；语料仍是 v0.4.8 行为面，P9.6 重生成时同步升此常量。
const pinnedTSRev = "a6b4819"

// tracesDir 是语料目录（相对本包）。
const tracesDir = "../../../testdata/golden/traces"

// ---------------------------------------------------------------------------
// worldSim：GameWorld → simtest.Sim 适配
// ---------------------------------------------------------------------------

// worldSim 把 GameWorld 适配成 simtest.Sim：Step = 命令解码进 Input + Tick，
// Snapshot = 合同「state 形状」。step 记已推进的步数，供快照区分 step=0 / step>0。
type worldSim struct {
	w    *GameWorld
	sc   *simtest.Scenario
	step int
}

// newWorldSim 按场景头建世界（TS 驱动：createGameWorld({frame, seed, name, startSeconds})）。
// frame 缺省用 sim.GridFrame（合同固定 32×40）；seed 走 JS ToUint32 位模式收口。
func newWorldSim(sc *simtest.Scenario) *worldSim {
	frame := sim.GridFrame
	if sc.Frame != nil {
		frame = sim.TileFrame{Cols: sc.Frame.Cols, Rows: sc.Frame.Rows}
	}
	seed := u32(sc.Seed)
	w := CreateGameWorld(GameWorldOptions{
		Frame:        frame,
		Seed:         &seed,
		Name:         sc.Name,
		StartSeconds: sc.StartSeconds,
	})
	return &worldSim{w: w, sc: sc}
}

// Step 注入本步命令（数组顺序，同字段后者覆盖）→ input.realSeconds = 场景的
// RealSecondsPerStep → 一次世界 tick。未知 kind 报错，不得静默忽略。
// 不预清 Input：填=本帧消费、消费后清空是 sim 的语义，两侧逐字一致。
func (s *worldSim) Step(commands []simtest.Command) error {
	for _, c := range commands {
		if err := applyCommand(s.w.Input, c); err != nil {
			return fmt.Errorf("命令 {at:%d kind:%s}: %w", c.At, c.Kind, err)
		}
	}
	s.w.Input.RealSeconds = s.sc.RealSecondsPerStep
	if _, frameErr := s.w.Tick(); frameErr != nil {
		return frameErr
	}
	s.step++
	return nil
}

// Snapshot 采合同「state 形状」：save = Save() 原生 JSON（step>0 删 props 键），
// readings = View() 去掉 grid/tiles/props/fish 四键。整体过一次 JSON 往返，
// 落盘 / 比对拿到的都是纯 JSON 形状（数字是 json.Number）。
func (s *worldSim) Snapshot() (any, error) {
	save, err := tsSaveShape(s.w.Save(), s.step)
	if err != nil {
		return nil, err
	}
	readings, err := tsReadings(s.w.View())
	if err != nil {
		return nil, err
	}
	return jsonRoundTrip(map[string]any{"save": save, "readings": readings})
}

// ---------------------------------------------------------------------------
// 命令解码（合同 §命令：扁平 {at, kind, ...args} → HostInputState 字段）
// ---------------------------------------------------------------------------

// applyCommand 把一条命令按合同命令表填进宿主输入。
func applyCommand(in *HostInputState, c simtest.Command) error {
	switch c.Kind {
	case "speed": // {"speed": 0|1|2|4} → Input.Speed
		speed, err := argInt(c.Args, "speed")
		if err != nil {
			return err
		}
		in.Speed = ip(speed)
	case "place": // {"building": str, "tile": {col,row}} → Input.Place
		building, err := argString(c.Args, "building")
		if err != nil {
			return err
		}
		tile, err := argTile(c.Args)
		if err != nil {
			return err
		}
		in.Place = &sim.PlaceRequest{Building: building, Coord: tile}
	case "sitePause": // {"tile": {col,row}, "paused": bool} → Input.SitePause
		tile, err := argTile(c.Args)
		if err != nil {
			return err
		}
		paused, err := argBool(c.Args, "paused")
		if err != nil {
			return err
		}
		in.SitePause = &SitePauseRequest{Coord: tile, Paused: paused}
	case "upgradeCamp": // {} → Input.UpgradeCamp = true
		in.UpgradeCamp = bp(true)
	case "trade": // {"lots": {wood: 2, ...}} → Input.Trade
		lots, err := argLots(c.Args)
		if err != nil {
			return err
		}
		in.Trade = &sim.TradeRequest{Lots: lots}
	case "buyTech": // {"tech": str} → Input.BuyTech
		tech, err := argString(c.Args, "tech")
		if err != nil {
			return err
		}
		in.BuyTech = sp(tech)
	case "mealChoices": // {"choices": ["food","fish"]} → Input.MealChoices
		choices, err := argStrings(c.Args, "choices")
		if err != nil {
			return err
		}
		in.MealChoices = choices
	case "upgradeLumberCamp": // {"tile": {col,row}} → Input.UpgradeLumberCamp
		tile, err := argTile(c.Args)
		if err != nil {
			return err
		}
		in.UpgradeLumberCamp = cp(tile)
	case "plantationCrop": // {"tile": {col,row}, "crop": "berry"|"corn"} → Input.PlantationCrop
		tile, err := argTile(c.Args)
		if err != nil {
			return err
		}
		crop, err := argString(c.Args, "crop")
		if err != nil {
			return err
		}
		in.PlantationCrop = &PlantationCropRequest{Coord: tile, Crop: crop}
	case "confirmFestival": // {} → Input.ConfirmFestival = true（v0.4.0）
		in.ConfirmFestival = bp(true)
	case "deliverOrder": // {"index": N} → Input.DeliverOrder（v0.4.0）
		index, err := argInt(c.Args, "index")
		if err != nil {
			return err
		}
		in.DeliverOrder = &index
	case "buy": // {"lots": {wood: 1, ...}} → Input.Buy（v0.4.0）
		lots, err := argLots(c.Args)
		if err != nil {
			return err
		}
		in.Buy = &sim.TradeRequest{Lots: lots}
	case "upgradeGreatCamp": // {} → Input.UpgradeGreatCamp = true（v0.4.0）
		in.UpgradeGreatCamp = bp(true)
	case "guests": // {"reply": "accept"|"reject"} → Input.Guests（v0.4.0）
		reply, err := argString(c.Args, "reply")
		if err != nil {
			return err
		}
		if reply != "accept" && reply != "reject" {
			return fmt.Errorf("guests.reply 只认 accept/reject：%q", reply)
		}
		in.Guests = &reply
	case "selectVillager": // {"id": N|null} → Input.SelectVillager（不消费；v0.4.0）
		raw, ok := c.Args["id"]
		if !ok {
			return fmt.Errorf("缺少参数 %q", "id")
		}
		if raw == nil {
			in.SelectVillager = nil
			break
		}
		id, err := argInt(c.Args, "id")
		if err != nil {
			return err
		}
		in.SelectVillager = &id
	case "upgradeQuarry": // {"tile": {col,row}} → Input.UpgradeQuarry（v0.4.8）
		tile, err := argTile(c.Args)
		if err != nil {
			return err
		}
		in.UpgradeQuarry = &tile
	case "upgradeResidence": // {"tile": {col,row}} → Input.UpgradeResidence（v0.4.8）
		tile, err := argTile(c.Args)
		if err != nil {
			return err
		}
		in.UpgradeResidence = &tile
	case "weatherPin": // {"weather": "snow"|"sunny"|"cloudy"|"rain"|null} → Input.WeatherPin（v0.4.8）
		raw, ok := c.Args["weather"]
		if !ok {
			return fmt.Errorf("缺少参数 %q", "weather")
		}
		if raw == nil {
			in.WeatherPin = nil
			break
		}
		weather, ok := raw.(string)
		if !ok {
			return fmt.Errorf("参数 %q 不是字符串或 null（%T）", "weather", raw)
		}
		in.WeatherPin = &weather
	default:
		return fmt.Errorf("未知命令 kind %q", c.Kind)
	}
	return nil
}

// argInt 把命令参数收口成整数（合同：at/col/row/speed 走 json.Number→int，非整数报错）。
func argInt(args map[string]any, key string) (int, error) {
	raw, ok := args[key]
	if !ok {
		return 0, fmt.Errorf("缺少参数 %q", key)
	}
	switch v := raw.(type) {
	case json.Number:
		n, err := strconv.ParseInt(v.String(), 10, 64)
		if err != nil {
			return 0, fmt.Errorf("参数 %q 不是整数: %w", key, err)
		}
		return int(n), nil
	case float64:
		if v != float64(int64(v)) {
			return 0, fmt.Errorf("参数 %q 不是整数: %v", key, v)
		}
		return int(v), nil
	case int:
		return v, nil
	default:
		return 0, fmt.Errorf("参数 %q 不是数字（%T）", key, raw)
	}
}

// argString 读字符串参数。
func argString(args map[string]any, key string) (string, error) {
	raw, ok := args[key]
	if !ok {
		return "", fmt.Errorf("缺少参数 %q", key)
	}
	v, ok := raw.(string)
	if !ok {
		return "", fmt.Errorf("参数 %q 不是字符串（%T）", key, raw)
	}
	return v, nil
}

// argBool 读布尔参数。
func argBool(args map[string]any, key string) (bool, error) {
	raw, ok := args[key]
	if !ok {
		return false, fmt.Errorf("缺少参数 %q", key)
	}
	v, ok := raw.(bool)
	if !ok {
		return false, fmt.Errorf("参数 %q 不是布尔（%T）", key, raw)
	}
	return v, nil
}

// argTile 读 tile 参数：恒为具体 {"col": n, "row": n}（生成器已解析 auto/ref）。
func argTile(args map[string]any) (sim.TileCoord, error) {
	raw, ok := args["tile"]
	if !ok {
		return sim.TileCoord{}, fmt.Errorf("缺少参数 %q", "tile")
	}
	m, ok := raw.(map[string]any)
	if !ok {
		return sim.TileCoord{}, fmt.Errorf("参数 %q 不是对象（%T）", "tile", raw)
	}
	col, err := argInt(m, "col")
	if err != nil {
		return sim.TileCoord{}, err
	}
	row, err := argInt(m, "row")
	if err != nil {
		return sim.TileCoord{}, err
	}
	return sim.TileCoord{Col: col, Row: row}, nil
}

// argStrings 读字符串数组参数（空数组 ⇔ 「改成空」，与 nil 的「没改」区分）。
func argStrings(args map[string]any, key string) ([]string, error) {
	raw, ok := args[key]
	if !ok {
		return nil, fmt.Errorf("缺少参数 %q", key)
	}
	list, ok := raw.([]any)
	if !ok {
		return nil, fmt.Errorf("参数 %q 不是数组（%T）", key, raw)
	}
	out := make([]string, 0, len(list))
	for i, item := range list {
		s, ok := item.(string)
		if !ok {
			return nil, fmt.Errorf("参数 %q[%d] 不是字符串（%T）", key, i, item)
		}
		out = append(out, s)
	}
	return out, nil
}

// argLots 读卖单参数 {"lots": {kind: n, ...}}。
func argLots(args map[string]any) (map[string]float64, error) {
	raw, ok := args["lots"]
	if !ok {
		return nil, fmt.Errorf("缺少参数 %q", "lots")
	}
	m, ok := raw.(map[string]any)
	if !ok {
		return nil, fmt.Errorf("参数 %q 不是对象（%T）", "lots", raw)
	}
	out := make(map[string]float64, len(m))
	for kind, item := range m {
		n, ok := item.(json.Number)
		if !ok {
			return nil, fmt.Errorf("参数 lots.%s 不是数字（%T）", kind, item)
		}
		f, err := n.Float64()
		if err != nil {
			return nil, fmt.Errorf("参数 lots.%s 不是数字: %w", kind, err)
		}
		out[kind] = f
	}
	return out, nil
}

// ---------------------------------------------------------------------------
// 快照序列化（合同 §checkpoint state 形状；形状以 TS 为准，不改 sim 语义）
// ---------------------------------------------------------------------------

// tsSaveShape 是存档 → state.save（TS `JSON.parse(JSON.stringify(world.save()))` 的镜像）：
//   - 走 sim.SerializeSave 的 Go 原生序列化（键名 / 缺键 / 数组形状是比对对象本身）；
//   - 序列化不变量**断言而非代偿**（P2 review 修正）：TS saveGame() 恒输出
//     tech / caravanPost / caravanTrip 三键（无值是 null）、从不输出 tax——键形同时由
//     internal/sim 的 TestSaveSerializeShape 字节级独立钉住，回归两处一起响；
//   - props 键只在 step=0 的 checkpoint 出现（全量），step>0 一律删（合同：语料体积）。
func tsSaveShape(save sim.GameSave, step int) (map[string]any, error) {
	raw := sim.SerializeSave(save)
	if raw == "" {
		return nil, fmt.Errorf("存档序列化失败")
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		return nil, fmt.Errorf("存档反解失败: %w", err)
	}
	for _, key := range []string{"tech", "caravanPost", "caravanTrip"} {
		if _, ok := m[key]; !ok {
			return nil, fmt.Errorf("save 序列化缺 %s 键（TS saveGame() 恒输出）——GameSave 键形回归", key)
		}
	}
	if _, ok := m["tax"]; ok {
		return nil, fmt.Errorf("save 序列化出现 tax 键（TS saveGame() 从不输出）——GameSave 键形回归")
	}
	if step > 0 {
		delete(m, "props")
	}
	return m, nil
}

// tsReadings 是视图 → state.readings（TS world.view() 去掉 grid/tiles/props/fish 四键）。
func tsReadings(view *WorldView) (any, error) {
	return tsValue(reflect.ValueOf(view))
}

// fieldMode 是 Go 指针语义与 TS JSON 形状的差异位（合同 §readings）。
type fieldMode int

const (
	// modeOptional：TS `T?`（缺键）⇔ Go 指针 nil——不得多键。
	modeOptional fieldMode = 1 << iota
	// modeNullString：Go 空串 ⇔ TS null（UpgradeBlock / 交易锁因）。
	modeNullString
)

// tsFieldMode 查字段的形状映射（键 = Go 结构体名.字段名）。
// 拿不准的形状差异不要往这里加数值语义，留给 lead 裁决。
func tsFieldMode(structName, fieldName string) fieldMode {
	key := structName + "." + fieldName
	var mode fieldMode
	switch key {
	// SiteView 的 T? 可选项：没解锁 / 没在跑就不带键（TS 条件展开）。
	case "SiteView.Harvest", "SiteView.Farm", "SiteView.Process", "SiteView.Cart",
		"SiteView.LumberUpgrade", "SiteView.QuarryUpgrade", "SiteView.ResidenceUpgrade", "SiteView.SupplyCart":
		mode |= modeOptional
	}
	switch key {
	// UpgradeBlock / 锁因："" ⇔ TS null（条件齐了 / 可成交）。
	case "SiteView.LumberUpgrade", "SiteView.QuarryUpgrade", "SiteView.ResidenceUpgrade", "WorldView.CampUpgrade", "WorldView.GreatCampUpgrade", "TradeView.Reason":
		mode |= modeNullString
	}
	return mode
}

// worldViewType 是带四键省略的顶层视图（readings 不带 grid/tiles/props/fish）。
var worldViewType = reflect.TypeOf(WorldView{})

// tsValue 把 Go 值编成 TS JSON 形状的对象图：
//   - 对象键名：有 json tag 用 tag 名，没有用 lowerCamel(字段名)（与 TS 同名）；
//   - 匿名嵌入结构体展平（SiteView extends BuildSite、MealView extends MealTally）；
//   - 自定义 json.Marshaler 按它的形状走（存档二元组等）；
//   - nil 切片编 []（合同：数组永远 [] 不得 null），nil 指针编 null（缺键由 mode 控）。
func tsValue(v reflect.Value) (any, error) {
	for v.IsValid() && (v.Kind() == reflect.Pointer || v.Kind() == reflect.Interface) {
		if v.IsNil() {
			return nil, nil
		}
		v = v.Elem()
	}
	if !v.IsValid() {
		return nil, nil
	}
	if v.CanInterface() {
		if marshaler, ok := v.Interface().(json.Marshaler); ok {
			data, err := marshaler.MarshalJSON()
			if err != nil {
				return nil, err
			}
			var out any
			if err := json.Unmarshal(data, &out); err != nil {
				return nil, err
			}
			return out, nil
		}
	}
	switch v.Kind() {
	case reflect.Struct:
		return tsStruct(v)
	case reflect.Slice, reflect.Array:
		items := make([]any, 0, v.Len())
		for i := 0; i < v.Len(); i++ {
			item, err := tsValue(v.Index(i))
			if err != nil {
				return nil, err
			}
			items = append(items, item)
		}
		return items, nil
	case reflect.Map:
		out := make(map[string]any, v.Len())
		for _, key := range v.MapKeys() {
			item, err := tsValue(v.MapIndex(key))
			if err != nil {
				return nil, err
			}
			out[fmt.Sprint(key.Interface())] = item
		}
		return out, nil
	case reflect.String:
		return v.String(), nil
	case reflect.Bool:
		return v.Bool(), nil
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return v.Int(), nil
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return v.Uint(), nil
	case reflect.Float32, reflect.Float64:
		return v.Float(), nil
	default:
		return nil, fmt.Errorf("无法序列化 %s", v.Type())
	}
}

// tsStruct 编结构体：tag 键名 / lowerCamel 兜底、匿名嵌入展平、omitempty 与
// TS `T?` 缺键、"" ⇔ null 映射。
func tsStruct(v reflect.Value) (any, error) {
	t := v.Type()
	out := make(map[string]any, t.NumField())
	for i := 0; i < t.NumField(); i++ {
		field := t.Field(i)
		if field.PkgPath != "" {
			continue // 非导出字段
		}
		// readings 不带 grid/tiles/props/fish 四键（合同）。
		if t == worldViewType {
			switch field.Name {
			case "Grid", "Tiles", "Props", "Fish":
				continue
			}
		}
		name, opts := lowerCamel(field.Name), ""
		explicitName := false
		if tag := field.Tag.Get("json"); tag != "" {
			parts := strings.Split(tag, ",")
			if parts[0] == "-" {
				continue
			}
			if parts[0] != "" {
				name, explicitName = parts[0], true
			}
			opts = strings.Join(parts[1:], ",")
		}
		fv := v.Field(i)
		mode := tsFieldMode(t.Name(), field.Name)

		// 匿名嵌入且不带键名：按 encoding/json 规则展平（TS extends 同形）。
		if field.Anonymous && !explicitName {
			if fv.Kind() == reflect.Pointer {
				if fv.IsNil() {
					continue
				}
				fv = fv.Elem()
			}
			if fv.Kind() == reflect.Struct {
				sub, err := tsStruct(fv)
				if err != nil {
					return nil, err
				}
				for k, item := range sub.(map[string]any) {
					out[k] = item
				}
				continue
			}
		}

		// TS `T?`：nil 指针不带键。
		if mode&modeOptional != 0 && fv.Kind() == reflect.Pointer && fv.IsNil() {
			continue
		}
		// omitempty：零值缺键（encoding/json 同语义）。
		if strings.Contains(opts, "omitempty") && fv.IsZero() {
			continue
		}
		item, err := tsValue(fv)
		if err != nil {
			return nil, err
		}
		// "" ⇔ TS null。
		if mode&modeNullString != 0 {
			if s, ok := item.(string); ok && s == "" {
				item = nil
			}
		}
		out[name] = item
	}
	return out, nil
}

// lowerCamel 是 Go 字段名 → TS 键名（首字母小写；TS 侧同名约定）。
func lowerCamel(name string) string {
	if name == "" {
		return name
	}
	return strings.ToLower(name[:1]) + name[1:]
}

// jsonRoundTrip 把对象图过一次 JSON 编解码：数字收成 json.Number，
// 保证快照是纯 JSON 形状（与 LoadScenario 读回的 checkpoint 同形）。
func jsonRoundTrip(v any) (any, error) {
	data, err := json.Marshal(v)
	if err != nil {
		return nil, fmt.Errorf("快照序列化失败: %w", err)
	}
	var out any
	dec := json.NewDecoder(strings.NewReader(string(data)))
	dec.UseNumber()
	if err := dec.Decode(&out); err != nil {
		return nil, fmt.Errorf("快照反解失败: %w", err)
	}
	return out, nil
}

// formatAllDiffs 把全部差异排成报告（不截断：合同要求打印全部 diff 路径）。
func formatAllDiffs(diffs []simtest.Diff) string {
	var b strings.Builder
	for _, d := range diffs {
		fmt.Fprintf(&b, "%s: want=%s got=%s（%s）\n", d.Path, d.Want, d.Got, d.Reason)
	}
	return b.String()
}

// ---------------------------------------------------------------------------
// 对拍用例
// ---------------------------------------------------------------------------

// TestConformance 重放 TS 侧生成的场景 trace 语料并逐 checkpoint 比对（P2.6 主对拍）。
// 语料已入库：缺失 / 数量不对直接失败——对拍静默失效比红灯更危险（P2 review 修正）。
func TestConformance(t *testing.T) {
	if _, err := os.Stat(tracesDir); err != nil {
		t.Fatalf("语料目录缺失 %s：%v（应入库 testdata/golden/traces/，重新生成：node scripts/trace.mjs）", tracesDir, err)
	}
	list, err := simtest.LoadScenarios(tracesDir)
	if err != nil {
		t.Fatalf("读取语料失败: %v", err)
	}
	if len(list) != 17 {
		t.Fatalf("语料应恰为 17 个场景（10×30d + 2×45d + 2×fine + 1×AGE III 完整线 + 1×雪/趋势 + 1×camp 落位拒绝），实有 %d——被误删或生成不全", len(list))
	}
	for _, sc := range list {
		t.Run(sc.Name, func(t *testing.T) {
			sim := newWorldSim(sc)
			got, err := simtest.Run(sc, sim)
			if err != nil {
				t.Fatalf("重放失败: %v", err)
			}
			diffs := simtest.CompareCheckpoints(sc.Checkpoints, got, nil)
			if len(diffs) > 0 {
				t.Errorf("与 TS 语料有 %d 处差异:\n%s", len(diffs), formatAllDiffs(diffs))
			}
		})
	}
	// 全部场景的 tsRev 必须钉在 pinnedTSRev（语料再生成时同步改常量）。
	for _, sc := range list {
		if sc.TSRev != pinnedTSRev {
			t.Errorf("场景 %s 的 tsRev=%q ≠ pinnedTSRev=%q", sc.Name, sc.TSRev, pinnedTSRev)
		}
	}
}

// TestConformanceSelfCheck 管线自证（不依赖语料）：Go 自产一条 ≤10 步微场景，
// 经与 Snapshot 相同的序列化路径写到临时文件 → LoadScenario 读回重放 → 必须空 diff；
// 再人为篡改一处期望值（save.seconds +1）断言能报出差异。
func TestConformanceSelfCheck(t *testing.T) {
	const steps = 10
	seed := u32(42)
	w := CreateGameWorld(GameWorldOptions{
		Frame: sim.GridFrame,
		Seed:  &seed,
		Name:  "self-check",
	})
	spot, ok := FreeSpot(w.View(), "base-camp")
	if !ok {
		t.Fatal("挑不到能落营地的格")
	}

	// 微场景：place + speed 两条命令（合同命令表形状），checkpoint 0 / 5 / 10。
	spec := &simtest.Scenario{
		Name:               "self-check-micro",
		Note:               "Go 自产微场景：对拍管线自证，不依赖语料",
		TSRev:              pinnedTSRev,
		Frame:              &simtest.ScenarioFrame{Cols: sim.GridCols, Rows: sim.GridRows},
		Seed:               42,
		StartSeconds:       0,
		RealSecondsPerStep: 2.4,
		Steps:              steps,
		Commands: []simtest.Command{
			{At: 0, Kind: "place", Args: map[string]any{
				"building": "base-camp",
				"tile":     map[string]any{"col": spot.Col, "row": spot.Row},
			}},
			{At: 3, Kind: "speed", Args: map[string]any{"speed": 2}},
		},
		Checkpoints: []simtest.Checkpoint{{Step: 0}, {Step: 5}, {Step: 10}},
	}

	// 第一遍：worldSim + Snapshot 采期望态（与落盘同一序列化路径）。
	first := newWorldSim(spec)
	captured, err := simtest.Run(spec, first)
	if err != nil {
		t.Fatalf("自产重放失败: %v", err)
	}
	if len(captured) != len(spec.Checkpoints) {
		t.Fatalf("采样数不对：%d ≠ %d", len(captured), len(spec.Checkpoints))
	}
	for i := range captured {
		if captured[i].Step != spec.Checkpoints[i].Step {
			t.Fatalf("采样步不对：%d ≠ %d", captured[i].Step, spec.Checkpoints[i].Step)
		}
		spec.Checkpoints[i].State = captured[i].State
	}

	// 写临时文件（合同场景 JSON）→ LoadScenario 严格读回。
	path := filepath.Join(t.TempDir(), "self-check.json")
	data, err := json.Marshal(spec)
	if err != nil {
		t.Fatalf("场景序列化失败: %v", err)
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatal(err)
	}
	loaded, err := simtest.LoadScenario(path)
	if err != nil {
		t.Fatalf("LoadScenario: %v", err)
	}

	// 合同形状自检（不依赖语料也能自证的硬规则）：
	// save.props 键只在 step=0 出现；readings 永不带 grid/tiles/props/fish 四键。
	for _, got := range captured {
		state, ok := got.State.(map[string]any)
		if !ok {
			t.Fatalf("step %d 快照不是对象: %T", got.Step, got.State)
		}
		save, ok := state["save"].(map[string]any)
		if !ok {
			t.Fatalf("step %d 的 save 不是对象: %T", got.Step, state["save"])
		}
		_, hasProps := save["props"]
		if hasProps != (got.Step == 0) {
			t.Errorf("step %d 的 save.props 键不对（step=0 全量 / step>0 一律删）", got.Step)
		}
		readings, ok := state["readings"].(map[string]any)
		if !ok {
			t.Fatalf("step %d 的 readings 不是对象: %T", got.Step, state["readings"])
		}
		for _, key := range []string{"grid", "tiles", "props", "fish"} {
			if _, ok := readings[key]; ok {
				t.Errorf("step %d 的 readings 不该带 %s 键", got.Step, key)
			}
		}
	}

	// 第二遍：新世界重放 → 与期望 checkpoint 必须零差异。
	replay := newWorldSim(loaded)
	got, err := simtest.Run(loaded, replay)
	if err != nil {
		t.Fatalf("重放失败: %v", err)
	}
	diffs := simtest.CompareCheckpoints(loaded.Checkpoints, got, nil)
	if len(diffs) != 0 {
		t.Fatalf("自证应零差异，实际 %d 处:\n%s", len(diffs), formatAllDiffs(diffs))
	}
	t.Logf("自证零差异：%d 步 / %d 命令 / %d 检查点（step 0 带 props、step>0 删 props）",
		loaded.Steps, len(loaded.Commands), len(loaded.Checkpoints))

	// 篡改一处期望值（末个 checkpoint 的 save.seconds +1）必须报出差异。
	last := loaded.Checkpoints[len(loaded.Checkpoints)-1]
	state, ok := last.State.(map[string]any)
	if !ok {
		t.Fatalf("checkpoint state 不是对象: %T", last.State)
	}
	save, ok := state["save"].(map[string]any)
	if !ok {
		t.Fatalf("save 不是对象: %T", state["save"])
	}
	seconds, ok := save["seconds"].(json.Number)
	if !ok {
		t.Fatalf("save.seconds 不是数字: %T", save["seconds"])
	}
	base, err := seconds.Float64()
	if err != nil {
		t.Fatal(err)
	}
	save["seconds"] = json.Number(strconv.FormatFloat(base+1, 'f', -1, 64))

	tampered := simtest.CompareCheckpoints(loaded.Checkpoints, got, nil)
	if len(tampered) == 0 {
		t.Fatal("篡改期望值后应报出差异，实际零差异")
	}
	found := false
	for _, d := range tampered {
		if strings.HasSuffix(d.Path, "save.seconds") {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("差异应落在 save.seconds 上:\n%s", formatAllDiffs(tampered))
	}
	t.Logf("篡改 save.seconds +%v 后报出 %d 处差异（管线可检出偏差）", 1, len(tampered))
}

// TestConformanceSnapshotShape 钉死序列化层的形状映射（不跑世界、不依赖语料）：
// UpgradeBlock "" ⇔ null、SiteView.lumberUpgrade 三态（缺键 / null / 字符串）、
// TS `T?` 缺键、数组永为 []、readings 不带 grid/tiles/props/fish。
func TestConformanceSnapshotShape(t *testing.T) {
	view := &WorldView{
		CampUpgrade: "",                    // "" ⇔ TS null（条件齐了）
		Trade:       TradeView{Reason: ""}, // "" ⇔ TS null（可成交）
		Sites: []SiteView{
			{},                                   // lumberUpgrade / harvest 都缺键
			{LumberUpgrade: sp("")},              // ⇔ TS null
			{LumberUpgrade: sp("no-annex")},      // 原因字符串照带
			{Harvest: &HarvestView{Target: nil}}, // harvest 带键；target ⇔ null
		},
	}
	got, err := tsReadings(view)
	if err != nil {
		t.Fatalf("tsReadings: %v", err)
	}
	m, ok := got.(map[string]any)
	if !ok {
		t.Fatalf("readings 不是对象: %T", got)
	}
	for _, key := range []string{"grid", "tiles", "props", "fish"} {
		if _, ok := m[key]; ok {
			t.Errorf("readings 不该带 %s 键", key)
		}
	}
	if v := m["campUpgrade"]; v != nil {
		t.Errorf("campUpgrade \"\" 应映射 null，拿到 %v", v)
	}
	trade, ok := m["trade"].(map[string]any)
	if !ok {
		t.Fatalf("trade 不是对象: %T", m["trade"])
	}
	if v := trade["reason"]; v != nil {
		t.Errorf("trade.reason \"\" 应映射 null，拿到 %v", v)
	}
	// 空数组必须是 [] 不得 null。
	if items, ok := m["fields"].([]any); !ok || len(items) != 0 {
		t.Errorf("fields 应为空数组，拿到 %T %v", m["fields"], m["fields"])
	}

	sites, ok := m["sites"].([]any)
	if !ok || len(sites) != 4 {
		t.Fatalf("sites 形状不对: %T %v", m["sites"], m["sites"])
	}
	plain := sites[0].(map[string]any)
	if _, ok := plain["lumberUpgrade"]; ok {
		t.Errorf("lumberUpgrade 没解锁科技应缺键，拿到 %v", plain["lumberUpgrade"])
	}
	if _, ok := plain["harvest"]; ok {
		t.Errorf("harvest 不适用应缺键，拿到 %v", plain["harvest"])
	}
	canUpgrade := sites[1].(map[string]any)
	if v, ok := canUpgrade["lumberUpgrade"]; !ok || v != nil {
		t.Errorf("lumberUpgrade \"\" 应映射 null（键必带），拿到 %v (ok=%v)", v, ok)
	}
	blocked := sites[2].(map[string]any)
	if v := blocked["lumberUpgrade"]; v != "no-annex" {
		t.Errorf("lumberUpgrade 原因串应照带，拿到 %v", v)
	}
	withHarvest := sites[3].(map[string]any)
	harvest, ok := withHarvest["harvest"].(map[string]any)
	if !ok {
		t.Fatalf("harvest 应带键且为对象: %v", withHarvest["harvest"])
	}
	if v, ok := harvest["target"]; !ok || v != nil {
		t.Errorf("harvest.target 应带键且为 null，拿到 %v (ok=%v)", v, ok)
	}
}
