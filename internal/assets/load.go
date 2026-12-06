package assets

import (
	"bytes"
	"encoding/json"

	"github.com/nsgo-dev/game/pkg/loaderr"
	"github.com/nsgo-dev/nsgo/core"
)

// loadFix 是装载错误的通用 fix 提示；具体装载器可在包装时换成更精确的建议。
const loadFix = "按报错改正该字段后重试；资源约定见 assets/README.md"

// DecodeJSON 严格解码 JSON 资产到 v（未知字段即报错），返回的错误是
// *loaderr.Error 并经 LocateJSON 定位到出错字段的行列。它是 LoadJSON 的
// 同步内核，测试与非异步路径直接用它。
func DecodeJSON(path string, data []byte, v any) error {
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return loaderr.LocateJSON(err, path, data, loadFix)
	}
	return nil
}

// readError 把 core.Scope.ReadAsset 的读取失败变成可诊断的 *loaderr.Error。
// 注意 WithFile 对非 *Error 原样返回，所以先经 Errorf 建壳（%w 保链）再补文件名。
func readError(path string, err error) error {
	return loaderr.WithFile(loaderr.Errorf("", loadFix, "资源读取失败: %w", err), path)
}

// LoadJSON 经 core.Scope.ReadAsset 装载 resources/ 下的 JSON 资产并严格解码到 v。
// path 是 resources/ 下的相对路径（报错定位用；ReadAsset 只收 asset: URL，这里补 scheme）。
// 错误都是 *loaderr.Error（loaderr.As 可取）：读取失败带文件名，解码失败带行列。
// done 调用恰好一次（scope 销毁后框架丢弃结果时为零次）。
func LoadJSON(cx *core.Scope, path string, v any, done func(err error)) {
	cx.ReadAsset("asset:"+path, func(data []byte, err error) {
		if err != nil {
			done(readError(path, err))
			return
		}
		done(DecodeJSON(path, data, v))
	})
}
