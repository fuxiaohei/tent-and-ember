# resources/audio —— P3.4 烘焙音频

Tent & Ember（TS 参考，`v0.4.8` 冻结）的四季配乐循环与界面音效，用 Chrome `OfflineAudioContext`
离线渲染而成。工具与设计实证见 [tools/bake-audio](../../../../tools/bake-audio/README.md)、
[ADR-005-音频烘焙](../../../../docs/ADR-005-音频烘焙.md)。

## 文件

| 文件 | 内容 | 声道 | 时长 |
| --- | --- | --- | --- |
| `music.spring.wav` | 春 D 大调，92bpm，flute 主奏（piece 第一段 'a' 的 16 小节） | 2 | 41.74s |
| `music.summer.wav` | 夏 D 大调，112bpm，steel 主奏 | 2 | 34.29s |
| `music.autumn.wav` | 秋 D 多利亚，76bpm，marimba 主奏 | 2 | 50.53s |
| `music.winter.wav` | 冬 C 大调空五度，64bpm，vibes 主奏 | 2 | 60.00s |
| `sfx.notice-warn.wav` / `sfx.notice-bad.wav` / `sfx.toast.wav` | 界面提示音（`UI_NOTES`） | 1 | ≤0.62s |
| `sfx.select.<building>.wav` ×23 | 建筑选中双音（`BUILDING_SELECT_CUES`） | 1 | ≤0.91s |
| `manifest.json` | loop / gain / sha256 / 排曲出处 | — | — |

全部 44100 Hz / 16-bit PCM。music 带 `smpl` 循环点（整文件正向无限循环），可直接用系统
播放器验听。

## 播放合同（P6 `internal/audio`）

- **loop**：music 全部整文件循环（manifest `loop={startFrames:0,endFrames:frames}`，半开区间；
  WAV 内嵌 `smpl` 的 `dwEnd` 是含尾帧写法）。sfx 单发（`loop:null`）。
- **gain**：`manifest.gain = 1.0` 播放即复现 TS 参考混音——总线增益（music 0.32×0.9 /
  sfx 0.85×0.9）与母线低通 / 压缩器已烘进 WAV；用户音量乘在 gain 之上。
- **环点**：实测头 6s 逐样本差 4.5e-8（float32 噪声级），四季循环无缝。
- **完整性**：`bytes` = WAV 文件字节数、`sha256` = 文件哈希（与 models 清单同口径），
  `internal/assets.ValidateWAV` 装载时对账 fmt/smpl/帧数/哈希。
- **确定性**：SFX 逐字节可复现；音乐同配置重烘差 ≤3e-5（1 LSB 级），换机器 / Chrome 版本
  会有浮点级差异。

## 重烘焙

```sh
cd tools/bake-audio && npm install && cd ../..
node tools/bake-audio/bake.mjs        # 全量（需系统 Chrome；TS 冻结拷贝在 ../../tiny-town）
```
