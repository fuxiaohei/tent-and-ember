package simtest

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
)

// Golden 是 TS 侧 test/fixtures/golden.json 的完整结构（scripts/collect.ts 的
// collectGolden 产出）。字段与 TS 的 Golden 接口一一对应，**整数/枚举必须完全
// 相等**（hash 是 uint32 语义），浮点走 Compare 的 1e-6 容差。
type Golden struct {
	Note      string          `json:"note"`
	Random    GoldenRandom    `json:"random"`
	Time      GoldenTime      `json:"time"`
	Maps      []GoldenMap     `json:"maps"`
	Villagers GoldenVillagers `json:"villagers"`
}

// GoldenRandom 钉 PRNG 的位运算语义（hash2/hashUnit/valueNoise/mulberry32/fnv1a）。
type GoldenRandom struct {
	Hash2      []GoldenCase   `json:"hash2"`
	HashUnit   []GoldenCase   `json:"hashUnit"`
	ValueNoise []GoldenCase   `json:"valueNoise"`
	Mulberry32 []GoldenStream `json:"mulberry32"`
	Fnv1a      []GoldenFnv    `json:"fnv1a"`
}

// GoldenCase 是「一组输入 → 一个期望值」：输入统一按 float64 解析
// （hash2 的 seed 等整数输入由调用方收口成整型）。
type GoldenCase struct {
	Input []float64 `json:"input"`
	Value float64   `json:"value"`
}

// GoldenStream 是 mulberry32 一个 seed 的前若干输出。
type GoldenStream struct {
	Seed   int64     `json:"seed"`
	Values []float64 `json:"values"`
}

// GoldenFnv 是 fnv1a 的字符串输入期望（uint32 语义，高位恒 0）。
type GoldenFnv struct {
	Input string `json:"input"`
	Value uint64 `json:"value"`
}

// GoldenTime 钉 gameTime 的换算（clock/calendar/advance）。
type GoldenTime struct {
	Clock    []GoldenClockCase    `json:"clock"`
	Calendar []GoldenCalendarCase `json:"calendar"`
	Advance  []GoldenAdvanceCase  `json:"advance"`
}

// GoldenClockCase：秒数 → 时钟串（"8:00"）。
type GoldenClockCase struct {
	Seconds int64  `json:"seconds"`
	Clock   string `json:"clock"`
}

// GoldenCalendarCase：秒数 → 日历串（"spring d1 y1"）。
type GoldenCalendarCase struct {
	Seconds  int64  `json:"seconds"`
	Calendar string `json:"calendar"`
}

// GoldenAdvanceCase：[秒, 倍速, 挡位] → 推进后的秒数。
type GoldenAdvanceCase struct {
	Input   []float64 `json:"input"`
	Seconds float64   `json:"seconds"`
}

// GoldenMap 是一个 seed 的世界生成读数（地形计数/哈希/树石/鱼）。
// MapType 是地形档（TS golden.json v0.4.16 起带上；Go 语料沿用「标准档 3 张」裁剪口径）。
type GoldenMap struct {
	Seed       int                `json:"seed"`
	MapType    string             `json:"mapType"`
	Name       string             `json:"name"`
	Cells      int                `json:"cells"`
	Terrain    map[string]int     `json:"terrain"`
	TilesHash  uint64             `json:"tilesHash"`
	Cover      map[string]int     `json:"cover"`
	Trees      int                `json:"trees"`
	Rocks      int                `json:"rocks"`
	PropsHash  uint64             `json:"propsHash"`
	WoodTotal  int                `json:"woodTotal"`
	StoneTotal int                `json:"stoneTotal"`
	FishTotal  int                `json:"fishTotal"`
	FishHash   uint64             `json:"fishHash"`
	SampleTree map[string]float64 `json:"sampleTree"`
}

// GoldenVillagers 是村民营地的名单生成读数。
type GoldenVillagers struct {
	Camp    []int            `json:"camp"`
	MapSeed int64            `json:"mapSeed"`
	Roster  []GoldenVillager `json:"roster"`
}

// GoldenVillager 是名单里的一个村民。
type GoldenVillager struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
	Seed int64  `json:"seed"`
}

// LoadGolden 读取并严格解析 golden 夹具（未知字段报错：格式漂移必须显式改这里）。
func LoadGolden(path string) (*Golden, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("simtest: 读取 golden %s: %w", path, err)
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	var g Golden
	if err := dec.Decode(&g); err != nil {
		return nil, fmt.Errorf("simtest: 解析 golden %s: %w", path, err)
	}
	return &g, nil
}
