package main

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// TestReleaseVersionAndMetadata 钉 P8.3 RC 发布前置：nsgo.yaml 与 game.yaml 的
// 版本号一致且为合法语义化版本，release.github 指向发布仓库，RELEASE.md 存在并记录版本。
func TestReleaseVersionAndMetadata(t *testing.T) {
	root := repoPath(t)
	read := func(rel string) string {
		data, err := os.ReadFile(filepath.Join(root, rel))
		if err != nil {
			t.Fatalf("读 %s：%v", rel, err)
		}
		return string(data)
	}
	nsgoYAML := read("cmd/tiny-town/nsgo.yaml")
	gameYAML := read("cmd/tiny-town/game.yaml")
	field := func(text, key string) string {
		re := regexp.MustCompile(`(?m)^` + regexp.QuoteMeta(key) + `:\s*(.+?)\s*$`)
		m := re.FindStringSubmatch(text)
		if len(m) < 2 {
			return ""
		}
		return m[1]
	}
	version := field(nsgoYAML, "version")
	if version == "" {
		t.Fatal("nsgo.yaml 缺 version")
	}
	if !regexp.MustCompile(`^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$`).MatchString(version) {
		t.Errorf("nsgo.yaml version 非语义化版本：%q", version)
	}
	if got := field(gameYAML, "appVersion"); got != version {
		t.Errorf("game.yaml appVersion=%q 与 nsgo.yaml version=%q 不同步", got, version)
	}
	if !strings.Contains(nsgoYAML, "github: fuxiaohei/tent-and-ember") {
		t.Error("nsgo.yaml 缺 release.github: fuxiaohei/tent-and-ember（D1 P9.0 随上游）")
	}
	if !strings.Contains(nsgoYAML, "id: dev.tent-and-ember.app") {
		t.Error("nsgo.yaml 产品 Id 未随 D1 改 dev.tent-and-ember.app")
	}
	release := read("RELEASE.md")
	if !strings.Contains(release, version) {
		t.Errorf("RELEASE.md 未记录当前版本 %s", version)
	}
	if !strings.Contains(release, "回滚") {
		t.Error("RELEASE.md 缺回滚方案")
	}
	rollout := read("docs/p8.4-parallel-rollout.md")
	for _, need := range []string{"旧 Web", "一个版本周期", "监控", "反馈", "回滚", "退出标准", "scripts/verify-release.mjs"} {
		if !strings.Contains(rollout, need) {
			t.Errorf("docs/p8.4-parallel-rollout.md 缺 %q", need)
		}
	}
	for _, rel := range []string{".github/ISSUE_TEMPLATE/bug_report.md", "scripts/verify-release.mjs"} {
		if _, err := os.Stat(filepath.Join(root, rel)); err != nil {
			t.Errorf("缺 P8.4 交付物 %s：%v", rel, err)
		}
	}
}
