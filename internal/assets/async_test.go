package assets

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/nsgo-dev/game/pkg/loaderr"
	"github.com/nsgo-dev/nsgo/core"
)

// 异步入口（LoadJSON/LoadModels/LoadGLBAsset/LoadSoundAsset）的端到端测试：
// 假宿主 core.Scope（core.NewRoot）+ 按需投递的 Post 队列。
// 这层曾漏掉「ReadAsset 只收 asset: URL」——裸路径在运行时全断，只有端到端能抓到。

type asyncHarness struct {
	root  *core.Scope
	posts chan func()
}

func newAsyncHarness(files map[string][]byte) *asyncHarness {
	h := &asyncHarness{posts: make(chan func(), 32)}
	h.root = core.NewRoot(core.RootOptions{
		Post: func(fn func()) { h.posts <- fn },
		ReadAsset: func(_ context.Context, path string) ([]byte, error) {
			if data, ok := files[path]; ok {
				return data, nil
			}
			return nil, fs.ErrNotExist
		},
	})
	return h
}

// wait 泵掉 Post 队列直到 fired 关闭（超时即红）。
func (h *asyncHarness) wait(t *testing.T, fired <-chan struct{}) {
	t.Helper()
	for {
		select {
		case <-fired:
			return
		case fn := <-h.posts:
			fn()
		case <-time.After(3 * time.Second):
			t.Fatal("装载回调 3s 内没有完成")
		}
	}
}

// TestLoadJSONAsset：成功解码 + 读失败是 *loaderr.Error（带文件名、能 errors.Is 哨兵）。
func TestLoadJSONAsset(t *testing.T) {
	h := newAsyncHarness(map[string][]byte{"models/field.json": []byte(`{"fields":{}}`)})
	defer h.root.Dispose()

	fired := make(chan struct{})
	var f FieldsIndex
	var err error
	LoadJSON(h.root, "models/field.json", &f, func(e error) { err = e; close(fired) })
	h.wait(t, fired)
	if err != nil {
		t.Fatalf("合法 JSON 应装载成功: %v", err)
	}

	fired = make(chan struct{})
	LoadJSON(h.root, "models/nope.json", &f, func(e error) { err = e; close(fired) })
	h.wait(t, fired)
	le, ok := loaderr.As(err)
	if !ok {
		t.Fatalf("读失败应为 *loaderr.Error，得到 %T: %v", err, err)
	}
	if le.File != "models/nope.json" {
		t.Errorf("File = %q", le.File)
	}
	if !errors.Is(err, core.ErrAssetNotFound) {
		t.Error("应保留 core.ErrAssetNotFound 哨兵")
	}
}

// TestLoadModelsAsset：四份真清单经假宿主端到端装载。
func TestLoadModelsAsset(t *testing.T) {
	files := map[string][]byte{}
	for _, name := range []string{"building.json", "field.json", "nature.json", "villager.json"} {
		data, err := os.ReadFile(filepath.Join(modelsDir, name))
		if err != nil {
			t.Fatal(err)
		}
		files["models/"+name] = data
	}
	h := newAsyncHarness(files)
	defer h.root.Dispose()

	fired := make(chan struct{})
	var m *Models
	var err error
	LoadModels(h.root, func(mm *Models, e error) { m, err = mm, e; close(fired) })
	h.wait(t, fired)
	if err != nil {
		t.Fatalf("四份清单应装载成功: %v", err)
	}
	if got := len(m.Files()); got != 99 {
		t.Errorf("文件记录 = %d，期望 99", got)
	}
}

// TestLoadGLBAsset：真 GLB + 真记录经假宿主端到端装载对账。
func TestLoadGLBAsset(t *testing.T) {
	m := loadManifests(t)
	var rec FileRef
	for _, r := range m.Files() {
		if r.File == "building.base-camp.finished.glb" {
			rec = r
			break
		}
	}
	if rec.File == "" {
		t.Fatal("找不到 base-camp finished 记录")
	}
	data, err := os.ReadFile(filepath.Join(modelsDir, rec.File))
	if err != nil {
		t.Fatal(err)
	}
	h := newAsyncHarness(map[string][]byte{"models/" + rec.File: data})
	defer h.root.Dispose()

	fired := make(chan struct{})
	var glb *GLB
	LoadGLBAsset(h.root, rec, func(g *GLB, e error) {
		glb, err = g, e
		close(fired)
	})
	h.wait(t, fired)
	if err != nil {
		t.Fatalf("GLB 应装载成功: %v", err)
	}
	if len(glb.Nodes) != len(rec.Nodes) {
		t.Errorf("节点 = %d，清单 = %d", len(glb.Nodes), len(rec.Nodes))
	}
}

// TestLoadSoundAssetMissing：读失败同样走 readError（*loaderr.Error + 哨兵）。
func TestLoadSoundAssetMissing(t *testing.T) {
	m := loadAudioManifest(t)
	ref, _ := m.Find("sfx.toast")
	h := newAsyncHarness(map[string][]byte{})
	defer h.root.Dispose()

	fired := make(chan struct{})
	var err error
	LoadSoundAsset(h.root, ref, func(e error) { err = e; close(fired) })
	h.wait(t, fired)
	le, ok := loaderr.As(err)
	if !ok {
		t.Fatalf("读失败应为 *loaderr.Error，得到 %T: %v", err, err)
	}
	if le.File != "audio/sfx.toast.wav" {
		t.Errorf("File = %q", le.File)
	}
	if !errors.Is(err, core.ErrAssetNotFound) {
		t.Error("应保留 core.ErrAssetNotFound 哨兵")
	}
}
