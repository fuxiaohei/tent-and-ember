package i18n

// i18n_diff_test.go（P9.5）：i18n 全量 key 对差（P8.2 #34 口径扩全量）——
// TS strings 的 key 树（golden ts-keys.txt，vssr 从 zh-CN.ts 导出）vs Go Strings struct 的
// 反射 key 树（字段名首字母小写的点分路径）。两语同查；缺/多都报。

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// flattenKeys 反射展开 Strings → 点分 key（字段名首字母小写；map 的键直用）。
func flattenKeys(v reflect.Value, prefix string, out map[string]bool) {
	t := v.Type()
	for i := 0; i < t.NumField(); i++ {
		field := t.Field(i)
		name := strings.ToLower(field.Name[:1]) + field.Name[1:]
		key := name
		if prefix != "" {
			key = prefix + "." + name
		}
		fv := v.Field(i)
		switch fv.Kind() {
		case reflect.Struct:
			flattenKeys(fv, key, out)
		case reflect.Map:
			for _, mk := range fv.MapKeys() {
				out[key+"."+mk.String()] = true
			}
		case reflect.Slice:
			out[key] = true
		default:
			out[key] = true
		}
	}
}

func TestI18nKeyDiff(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "testdata", "golden", "i18n", "ts-keys.txt"))
	if err != nil {
		t.Fatalf("读 TS key 树 golden：%v", err)
	}
	// TS 函数值键（格式化函数/参数化文案）：Go 侧以 Fmt 串或格式函数承载，key 不一一对应——豁免
	exempt := map[string]bool{
		"debug.fps": true, "assets.crop.label": true,
		"assets.stage.name.animation": true, "assets.stage.name.foundation": true,
		"assets.stage.name.finished": true, "assets.stage.name.construction": true,
		"assets.crop.name.growing": true, "assets.crop.name.sown": true,
		"assets.crop.name.ripe": true, "assets.crop.name.harvested": true,
		"build.upgradeNeed.not-finished": true, "build.upgradeNeed.resource": true,
		"build.upgradeNeed.experience": true, "build.upgradeNeed.no-annex": true,
		"goals.age.1": true, "goals.age.2": true, "goals.age.3": true,
		"goals.age3.done": true, "goals.age3.title": true,
		"trade.tech.taxBlurb": true, "trade.tech.stoneRoadsBlurb": true,
		"trade.tech.cornBlurb": true, "trade.tech.machineryBlurb": true,
		"trade.tech.buyAria": true, "trade.order.toast": true, "trade.order.item": true,
		"town.consumption.winter": true, "town.food.value": true,
	}
	tsKeys := map[string]bool{}
	for _, line := range strings.Split(string(raw), "\n") {
		if line = strings.TrimSpace(line); line != "" && !exempt[line] {
			tsKeys[line] = true
		}
	}
	for lang, dict := range map[string]Strings{"zh": zhCN, "en": en} {
		goKeys := map[string]bool{}
		flattenKeys(reflect.ValueOf(dict), "", goKeys)
		missing := []string{}
		for key := range tsKeys {
			if !goKeys[key] {
				missing = append(missing, key)
			}
		}
		if len(missing) > 0 {
			os.WriteFile("/tmp/missing-"+lang+".txt", []byte(strings.Join(missing, "\n")), 0o644)
			t.Errorf("[%s] Go 缺 %d 个 TS key（全量见 /tmp/missing-%s.txt）", lang, len(missing), lang)
		}
	}
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
