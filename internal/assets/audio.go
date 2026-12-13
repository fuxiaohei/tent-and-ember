package assets

import (
	"encoding/binary"
	"math"

	"github.com/nsgo-dev/game/pkg/loaderr"
	"github.com/nsgo-dev/nsgo/core"
)

// 本文件是 `cmd/tiny-town/resources/audio/` 的清单与 WAV 校验（P3.4 烘焙产物，
// ADR-005）。manifest.json 携带 WAV 本身推不出的播放语义（loop/gain/kind），
// 是 P6 internal/audio 的播放契约；这里负责装载与结构校验（fmt/smpl/帧数/哈希）。

// AudioManifest 是 models 同级的 resources/audio/manifest.json。
type AudioManifest struct {
	Version   int         `json:"version"`
	Generator string      `json:"generator"`
	Source    AudioSource `json:"source"`
	Format    AudioFormat `json:"format"`
	Gain      string      `json:"gain"`
	Loop      string      `json:"loop"`
	Chain     string      `json:"chain"`
	Sounds    []Sound     `json:"sounds"`
}

// AudioSource 是烘焙来源（TS 参考仓 tag/commit）。
type AudioSource struct {
	Game   string `json:"game"`
	Tag    string `json:"tag"`
	Commit string `json:"commit"`
}

// AudioFormat 是统一的落盘格式（pcm_s16le）。
type AudioFormat struct {
	Container  string `json:"container"`
	Codec      string `json:"codec"`
	SampleRate int    `json:"sampleRate"`
}

// Sound 是一条声音记录。
type Sound struct {
	Name            string      `json:"name"`
	File            string      `json:"file"`
	Kind            string      `json:"kind"` // music / sfx（决定音量总线）
	Channels        int         `json:"channels"`
	SampleRate      int         `json:"sampleRate"`
	Frames          int         `json:"frames"`
	DurationSeconds float64     `json:"durationSeconds"`
	Loop            *Loop       `json:"loop"` // nil = 单发
	Gain            float64     `json:"gain"`
	Peak            float64     `json:"peak"`
	RMS             float64     `json:"rms"`
	Seam            *Seam       `json:"seam,omitempty"` // 仅 music：环点实测
	Score           *SoundScore `json:"score,omitempty"`
	Bytes           int         `json:"bytes"`
	SHA256          string      `json:"sha256"`
}

// Loop 是整文件循环的半开区间 [startFrames,endFrames)（WAV smpl 的 dwEnd 含尾帧）。
type Loop struct {
	StartFrames int `json:"startFrames"`
	EndFrames   int `json:"endFrames"`
}

// Seam 是环点衔接实测（ADR-005 §5）。
type Seam struct {
	MaxAbs     float64 `json:"maxAbs"`
	RMS        float64 `json:"rms"`
	DBFS       float64 `json:"dbfs"`
	WrapHead6s float64 `json:"wrapHead6s"`
	WrapTail6s float64 `json:"wrapTail6s"`
}

// SoundScore 是曲谱溯源：music 记 score/plan 参数，sfx 记 cue 名与音符数。
// 两种形状共用一个 key，故并成一个结构（互斥字段，Validate 里按 kind 收紧）。
type SoundScore struct {
	// music
	Season          string  `json:"season"`
	Seed            int     `json:"seed"`
	Year            int     `json:"year"`
	PieceIndex      int     `json:"pieceIndex"`
	Transposition   int     `json:"transposition"`
	BPM             int     `json:"bpm"`
	LoopBars        int     `json:"loopBars"`
	WindowBarStart  int     `json:"windowBarStart"`
	PieceBars       int     `json:"pieceBars"`
	ReverbSeconds   float64 `json:"reverbSeconds"`
	LoopFrames      int     `json:"loopFrames"`
	LoopFramesIdeal float64 `json:"loopFramesIdeal"`
	QuantumAligned  int     `json:"quantumAligned"`
	// sfx
	Cue       string `json:"cue,omitempty"`
	NoteCount int    `json:"noteCount,omitempty"`
	// ambience（P6.1-0 环境音烘增量：床/变体的元数据）
	Kind    string `json:"kind,omitempty"`
	Variant int    `json:"variant,omitempty"`
	Events  int    `json:"events,omitempty"`
	Seconds int    `json:"seconds,omitempty"`
}

// SoundRef 指向 manifest.json 里的一条声音记录（含字段路径，报错定位用）。
type SoundRef struct {
	Field string // sounds[i] 形态的清单字段路径
	Sound *Sound
}

