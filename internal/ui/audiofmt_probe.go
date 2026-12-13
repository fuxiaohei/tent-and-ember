package ui

// 临时探测（P6.1，测完删）：7 种音频格式喂 core.AudioSource.Data，日志各格式解码结果。
// 官方 audio.go:13 声明「ship WAV, AAC (.m4a) or MP3」——此探测实证 macOS 平台行为。

import (
	"log"
	"os"

	"github.com/nsgo-dev/nsgo/audio"
	"github.com/nsgo-dev/nsgo/core"
)

func ProbeAudioFormats(cx *core.Scope) {
	for _, name := range []string{"wav", "mp3", "ogg", "m4a", "aac", "flac", "opus"} {
		path := "/tmp/audiofmt/sample." + name
		data, err := os.ReadFile(path)
		if err != nil {
			log.Printf("audiofmt: %s 读样本失败 %v", name, err)
			continue
		}
		audio.LoadSound(cx, core.AudioSource{Data: data}, func(s *audio.Sound, err error) {
			ok := s != nil
			log.Printf("audiofmt: %-4s → ok=%v err=%v", name, ok, err)
		})
	}
}
