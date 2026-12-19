package sim

// 地图名字（TS core/mapName 1:1，v0.4.16 词表 50 → 100）：按种子从 100 个地名里抽一个，同一个 seed 永远同一个名字；也可随机抽一个。

import "math/rand"

// MapNameWords 是地名表：100 个，单个名字不超过 16 个字符（含空格）。
var MapNameWords = []string{
	"Willowbrook", "Greenhollow", "Brookhaven", "Maplewood", "Stonebridge",
	"Ashenmere", "Ravenscar", "Elder Mill", "Oakenford", "Fernhill",
	"Pebblewick", "Cloverdale", "Misty Vale", "Hazelbury", "Thornfield",
	"Brightwater", "Silverspring", "Redwood Bend", "Fairmeadow", "Windmere",
	"Starfall", "Moonbrook", "Sunhollow", "Rainford", "Snowbell",
	"Cloudrest", "Cedarwick", "Birchgate", "Pinehaven", "Oakendale",
	"Elmwood", "Acorn Ridge", "Berryford", "Cherrybrook", "Applecross",
	"Plum Hollow", "Reedhaven", "Lakeshore", "Riverbend", "Hillcrest",
	"Daleview", "Meadowgate", "Forest End", "Heatherglen", "Brackenhill",
	"Clover Mill", "Shoreside", "Cove Landing", "Isleview", "Harborlight",
	"Ashford", "Briarwood", "Cinder Hill", "Dawnmere", "Eastcliff",
	"Foxglove", "Glimmer Bay", "Harveston", "Ivybridge", "Juniper Hill",
	"Kestrel Vale", "Larkhaven", "Lindenwood", "Millbrook", "Nettlefield",
	"Old Orchard", "Pinecrest", "Quarryside", "Rosemead", "Sagebrook",
	"Thistlewood", "Upland", "Violet Bay", "Wrenfield", "Yarrowdale",
	"Amberglen", "Bramblewood", "Copperhill", "Dunewatch", "Emberwick",
	"Falcon Ridge", "Goldleaf", "Honeysuckle", "Ironwood", "Jade Harbor",
	"Kingswell", "Larkspur", "Mossbank", "Northgate", "Oakhaven",
	"Primrose", "Quickwater", "Ridgeway", "Saltmarsh", "Timberline",
	"Umberfield", "Verdant Vale", "Wildrose", "Yewgarden", "Zephyr Cove",
}

// MapNameSalt 是种子搅进名字哈希的盐值。
const MapNameSalt = 271

// MapNameOf 返回种子对应的地图名字。
func MapNameOf(seed uint32) string {
	return MapNameWords[int(HashUnit(seed, MapNameSalt)*float64(len(MapNameWords)))]
}

// RandomMapName 随机抽一个地名；给了 current 就避开它（TS randomMapName，非确定性 UI 面）。
func RandomMapName(current string) string {
	pool := make([]string, 0, len(MapNameWords))
	for _, name := range MapNameWords {
		if name != current {
			pool = append(pool, name)
		}
	}
	if len(pool) == 0 {
		return MapNameWords[0]
	}
	return pool[rand.Intn(len(pool))]
}
