package assets

import (
	"errors"
	"strings"
	"testing"

	"github.com/nsgo-dev/game/pkg/loaderr"
)

// TestReadError 钉住读取失败的错误形状：必须是 *loaderr.Error（带文件名与 fix），
// 且底层哨兵可 errors.Is 取到（WithFile 对非 *Error 原样返回，须先经 Errorf 建壳）。
func TestReadError(t *testing.T) {
	sentinel := errors.New("asset missing")
	err := readError("models/x.glb", sentinel)
	le, ok := loaderr.As(err)
	if !ok {
		t.Fatalf("错误应为 *loaderr.Error，得到 %T: %v", err, err)
	}
	if le.File != "models/x.glb" {
		t.Errorf("File = %q", le.File)
	}
	if le.Fix == "" {
		t.Error("必须带 fix")
	}
	if !strings.Contains(le.Problem, "资源读取失败") {
		t.Errorf("Problem = %q", le.Problem)
	}
	if !errors.Is(err, sentinel) {
		t.Error("应保留底层哨兵（errors.Is 可取）")
	}
}

// TestOptionValueStrict 钉住选项值的严格形状：string / []string 收，
// null / 数字 / 布尔 / 嵌套数组 / 对象拒（null 曾被静默收成空串假数据）。
func TestOptionValueStrict(t *testing.T) {
	for _, in := range []string{`"short"`, `["none","basket"]`} {
		if _, err := decodeOption(in); err != nil {
			t.Errorf("%s 应通过: %v", in, err)
		}
	}
	if o, _ := decodeOption(`"short"`); o.One != "short" || o.IsList() {
		t.Errorf("字符串形态解错: %+v", o)
	}
	if o, _ := decodeOption(`["none","basket"]`); !o.IsList() || len(o.Many) != 2 {
		t.Errorf("数组形态解错: %+v", o)
	}
	for _, in := range []string{`null`, `5`, `true`, `[1,2]`, `["a",["b"]]`, `{"a":"b"}`, `[null]`, `["a",null]`} {
		if o, err := decodeOption(in); err == nil {
			t.Errorf("%s 应报错，得到 %+v", in, o)
		}
	}
}

func decodeOption(in string) (OptionValue, error) {
	var m map[string]OptionValue
	err := DecodeJSON("models/piece.json", []byte(`{"pack":`+in+`}`), &m)
	return m["pack"], err
}

// TestFieldsNullNoPanic：fields 是值类型 map，JSON null 条目解成零值、
// Files() 不 panic（指针 map 曾在此空指针崩溃）。
func TestFieldsNullNoPanic(t *testing.T) {
	var f FieldsIndex
	err := DecodeJSON("models/field.json", []byte(`{"fields":{"a":null}}`), &f)
	if err != nil {
		t.Fatalf("null 条目应解成零值而不是报错: %v", err)
	}
	if got := len(f.Files()); got != 0 {
		t.Errorf("零值条目不应产出文件记录，得到 %d", got)
	}
}
