package assets

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/nsgo-dev/game/pkg/loaderr"
)

// 音频语料目录（相对本包目录）：只读，绝不写。
const audioDir = "../../cmd/tiny-town/resources/audio"

func loadAudioManifest(t *testing.T) *AudioManifest {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(audioDir, "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var m AudioManifest
	if err := DecodeJSON("audio/manifest.json", data, &m); err != nil {
		t.Fatalf("音频清单应能严格解码: %v", err)
	}
	return &m
}

// TestAudioManifest 全语料校验：清单 20 条声音的 WAV 都要能装载，
// 且格式/循环点约定成立（music 立体声带 smpl 循环，sfx 单发单声道）。
func TestAudioManifest(t *testing.T) {
	m := loadAudioManifest(t)
	if len(m.Sounds) != 20 {
		t.Errorf("声音条数 = %d，期望 20", len(m.Sounds))
	}
	for _, ref := range m.Refs() {
		snd := ref.Sound
		switch snd.Kind {
		case "music":
			if snd.Loop == nil || snd.Channels != 2 {
				t.Errorf("%s: music 应立体声带循环，得到 channels=%d loop=%v", snd.Name, snd.Channels, snd.Loop)
			}
		case "sfx":
			if snd.Loop != nil || snd.Channels != 1 {
				t.Errorf("%s: sfx 应单声道单发，得到 channels=%d loop=%v", snd.Name, snd.Channels, snd.Loop)
			}
		default:
			t.Errorf("%s: kind %q 不认得", snd.Name, snd.Kind)
		}
		data, err := os.ReadFile(filepath.Join(audioDir, snd.File))
		if err != nil {
			t.Errorf("%s: %v", ref.Field, err)
			continue
		}
		if err := ValidateWAV("audio/"+snd.File, data, ref); err != nil {
			t.Errorf("%s: 校验失败: %v", ref.Field, err)
		}
	}
	if got, ok := m.Find("music.spring"); !ok || got.Sound.Loop == nil {
		t.Error("Find(music.spring) 应找到带循环的记录")
	}
	if _, ok := m.Find("nope"); ok {
		t.Error("Find(nope) 不应命中")
	}
}

// TestWAVErrors 是「失败可诊断」：坏输入要报 *loaderr.Error（文件名、
// 清单字段、期望值、fix），不是裸 error。
func TestWAVErrors(t *testing.T) {
	m := loadAudioManifest(t)
	musicRef, _ := m.Find("music.spring")
	sfxRef, _ := m.Find("sfx.toast")
	music, err := os.ReadFile(filepath.Join(audioDir, musicRef.Sound.File))
	if err != nil {
		t.Fatal(err)
	}
	sfx, err := os.ReadFile(filepath.Join(audioDir, sfxRef.Sound.File))
	if err != nil {
		t.Fatal(err)
	}

	check := func(name string, data []byte, ref SoundRef, wantProblem string) {
		t.Helper()
		verr := ValidateWAV("audio/"+ref.Sound.File, data, ref)
		le, ok := loaderr.As(verr)
		if !ok {
			t.Fatalf("%s: 错误应为 *loaderr.Error，得到 %T: %v", name, verr, verr)
		}
		if le.File != "audio/"+ref.Sound.File {
			t.Errorf("%s: File = %q", name, le.File)
		}
		if le.Field != ref.Field {
			t.Errorf("%s: Field = %q，期望 %q", name, le.Field, ref.Field)
		}
		if wantProblem != "" && !strings.Contains(le.Problem, wantProblem) {
			t.Errorf("%s: Problem = %q，期望含 %q", name, le.Problem, wantProblem)
		}
		if le.Fix == "" {
			t.Errorf("%s: 必须带 fix", name)
		}
		t.Logf("%s → %v", name, verr)
	}

	// 坏 sha256。
	bad := musicRef
	badSound := *musicRef.Sound
	badSound.SHA256 = strings.Repeat("0", 64)
	bad.Sound = &badSound
	check("坏sha256", music, bad, "sha256")

	// 坏帧数。
	bad = musicRef
	badSound = *musicRef.Sound
	badSound.Frames = 1
	bad.Sound = &badSound
	check("坏帧数", music, bad, "帧数")

	// 坏循环点（清单 loop 与 smpl 不符）。
	bad = musicRef
	badSound = *musicRef.Sound
	badSound.Loop = &Loop{StartFrames: 0, EndFrames: 100}
	bad.Sound = &badSound
	check("坏循环点", music, bad, "循环点")

	// 单发却带 smpl（拿 sfx 的记录套 music 的字节）。
	bad = sfxRef
	badSound = *sfxRef.Sound
	badSound.File = musicRef.Sound.File
	badSound.Bytes = musicRef.Sound.Bytes
	badSound.SHA256 = musicRef.Sound.SHA256
	badSound.Channels = musicRef.Sound.Channels
	badSound.SampleRate = musicRef.Sound.SampleRate
	badSound.Frames = musicRef.Sound.Frames
	badSound.DurationSeconds = musicRef.Sound.DurationSeconds
	bad.Sound = &badSound
	check("单发带smpl", music, bad, "单发")

	// 循环却没 smpl（拿 music 的记录套 sfx 的字节）。
	bad = musicRef
	badSound = *musicRef.Sound
	badSound.File = sfxRef.Sound.File
	badSound.Bytes = sfxRef.Sound.Bytes
	badSound.SHA256 = sfxRef.Sound.SHA256
	badSound.Channels = sfxRef.Sound.Channels
	badSound.SampleRate = sfxRef.Sound.SampleRate
	badSound.Frames = sfxRef.Sound.Frames
	badSound.DurationSeconds = sfxRef.Sound.DurationSeconds
	bad.Sound = &badSound
	check("循环没smpl", sfx, bad, "smpl")

	// 非 WAV 字节（哈希/大小先对上，才能走到格式检查）。
	bad = musicRef
	badSound = *musicRef.Sound
	payload := []byte("hello")
	sum := sha256.Sum256(payload)
	badSound.Bytes = len(payload)
	badSound.SHA256 = hex.EncodeToString(sum[:])
	badSound.Frames = 1
	badSound.DurationSeconds = 0
	bad.Sound = &badSound
	check("非WAV", payload, bad, "RIFF/WAVE")
}
