package i18n

// TestBilingualParity 是双语全表机械对（5.7-1 对账法的固化 + P5 全 review 抓出的
// 防线缺口）：zh/en 逐键比对——①键集完全一致（含嵌套 map/slice）②字符串值的
// %v 占位符个数一致（参数序由 Fmt 的调用处保证）。5.7 的生成事故（format 桩
// 吃掉插值位）与 WishFmt 废键都该被这道拦住。

import (
	"fmt"
	"reflect"
	"regexp"
	"testing"
)

var placeholderRE = regexp.MustCompile(`%(\[\d+\])?v`)

// dictKeys 把字典摊平成 段.键 → 值（嵌套 struct 展开；map 按元素；[]string 按下标）。
func dictKeys(v reflect.Value, prefix string, out map[string]string) {
	for v.Kind() == reflect.Pointer {
		v = v.Elem()
	}
	if v.Kind() != reflect.Struct {
		return
	}
	t := v.Type()
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		name := prefix + f.Name
		fv := v.Field(i)
		switch fv.Kind() {
		case reflect.String:
			out[name] = fv.String()
		case reflect.Struct:
			dictKeys(fv, name+".", out)
		case reflect.Map:
			iter := fv.MapRange()
			for iter.Next() {
				out[fmt.Sprintf("%s[%s]", name, iter.Key())] = iter.Value().String()
			}
		case reflect.Slice:
			for j := 0; j < fv.Len(); j++ {
				out[fmt.Sprintf("%s[%d]", name, j)] = fv.Index(j).String()
			}
		}
	}
}

func TestBilingualParity(t *testing.T) {
	zhKeys, enKeys := map[string]string{}, map[string]string{}
	dictKeys(reflect.ValueOf(zhCN), "", zhKeys)
	dictKeys(reflect.ValueOf(en), "", enKeys)

	for key, zv := range zhKeys {
		ev, ok := enKeys[key]
		if !ok {
			t.Errorf("zh 有 en 没有：%s = %q", key, zv)
			continue
		}
		if pz, pe := len(placeholderRE.FindAllString(zv, -1)), len(placeholderRE.FindAllString(ev, -1)); pz != pe {
			t.Errorf("占位符个数不齐 %s：zh %d 个 %q / en %d 个 %q", key, pz, zv, pe, ev)
		}
	}
	for key, ev := range enKeys {
		if _, ok := zhKeys[key]; !ok {
			t.Errorf("en 有 zh 没有：%s = %q", key, ev)
		}
	}
	if t.Failed() {
		t.Errorf("zh=%d 键 / en=%d 键", len(zhKeys), len(enKeys))
	}
}
