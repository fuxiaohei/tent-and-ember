package simtest

import (
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const miniGolden = `{
  "note": "synthetic",
  "random": {
    "hash2": [{"input": [0, 0, 7], "value": 0.5}],
    "hashUnit": [],
    "valueNoise": [],
    "mulberry32": [{"seed": 7, "values": [0.1, 0.2]}],
    "fnv1a": [{"input": "cove", "value": 3444816370}]
  },
  "time": {
    "clock": [{"seconds": 0, "clock": "0:00"}],
    "calendar": [{"seconds": 0, "calendar": "spring d1 y1"}],
    "advance": [{"input": [100, 1, 1], "seconds": 700}]
  },
  "maps": [{
    "seed": 7, "name": "cove", "cells": 12,
    "terrain": {"grass": 10, "water": 2},
    "tilesHash": 42, "cover": {"forest": 3},
    "trees": 5, "rocks": 2, "propsHash": 43,
    "woodTotal": 100, "stoneTotal": 40, "fishTotal": 9, "fishHash": 44,
    "sampleTree": {"col": 1, "row": 2, "x": 0.5, "z": -0.25, "scale": 1, "yaw": 3.1416, "wood": 20}
  }],
  "villagers": {
    "camp": [15, 20], "mapSeed": 7,
    "roster": [{"id": 1, "name": "A", "seed": 9}]
  }
}`

func writeTemp(t *testing.T, name, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestLoadGolden(t *testing.T) {
	g, err := LoadGolden(writeTemp(t, "golden.json", miniGolden))
	if err != nil {
		t.Fatalf("LoadGolden: %v", err)
	}
	if g.Note != "synthetic" || len(g.Maps) != 1 {
		t.Fatalf("解析不完整: %+v", g)
	}
	if g.Random.Fnv1a[0].Value != 3444816370 {
		t.Fatalf("fnv1a uint32 值 = %d", g.Random.Fnv1a[0].Value)
	}
	if g.Maps[0].Terrain["grass"] != 10 || g.Villagers.Roster[0].Seed != 9 {
		t.Fatalf("字段解析不对: %+v", g.Maps[0])
	}
	if g.Time.Advance[0].Seconds != 700 {
		t.Fatalf("advance.seconds = %v", g.Time.Advance[0].Seconds)
	}
}

func TestLoadGoldenRejectsUnknownFields(t *testing.T) {
	bad := strings.Replace(miniGolden, `"note": "synthetic"`, `"note": "synthetic", "extra": 1`, 1)
	if _, err := LoadGolden(writeTemp(t, "golden.json", bad)); err == nil {
		t.Fatal("未知字段应报错（格式漂移必须显式改 simtest/golden.go）")
	}
}

// TestLoadRealGolden 校验入库夹具可读且是「真货」（非空壳）。
func TestLoadRealGolden(t *testing.T) {
	path := filepath.Join("..", "..", "testdata", "golden", "golden.json")
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("缺少入库夹具 %s: %v", path, err)
	}
	g, err := LoadGolden(path)
	if err != nil {
		t.Fatalf("LoadGolden(入库夹具): %v", err)
	}
	if len(g.Maps) != 3 {
		t.Fatalf("maps = %d, want 3", len(g.Maps))
	}
	if g.Maps[0].Seed != 20261113 || g.Maps[0].Trees <= 0 || g.Maps[0].Rocks <= 0 {
		t.Fatalf("maps[0] 读数异常: seed=%d trees=%d rocks=%d", g.Maps[0].Seed, g.Maps[0].Trees, g.Maps[0].Rocks)
	}
	if len(g.Villagers.Roster) == 0 {
		t.Fatal("villagers.roster 不应为空")
	}
	if g.Random.Fnv1a[0].Value != 3444816370 {
		t.Fatalf("fnv1a('cove') = %d, want 3444816370", g.Random.Fnv1a[0].Value)
	}
	if math.Abs(g.Random.Hash2[0].Value-0.5961607652716339) > 1e-15 {
		t.Fatalf("hash2[0] = %v", g.Random.Hash2[0].Value)
	}
}
