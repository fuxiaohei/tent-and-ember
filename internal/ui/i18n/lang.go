// Package i18n 是 UI 文案（TS src/strings）：语种状态 + 两本字典。
// 组件一律拿 `T()` 当前语种字典渲染，不感知语种；`T()` 订阅语言信号，
// 切语言时 Dynamic 子树自动重建（TS strings Proxy + createSignal 同款）。
//
// 覆盖面：5.2 先迁启动页用到的 start/save/timeline/season/lang 五段，
// 5.7 补全整表（zh 754 / en 984）+ 打磨；语种持久化归 P6.3。
package i18n

import (
	"strings"
	"sync"

	"github.com/nsgo-dev/nsgo/core"
)

// Lang 是语种 id（TS Lang）。
type Lang string

const (
	LangEN   Lang = "en"
	LangZhCN Lang = "zh-CN"
)

// Langs 是语种表（TS LANGS 顺序：侧栏排列）。
var Langs = []Lang{LangEN, LangZhCN}

// LangNames 是语种自称，不翻译（TS LANG_NAMES）。
var LangNames = map[Lang]string{
	LangEN:   "English",
	LangZhCN: "简体中文",
}

// ParseLang 只认表里的值（TS parseLang）。
func ParseLang(raw string) (Lang, bool) {
	for _, lang := range Langs {
		if lang == Lang(raw) {
			return lang, true
		}
	}
	return "", false
}

// DefaultLang 按偏好顺序找第一个认得的语言（TS defaultLang）：zh 开头给 zh-CN，
// en 开头给 en，都不认得给 en。
func DefaultLang(languages []string) Lang {
	for _, language := range languages {
		lower := []rune(language)
		for i := range lower {
			if 'A' <= lower[i] && lower[i] <= 'Z' {
				lower[i] += 'a' - 'A'
			}
		}
		code := string(lower)
		if len(code) >= 2 && code[:2] == "zh" {
			return LangZhCN
		}
		if len(code) >= 2 && code[:2] == "en" {
			return LangEN
		}
	}
	return LangEN
}

var (
	langMu sync.RWMutex
	// current 缺省按系统语言（TS defaultLang 语义：zh*→zh-CN，其余→en）；
	// Bind 时读持久化偏好覆盖（P6.3，core.Persisted 对应 TS localStorage 'tent-and-ember/lang'；
	// D1 P9.0 起键前缀 tent-and-ember，旧 tiny-town/lang 不再读）。
	current = LangEN
	langSig *core.Signal[Lang]
	// langPref 是持久化的语种偏好（空串=没存过，退系统语言）。
	langPref *core.Persisted[string]
)

// defaultLangOf 是 TS defaultLang：zh*→zh-CN、其余→en（只认表里的两档）。
func defaultLangOf(system string) Lang {
	code := strings.ToLower(system)
	if strings.HasPrefix(code, "zh") {
		return LangZhCN
	}
	return LangEN
}

// Bind 把语言信号挂到 scope（应用根调一次）；重复调用忽略。
// 语种优先级（TS readLang）：存过的偏好 → 系统语言 → en。
func Bind(cx *core.Scope) {
	langMu.Lock()
	defer langMu.Unlock()
	if langSig == nil {
		langPref = core.NewPersisted[string](cx, "tent-and-ember/lang", "", core.PersistOptions{})
		if stored, ok := ParseLang(langPref.GetUntracked()); ok {
			current = stored
		} else {
			current = defaultLangOf(cx.Env().Language())
		}
		langSig = core.NewSignal[Lang](cx, current)
	}
}

// Current 是当前语种。
func Current() Lang {
	langMu.RLock()
	defer langMu.RUnlock()
	return current
}

// SetLang 切语种：界面立刻换（TS 同款）；偏好落盘（P6.3，TS writeLang）。
func SetLang(next Lang) {
	if _, ok := ParseLang(string(next)); !ok {
		return
	}
	langMu.Lock()
	current = next
	sig := langSig
	pref := langPref
	langMu.Unlock()
	if sig != nil {
		sig.Set(next)
	}
	if pref != nil {
		pref.Set(string(next)) // 写失败（存储满）不拦本次切换，同 TS writeLang
	}
}
