package assets

import (
	"crypto/sha256"
	"encoding/binary"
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

// TestAudioManifest 全语料校验：清单 34 条声音（P6.1-0 起）的 WAV 都要能装载，
// 且格式/循环点约定成立（music 立体声带 smpl 循环，sfx 单发单声道，
// ambience 床循环 / 变体单发）。
func TestAudioManifest(t *testing.T) {
	m := loadAudioManifest(t)
	if len(m.Sounds) != 34 {
		t.Errorf("声音条数 = %d，期望 34", len(m.Sounds))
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
		case "ambience":
			// 环境音：雨/风床循环、鸟/虫变体单发（都单声道）
			if snd.Channels != 1 {
				t.Errorf("%s: ambience 应单声道，得到 channels=%d", snd.Name, snd.Channels)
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

	// 坏帧数（loop 收进声称帧数内，让格式检查先报）。
	bad = musicRef
	badSound = *musicRef.Sound
	badSound.Frames = 1
	badSound.Loop = &Loop{StartFrames: 0, EndFrames: 1}
	bad.Sound = &badSound
	check("坏帧数", music, bad, "帧数")

	// 坏循环点（区间合法但与 smpl 不符）。
	bad = musicRef
	badSound = *musicRef.Sound
	badSound.Loop = &Loop{StartFrames: 1, EndFrames: badSound.Frames}
	bad.Sound = &badSound
	check("坏循环点", music, bad, "循环点")

	// kind ↔ loop 自洽。
	bad = musicRef
	badSound = *musicRef.Sound
	badSound.Loop = nil
	bad.Sound = &badSound
	check("music无循环", music, bad, "loop:null")
	bad = sfxRef
	badSound = *sfxRef.Sound
	badSound.Loop = &Loop{StartFrames: 0, EndFrames: badSound.Frames}
	bad.Sound = &badSound
	check("sfx带循环", sfx, bad, "单发")

	// loop 越界。
	bad = musicRef
	badSound = *musicRef.Sound
	badSound.Loop = &Loop{StartFrames: 0, EndFrames: badSound.Frames + 1}
	bad.Sound = &badSound
	check("loop越界", music, bad, "越出")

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

	// 循环却没 smpl（拿 music 的记录套 sfx 的字节；loop 收进 sfx 帧数内）。
	bad = musicRef
	badSound = *musicRef.Sound
	badSound.File = sfxRef.Sound.File
	badSound.Bytes = sfxRef.Sound.Bytes
	badSound.SHA256 = sfxRef.Sound.SHA256
	badSound.Channels = sfxRef.Sound.Channels
	badSound.SampleRate = sfxRef.Sound.SampleRate
	badSound.Frames = sfxRef.Sound.Frames
	badSound.DurationSeconds = sfxRef.Sound.DurationSeconds
	badSound.Loop = &Loop{StartFrames: 0, EndFrames: badSound.Frames}
	bad.Sound = &badSound
	check("循环没smpl", sfx, bad, "smpl")

	// 非 WAV 字节（哈希/大小/语义先对上，才能走到格式检查）。
	bad = musicRef
	badSound = *musicRef.Sound
	payload := []byte("hello")
	sum := sha256.Sum256(payload)
	badSound.Bytes = len(payload)
	badSound.SHA256 = hex.EncodeToString(sum[:])
	badSound.Frames = 1
	badSound.DurationSeconds = 0
	badSound.Loop = &Loop{StartFrames: 0, EndFrames: 1}
	bad.Sound = &badSound
	check("非WAV", payload, bad, "RIFF/WAVE")

	// 坏通道 / 坏采样率 / 坏时长 / 坏 bytes。
	for _, tc := range []struct {
		name, want string
		mut        func(*Sound)
	}{
		{"坏通道", "通道数", func(s *Sound) { s.Channels = 3 }},
		{"坏采样率", "采样率", func(s *Sound) { s.SampleRate = 48000 }},
		{"坏时长", "时长", func(s *Sound) { s.DurationSeconds = 1 }},
		{"坏bytes", "大小", func(s *Sound) { s.Bytes = 1 }},
	} {
		bad = musicRef
		badSound = *musicRef.Sound
		tc.mut(&badSound)
		bad.Sound = &badSound
		check(tc.name, music, bad, tc.want)
	}

	// smpl 双循环（字节级把 dwNumSampleLoops 改 2，重算 sha）。
	tampered := append([]byte(nil), music...)
	body := smplOffset(t, tampered)
	binary.LittleEndian.PutUint32(tampered[body+28:body+32], 2)
	bad = musicRef
	badSound = *musicRef.Sound
	sum2 := sha256.Sum256(tampered)
	badSound.SHA256 = hex.EncodeToString(sum2[:])
	bad.Sound = &badSound
	check("smpl双循环", tampered, bad, "个循环")

	// 两侧一致地坏（fmt 通道 0 + 清单通道 0）：须报可诊断错误而不是除零 panic。
	zeroWav := wavWithFmtChannels(t, 0)
	bad = sfxRef
	badSound = Sound{Name: "x", File: "x.wav", Kind: "sfx", Channels: 0, SampleRate: 44100}
	zsum := sha256.Sum256(zeroWav)
	badSound.Bytes = len(zeroWav)
	badSound.SHA256 = hex.EncodeToString(zsum[:])
	bad.Sound = &badSound
	check("零通道", zeroWav, bad, "不合法")
}

// wavWithFmtChannels 造一个 fmt 块自定通道数的最小 WAV（坏输入探针用）。
func wavWithFmtChannels(t *testing.T, channels uint16) []byte {
	t.Helper()
	buf := make([]byte, 0, 48)
	le := binary.LittleEndian
	appendU32 := func(v uint32) { buf = le.AppendUint32(buf, v) }
	appendU16 := func(v uint16) { buf = le.AppendUint16(buf, v) }
	buf = append(buf, "RIFF"...)
	appendU32(40)
	buf = append(buf, "WAVEfmt "...)
	appendU32(16)
	appendU16(1) // PCM
	appendU16(channels)
	appendU32(44100)
	appendU32(44100 * 2)
	appendU16(2)
	appendU16(16)
	buf = append(buf, "data"...)
	appendU32(4)
	buf = append(buf, 0, 0, 0, 0)
	return buf
}

// smplOffset 返回 RIFF 里 smpl 块体的起始偏移。
func smplOffset(t *testing.T, data []byte) int {
	t.Helper()
	for offset := 12; offset+8 <= len(data); {
		size := int(binary.LittleEndian.Uint32(data[offset+4 : offset+8]))
		if string(data[offset:offset+4]) == "smpl" {
			return offset + 8
		}
		offset += 8 + size + size%2
	}
	t.Fatal("没有 smpl 块")
	return 0
}
