package sim

import "testing"

// 镜像 TS test/core/seed.test.ts（rev 5b450ca）。

func TestParseSeedNumbersTextAndEmpty(t *testing.T) {
	// TS parseSeed(null) / parseSeed(undefined) / parseSeed('') 都返回 null；
	// Go 字符串只有空串一态，三合一断言。
	if _, ok := ParseSeed(""); ok {
		t.Fatal("空值应返回 null")
	}

	if got, ok := ParseSeed("0"); !ok || got != 0 {
		t.Fatalf("parseSeed('0') = %d,%v，期望 0", got, ok)
	}
	if got, ok := ParseSeed("123"); !ok || got != 123 {
		t.Fatalf("parseSeed('123') = %d，期望 123", got)
	}
	if got, ok := ParseSeed("-1"); !ok || got != 0xffffffff {
		t.Fatalf("parseSeed('-1') = %d，期望 0xffffffff", got)
	}
	if got, ok := ParseSeed("cove"); !ok || got != Fnv1a("cove") {
		t.Fatalf("parseSeed('cove') = %d，期望 fnv1a('cove')", got)
	}

	if got := ResolveSeed(""); got != DefaultSeed {
		t.Fatalf("resolveSeed(null) = %d，期望默认种子 %d", got, DefaultSeed)
	}
	if got := ResolveSeed("0"); got != 0 {
		t.Fatalf("resolveSeed('0') = %d，期望 0", got)
	}
}
