package sim

// 地图名字（TS core/mapName 1:1）：按种子从 50 个地名里抽一个。

// MapNameWords 是地名表：50 个。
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
}

// MapNameSalt 是种子搅进名字哈希的盐值。
const MapNameSalt = 271

// MapNameOf 返回种子对应的地图名字。
func MapNameOf(seed uint32) string {
	return MapNameWords[int(HashUnit(seed, MapNameSalt)*float64(len(MapNameWords)))]
}