// LoadAudioManifest 经 core.Scope 装载 resources/audio/manifest.json 并严格解码。
// done 恰好被调用一次，err 为 *loaderr.Error（loaderr.As 可取）。
func LoadAudioManifest(cx *core.Scope, done func(*AudioManifest, error)) {
	var m AudioManifest
	LoadJSON(cx, "audio/manifest.json", &m, func(err error) {
		if err != nil {
			done(nil, err)
			return
		}
		done(&m, nil)
	})
}

// Refs 返回全部声音记录（统一遍历入口）。
func (m *AudioManifest) Refs() []SoundRef {
	out := make([]SoundRef, len(m.Sounds))
	for i := range m.Sounds {
		out[i] = SoundRef{Field: loaderr.Path("sounds", i), Sound: &m.Sounds[i]}
	}
	return out
}

// Find 按名字找一条声音记录。
func (m *AudioManifest) Find(name string) (SoundRef, bool) {
	for i := range m.Sounds {
		if m.Sounds[i].Name == name {
			return SoundRef{Field: loaderr.Path("sounds", i), Sound: &m.Sounds[i]}, true
		}
	}
	return SoundRef{}, false
}

const fixWAV = "重新烘焙该 WAV（tools/bake-audio）或修正清单字段，两边必须一致；resources/ 下产物不手改"

// ValidateWAV 校验一份 WAV 与清单记录一致：清单语义自洽（kind↔loop↔score）、
// bytes/sha256、PCM 16 位格式、通道/采样率/帧数、smpl 循环点（music 必有、sfx 必无）。
func ValidateWAV(path string, data []byte, ref SoundRef) error {
	if err := validateSoundSemantics(ref); err != nil {
		return loaderr.WithFile(err, path)
	}
	snd := ref.Sound
	if err := verifyBytes(data, ref.Field, snd.File, snd.Bytes, snd.SHA256); err != nil {
		return loaderr.WithFile(err, path)
	}
	if err := validateWAVFormat(data, ref); err != nil {
		return loaderr.WithFile(err, path)
	}
	return nil
}

// validateSoundSemantics 校验清单条目自身自洽：music 带循环 / sfx 单发、
// loop 边界落在 [0,frames]、score 形状与 kind 对应。
func validateSoundSemantics(ref SoundRef) error {
	snd := ref.Sound
	switch snd.Kind {
	case "music":
		if snd.Loop == nil {
			return loaderr.Errorf(ref.Field, fixWAV, "%s 是 music 却记 loop:null（music 整文件循环）", snd.File)
		}
	case "sfx":
		if snd.Loop != nil {
			return loaderr.Errorf(ref.Field, fixWAV, "%s 是 sfx 却记了循环（sfx 为单发）", snd.File)
		}
	case "ambience":
		// 环境音（P6.1-0）：雨/风床整文件循环、鸟/虫变体单发——两种形态都合法
	default:
		return loaderr.Errorf(ref.Field, fixWAV, "%s 的 kind %q 不认得（music/sfx/ambience）", snd.File, snd.Kind)
	}
	if l := snd.Loop; l != nil {
		if l.StartFrames < 0 || l.EndFrames > snd.Frames || l.StartFrames >= l.EndFrames {
			return loaderr.Errorf(ref.Field, fixWAV,
				"%s 的 loop [%d,%d) 越出 [0,%d] 或区间为空", snd.File, l.StartFrames, l.EndFrames, snd.Frames)
		}
	}
	if snd.Score != nil {
		if snd.Kind == "music" && snd.Score.Season == "" {
			return loaderr.Errorf(ref.Field, fixWAV, "%s 是 music 却没有 score.season（排曲出处）", snd.File)
		}
		if snd.Kind == "sfx" && snd.Score.Cue == "" {
			return loaderr.Errorf(ref.Field, fixWAV, "%s 是 sfx 却没有 score.cue（音效名）", snd.File)
		}
	}
	return nil
}

// LoadSoundAsset 经 core.Scope 装载 resources/audio/ 下的 WAV 并校验（P6 入口）。
// done 恰好被调用一次，err 为 *loaderr.Error（loaderr.As 可取）。
func LoadSoundAsset(cx *core.Scope, ref SoundRef, done func(error)) {
	path := "audio/" + ref.Sound.File
	cx.ReadAsset("asset:"+path, func(data []byte, err error) {
		if err != nil {
			done(readError(path, err))
			return
		}
		done(ValidateWAV(path, data, ref))
	})
}

