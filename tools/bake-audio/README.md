# tools/bake-audio —— P3.4 音频烘焙

把 tiny-town（TS，v0.4.8 冻结；音频 engine 总线链沿用 v0.2.16 迁移口径）的四季配乐循环与界面音效**离线渲染成 WAV**，
落到 `cmd/tiny-town/resources/audio/`（+ `manifest.json` 循环 / 增益元数据）。
设计与实测见 [ADR-005-音频烘焙](../../docs/ADR-005-音频烘焙.md)。

## 用法

```sh
cd tools/bake-audio
npm install                      # 只装 playwright-core（用系统 Chrome，不下载浏览器）
cd ../..
node tools/bake-audio/bake.mjs                          # 全量烘焙
node tools/bake-audio/bake.mjs --only music.winter --out /tmp/audio-try   # 只烘一项（调试；--only 必须搭配 --out，否则 manifest 会被覆写成子集）
node tools/bake-audio/bake.mjs --out /tmp/audio-try     # 别的落盘目录
node tools/bake-audio/bake.mjs --manifest-only          # 不渲染：按落盘 WAV 复核头部并重算 bytes/sha256
```

要求：装了 Google Chrome（`playwright-core` 的 `channel: 'chrome'`）；tiny-town 在
`../tiny-town`（可用 `TINY_TOWN_TS_ROOT` 覆盖）。烘焙是**确定性**的——同一机器重跑
字节一致（噪声 / 混响种子固定、离线渲染无随机），报告里每项带 sha256 可复核。

## 机制

计划 P3.4 的首选路径：**Playwright + `OfflineAudioContext` 一次性导出**。

- `bake.mjs`：起 vite（加载 TS 源码，tiny-town 只读）+ 驱动系统 Chrome headless；
  页面渲染完把 WAV 逐个 POST 到 `/bake-write` 落盘，元数据经 `window.__BAKE__`
  收回来写 `manifest.json`，再回读 WAV 头校验（RIFF/fmt/data/smpl 与元数据一致）。
- `main.js`：烘焙页（虚拟模块，纯 JS）。排曲 / 合成 / 音效表直接 import TS 源码
  （`@src/game/audio/*`）；只有 `engine.ts` 的总线图按冻结源码逐节复刻
  （`buildGraph` / `createImpulse` 是闭包里的私有函数，取不出来；行号注释在代码里）。
  调试口：`--debug` 导出每个周期的原始渲染与音符表，`--probe` 跑机制最小复现。
- 浏览器用**系统 Chrome**：与 tiny-town 实跑是同一个 Web Audio 实现。

## 烘了什么

| 文件 | 内容 | 时长 | 声道 |
| --- | --- | --- | --- |
| `music.<season>.wav` ×4 | 该季曲子第一段 role 'a' 的 16 小节（seed 42 / year 1 / piece 0），整文件无缝循环 | 34.3–60.0s | 立体声 |
| `sfx.<cue>.wav` ×3 | `UI_NOTES` 三条界面音效（notice-warn / notice-bad / toast） | ≤1.2s | 单声道 |
| `sfx.select.<building>.wav` ×13 | `BUILDING_SELECT_CUES` 每建筑「选中」双音 | ≤1.2s | 单声道 |

全部 44100 Hz / 16-bit PCM。music 带 `smpl` 循环点（整文件正向无限循环）；
`manifest.json` 是循环 / 增益的机器可读版（`loop` 半开区间帧、`gain` 语义见文件头注）。

## 无缝循环怎么来的

同一段 16 小节排 **4 个周期**渲染一遍，取**第 3 个周期**当循环文件。周期信号本来就带
「上一周期的混响尾 / 释音尾」（第 3 周期的头部就是第 2 周期的尾部），所以整周期天然是
无缝的；第 4 周期只用来验证稳态（w3≈w4 即环点无落差，报告里有 max/rms 实测）。

**周期帧数对齐 128**（`periodFrames = round(理想帧数/128)×128`），音符保持乐谱精确时刻：
Chrome 的 `pitchDrop` 频率滑音按渲染块 ZOH 渲染、整数帧起点对块相位敏感，同一音符跨周期
块相位不同波形就不同（修复前春/夏 w3 vs w4 差到 -13dBFS）；周期 ≡0 (mod 128) 让各周期
块相位恒定。**环点衔接才是循环唯一听得见的接缝指标**（循环是自播放的）——实测此配置
春/夏环点头 6s 差 0–1 LSB（-90dBFS）、头 0.5s 位级一致；换成 4096 对齐 + 步长反推
（均匀速度差 0.09%）反而把春的环点弄到 -38dBFS，已弃。机制实证见 ADR-005 §4。

## manifest.json 速览

```jsonc
{
  "gain": "…增益语义…",          // gain:1.0 播放即复现 TS 参考混音
  "loop": "…循环语义…",          // music 整文件循环；WAV 内也嵌 smpl
  "chain": "…总线链说明…",
  "sounds": [
    {
      "name": "music.spring", "file": "music.spring.wav", "kind": "music",
      "channels": 2, "sampleRate": 44100, "frames": 1840669, "durationSeconds": 41.738526,
      "loop": { "startFrames": 0, "endFrames": 1840669 },
      "gain": 1, "peak": 0.25, "rms": 0.05, "seam": { "…": "w3 vs w4 实测" },
      "score": { "season": "spring", "seed": 42, "bpm": 92, "windowBarStart": 8, "…": "…" },
      "bytes": 7362676, "sha256": "…"   // bytes = WAV 文件字节数，sha256 = 文件哈希（同 models 口径）
    }
  ]
}
```
