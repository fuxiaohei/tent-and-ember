package assets

import (
	"strings"
	"testing"

	"github.com/nsgo-dev/game/pkg/loaderr"
)

type manifest struct {
	Name  string `json:"name"`
	Count int    `json:"count"`
}

func TestDecodeJSON(t *testing.T) {
	var m manifest
	if err := DecodeJSON("resources/manifest.json", []byte(`{"name":"a","count":3}`), &m); err != nil {
		t.Fatalf("合法 JSON 应通过: %v", err)
	}
	if m.Name != "a" || m.Count != 3 {
		t.Fatalf("解码结果 = %+v", m)
	}
}

func TestDecodeJSONUnknownField(t *testing.T) {
	var m manifest
	err := DecodeJSON("resources/manifest.json", []byte("{\n  \"name\": \"a\",\n  \"extra\": 1\n}"), &m)
	if err == nil {
		t.Fatal("未知字段应报错")
	}
	le, ok := loaderr.As(err)
	if !ok {
		t.Fatalf("错误应为 *loaderr.Error，得到 %T: %v", err, err)
	}
	if le.File != "resources/manifest.json" {
		t.Fatalf("File = %q", le.File)
	}
	if le.Line != 3 {
		t.Fatalf("未知字段应定位到第 3 行，得到 %d", le.Line)
	}
	if le.Fix == "" {
		t.Fatal("loaderr 错误必须带 fix")
	}
}

func TestDecodeJSONSyntaxError(t *testing.T) {
	var m manifest
	err := DecodeJSON("resources/manifest.json", []byte("{\"name\": "), &m)
	le, ok := loaderr.As(err)
	if !ok {
		t.Fatalf("错误应为 *loaderr.Error，得到 %T: %v", err, err)
	}
	if le.File != "resources/manifest.json" || le.Line == 0 {
		t.Fatalf("语法错误应带文件名与行号: %+v", le)
	}
	if msg := err.Error(); !strings.Contains(msg, "resources/manifest.json") {
		t.Fatalf("消息应含文件名: %s", msg)
	}
}
