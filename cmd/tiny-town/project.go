package main

import (
	_ "embed"

	"github.com/nsgo-dev/game/pkg/project"
)

// gameYAML 是游戏的工程文件：名称、id、版本、窗口与导出预设（四端）。
// 改动后运行 go run github.com/nsgo-dev/game/cmd/game project sync 同步 nsgo.yaml。
//
//go:embed game.yaml
var gameYAML []byte

// Project 是解析后的 game.yaml。
var Project = project.MustParse(gameYAML)