// validateWAVFormat 解析 RIFF/WAVE 结构并与清单对账。
func validateWAVFormat(data []byte, ref SoundRef) error {
	snd := ref.Sound
	if len(data) < 12 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WAVE" {
		return loaderr.Errorf(ref.Field, fixWAV, "%s 不是 RIFF/WAVE 文件", snd.File)
	}
	if declared := int(binary.LittleEndian.Uint32(data[4:8])) + 8; declared != len(data) {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 的 RIFF 头总长 %d 与文件长 %d 不符", snd.File, declared, len(data))
	}
	var (
		gotFmt      bool
		audioFormat uint16
		bits        uint16
		channels    int
		sampleRate  int
		dataBytes   int
		smpl        []byte
	)
	for offset := 12; offset+8 <= len(data); {
		chunkID := string(data[offset : offset+4])
		size := int(binary.LittleEndian.Uint32(data[offset+4 : offset+8]))
		offset += 8
		if offset+size > len(data) {
			return loaderr.Errorf(ref.Field, fixWAV,
				"%s 的 %s 块长 %d 越出文件", snd.File, chunkID, size)
		}
		body := data[offset : offset+size]
		switch chunkID {
		case "fmt ":
			if size < 16 {
				return loaderr.Errorf(ref.Field, fixWAV, "%s 的 fmt 块只有 %d 字节", snd.File, size)
			}
			audioFormat = binary.LittleEndian.Uint16(body[0:2])
			channels = int(binary.LittleEndian.Uint16(body[2:4]))
			sampleRate = int(binary.LittleEndian.Uint32(body[4:8]))
			bits = binary.LittleEndian.Uint16(body[14:16])
			gotFmt = true
		case "data":
			dataBytes = size
		case "smpl":
			smpl = body
		}
		offset += size + size%2 // RIFF 块按偶数字节对齐
	}
	if !gotFmt {
		return loaderr.Errorf(ref.Field, fixWAV, "%s 没有 fmt 块", snd.File)
	}
	if channels < 1 || sampleRate < 1 {
		// 清单与 WAV 一致地坏时（如两边都是 0 声道）后面的整帧/时长算术会除零。
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 的 fmt 通道数 %d / 采样率 %d 不合法", snd.File, channels, sampleRate)
	}
	if audioFormat != 1 || bits != 16 {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 是 format=%d bits=%d（清单约定 pcm_s16le）", snd.File, audioFormat, bits)
	}
	if channels != snd.Channels {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 通道数 %d 与清单 %d 不符", snd.File, channels, snd.Channels)
	}
	if sampleRate != snd.SampleRate {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 采样率 %d 与清单 %d 不符", snd.File, sampleRate, snd.SampleRate)
	}
	if dataBytes == 0 {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 没有 data 块（或为空）", snd.File)
	}
	if dataBytes%(2*channels) != 0 {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 的 data 块 %d 字节不是 %d 声道的整帧", snd.File, dataBytes, channels)
	}
	frames := dataBytes / 2 / channels
	if frames != snd.Frames {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 帧数 %d 与清单 %d 不符", snd.File, frames, snd.Frames)
	}
	if want := snd.DurationSeconds; math.Abs(float64(frames)/float64(sampleRate)-want) > 1e-4 {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 时长 %.6f 秒与清单 %.6f 不符", snd.File, float64(frames)/float64(sampleRate), want)
	}
	return validateSmpl(ref, smpl)
}

// validateSmpl 对账 smpl 循环点：dwStart/dwEnd（RIFF 约定 dwEnd 含尾帧，
// 清单 loop 是半开区间 [start,end)）。
func validateSmpl(ref SoundRef, smpl []byte) error {
	snd := ref.Sound
	if snd.Loop == nil {
		if smpl != nil {
			return loaderr.Errorf(ref.Field, fixWAV,
				"%s 是单发（loop=null）却带 smpl 循环点", snd.File)
		}
		return nil
	}
	if smpl == nil {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 记了循环却没有 smpl 循环点块", snd.File)
	}
	// smpl 块：9×uint32 头（dwNumSampleLoops 在 +28、cbSamplerData 在 +32）
	// + 1 个循环（dwIdentifier +36、dwType +40、dwStart +44、dwEnd +48）。
	if len(smpl) < 60 {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 的 smpl 块只有 %d 字节（循环点需要 ≥60）", snd.File, len(smpl))
	}
	if n := binary.LittleEndian.Uint32(smpl[28:32]); n != 1 {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 的 smpl 有 %d 个循环（清单约定 1 个）", snd.File, n)
	}
	start := binary.LittleEndian.Uint32(smpl[44:48])
	end := binary.LittleEndian.Uint32(smpl[48:52]) // dwEnd 含尾帧
	if int(start) != snd.Loop.StartFrames || int(end) != snd.Loop.EndFrames-1 {
		return loaderr.Errorf(ref.Field, fixWAV,
			"%s 的 smpl 循环点 [%d,%d]（含尾帧）与清单 loop [%d,%d) 不符",
			snd.File, start, end, snd.Loop.StartFrames, snd.Loop.EndFrames)
	}
	return nil
}
