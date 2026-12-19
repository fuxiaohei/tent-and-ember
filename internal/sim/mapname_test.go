package sim

import "testing"

// TestMapNameWords 镜像 TS mapName.test（v0.4.16）：词表 100 个，同种子同名。
func TestMapNameWords(t *testing.T) {
	if len(MapNameWords) != 100 {
		t.Fatalf("词表 = %d 个，want 100", len(MapNameWords))
	}
	for seed := uint32(0); seed < 100; seed++ {
		name := MapNameOf(seed)
		inside := false
		for _, word := range MapNameWords {
			if word == name {
				inside = true
				break
			}
		}
		if !inside {
			t.Fatalf("MapNameOf(%d) = %q 不在词表", seed, name)
		}
		if name != MapNameOf(seed) {
			t.Fatalf("MapNameOf(%d) 不稳定", seed)
		}
	}
}

// TestMapNameRandom 镜像 TS「随机地名来自词表，且不会连续抽到同一个名字」（v0.4.16）。
func TestMapNameRandom(t *testing.T) {
	current := MapNameWords[0]
	for i := 0; i < 100; i++ {
		name := RandomMapName(current)
		if name == current {
			t.Fatalf("第 %d 次抽到 current %q", i, name)
		}
		inside := false
		for _, word := range MapNameWords {
			if word == name {
				inside = true
				break
			}
		}
		if !inside {
			t.Fatalf("随机名 %q 不在词表", name)
		}
	}
	if name := RandomMapName(""); name == "" {
		t.Fatal("空 current 抽空名")
	}
}
