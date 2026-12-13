package sim

// farm_equal_test.go：PlantationFarm.Equal / FarmField.Equal 的**字段覆盖**测试。
//
// 手写比较最大的风险是「新加字段忘了比」——界面就不更新，且没有任何报错。
// 这里用反射逐个改写结构的每个字段（递归进结构体/指针/切片），断言 Equal 一定
// 判不等。字段加进结构体而没进 Equal，这个测试立刻红。

import (
	"reflect"
	"testing"
)

// mutateOne 改掉 v 里第一个可改的标量（递归进结构体/指针），返回是否改到。
func mutateOne(v reflect.Value) bool {
	switch v.Kind() {
	case reflect.Pointer:
		if v.IsNil() {
			v.Set(reflect.New(v.Type().Elem()))
			return true
		}
		return mutateOne(v.Elem())
	case reflect.Struct:
		for i := 0; i < v.NumField(); i++ {
			if mutateOne(v.Field(i)) {
				return true
			}
		}
		return false
	case reflect.Slice:
		v.Set(reflect.Append(v, reflect.Zero(v.Type().Elem())))
		return true
	case reflect.String:
		v.SetString(v.String() + "x")
		return true
	case reflect.Bool:
		v.SetBool(!v.Bool())
		return true
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		v.SetInt(v.Int() + 1)
		return true
	case reflect.Float32, reflect.Float64:
		v.SetFloat(v.Float() + 1)
		return true
	}
	return false
}

func makeFarm() PlantationFarm {
	at := 100.0
	harvested := 200.0
	send := 30.0
	return PlantationFarm{
		Coord:   TileCoord{Col: 3, Row: 4},
		Order:   []TileCoord{{Col: 3, Row: 5}, {Col: 4, Row: 4}},
		Fields:  []FarmField{{Coord: TileCoord{Col: 3, Row: 5}, Home: TileCoord{Col: 3, Row: 4}, Crop: "berry", PlantedAt: &at, Yield: 40, GrownSeconds: 500, RipenedAt: &at, HarvestedAt: &harvested, Collected: 12}},
		Crop:    "berry",
		Stored:  7.5,
		SendAt:  &send,
		Harvest: &FarmHarvest{Field: 0, LastAt: 300},
		LastAt:  400,
	}
}

func TestPlantationFarmEqualCoversAllFields(t *testing.T) {
	typ := reflect.TypeOf(PlantationFarm{})
	for i := 0; i < typ.NumField(); i++ {
		a, b := makeFarm(), makeFarm()
		if !mutateOne(reflect.ValueOf(&b).Elem().Field(i)) {
			t.Fatalf("字段 %s 无法变异（测试器缺口）", typ.Field(i).Name)
		}
		if a.Equal(b) {
			t.Errorf("字段 %s 变了但 Equal 判相等（漏比较）", typ.Field(i).Name)
		}
	}
	if !makeFarm().Equal(makeFarm()) {
		t.Fatal("相同的两份判为不等")
	}
}

func TestFarmFieldEqualCoversAllFields(t *testing.T) {
	typ := reflect.TypeOf(FarmField{})
	for i := 0; i < typ.NumField(); i++ {
		a, b := makeFarm(), makeFarm()
		if !mutateOne(reflect.ValueOf(&b).Elem().FieldByName("Fields").Index(0).Field(i)) {
			t.Fatalf("字段 %s 无法变异（测试器缺口）", typ.Field(i).Name)
		}
		if a.Equal(b) {
			t.Errorf("FarmField.%s 变了但 Equal 判相等（漏比较）", typ.Field(i).Name)
		}
	}
}
