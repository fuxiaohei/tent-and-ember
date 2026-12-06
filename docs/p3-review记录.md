# P3 review 记录（P0–P3 问题清单）

- 日期：2026-12-06/07；范围：P3 相关提交（44d8f1c…0cdc79b）与 Go 代码，问题清单覆盖 P0–P3。
- 方法：三路独立审读（`internal/assets` / JS 烘焙工具 / spike Go 代码，各路含 TS 冻结拷贝逐式对照与实测探针）+ 横向自查（提交历史、文档-实现一致性、CI/卫生、golden 完整性）。
- 状态标记：✅ 已修（本轮 `fix` 提交）；⬜ 待修；➖ 已裁决不改（含记录在案的既有近似）。

## 🔴 行为错误（4，全部已修 ✅）

| # | 位置 | 问题 | 修法 |
| --- | --- | --- | --- |
| 1 | `internal/assets/load.go`（`glb.go`/`audio.go` 同款） | 资源读取失败不返回 `*loaderr.Error`：`WithFile` 对非 `*Error` 原样返回，文件名没加上、`loaderr.As` 取不到，违背立包契约 | 统一 `readError`（先 `loaderr.Errorf` 建壳保链、再 `WithFile` 补文件名）；`TestReadError` 钉形状与 `errors.Is` 哨兵 |
| 2 | `internal/assets/models.go` `OptionValue.UnmarshalJSON` | 静默吞 `null`（`json.Unmarshal(null,&string)` 是 no-op）→ 坏清单变空串假数据；数组元素 `[null]`/`["a",null]` 同病 | 拒 `null`（顶层与逐元素）；`TestOptionValueStrict` 钉 8 个坏形状 |
| 3 | `internal/assets/models.go` `FieldsIndex.Fields` | 唯一的指针 map，`{"fields":{"a":null}}` 解码通过后 `Files()` nil 解引用 panic | 改值类型 `map[string]Field`（与其余三份一致，null 解成零值）；`TestFieldsNullNoPanic` |
| 4 | `tools/bake-audio/bake.mjs` `--only` | `--only` 不带 `--out` 把正式 manifest.json 覆写成子集（README 恰好示范这么用），19 个 WAV 变孤儿 | 缺省目录 + `--only` 拒绝执行（exit 1 带指引）；README/头注示例改带 `--out` |

## 🟡 瑕疵 / 风险（待修 ⬜）

**P0（spike）**
- ⬜ `spike/sway/shaders.go:71,108` 两套管线 `return in.color` 线性色直写 unorm，目录内**无 sRGB 警示**——P3.3 查明正是 p0.4 截图偏暗根因，但结论只在 spike/season 与 ADR-004；P4/P5 抄管线会无声复现暗屏。文件头加「勿直接复用」警示。
- ⬜ `spike/season/glb.go:91,102,110` 结构索引（mesh/accessor/bufferView）不查界，坏 GLB 直接 panic；注释未写「勿复用」。P4 只用 `internal/assets`。

**P1（工程）**
- ⬜ G2 截图门（compare.py 口径）不在 CI，只靠手动跑（gofmt/vet/test 门在）。

**P3.3（spike/season + 对照工具）**
- ⬜ `spike/season/trees.go:41` 套件缺失 `continue` 静默丢整棵树；搬家后 (variant,tone) 错配表现为「画面缺树」无痕。改硬错误。
- ⬜ `spike/season/fade.go:29-37` `setNow/setNext` 的 `copy` 不校验长度——截断/留旧尾巴不报。加长度断言。
- ⬜ `tools/season-ref/compare.py:76` 掩膜后按**通道**数 over 而非**像素**数（最多低估 3×），「平坦区域」一行两口径混标；G2 过门判定用未掩膜 soft 统计**不受影响**。
- ⬜ `tools/bake-audio/main.js:383` runProbe 注释与实现漂移：现版 mark 全是 128 倍数（同相位），ADR-005 §4 错相位证据（−21.9/−31.8/−55.7dBFS）无法从提交探针复现。改注释或补 +64/+16/+1 帧 mark。

**P3.1/3.2（导出工具）**
- ⬜ `tools/export-gltf/bake.mjs:48` `partOf` 放过 0 顶点几何 → `glb.mjs` 写出非法 accessor（`count:0`、`min/max: null`）。显式拒绝 + `writeGlb` 断言 `count≥1`。
- ⬜ `tools/export-gltf/fields.mjs:20` crop 反查 `find` 无命中时 `crop` 为 undefined、键被 JSON 静默丢掉。找不到即 throw。
- ⬜ `tools/export-gltf/nature.mjs:20-64` MODEL_LIGHT/TREE_SHADING/ROCK 等常量手抄 TS 私有常量，无 terrain.mjs 那种「源码抠取 + 1e-12 自检」——升级 TS 参考版本的漂移点。
- ⬜ 对账缺口：`verifyAndHash` 不发现孤儿 WAV、不复验 `durationSeconds`；`export-gltf` 的 `clean()` 会删未重烘文件（有注释，footgun）。

**P3.5（internal/assets）**
- ⬜ `glb.go` 两处 map 迭代（`crossCheck`/属性比对）报错顺序不确定——多故障时诊断不可复现。按节点名/语义排序。
- ⬜ 0 顶点空几何溜过约定检查（`Vertices%3==0` 对 0 成立，bbox 全 0）。显式拒 `Vertices==0`。
- ⬜ 自定义语义值无 NaN/Inf 检查（`pkg/gltf` 的 `validatePrimitive` 只查标准属性），坏值直达 GPU 缓冲。
- ⬜ audio 清单语义自洽无人管：`kind↔loop↔smpl` 一致性、loop 边界落在 `[0,frames]`、music score 缺 `season` 静默零值。
- ⬜ WAV 遍历小洞：RIFF 头总长不校验；data 尾部奇数垃圾字节被整除吞掉；缺 smpl 时报「smpl 块只有 0 字节」措辞误导。
- ⬜ 测试缺口：`TestModelsCorpus` 的 99/205/121683 是 `t.Log` 非断言（语料缩水不红）；「GLB 有清单没有的节点」「重复节点名」「POSITION 缺失」「网格名/三角面/属性类型不符」「audio 通道/采样率/时长」「smpl 双循环/短块」「audio bytes」零测试；异步入口（`LoadModels`/`LoadGLBAsset`/`LoadSoundAsset`）无测试；`glb_test.go` 的 Field 断言用字符串拼接而非 `loaderr.Path` 构造。

**跨阶段（自查）**
- ⬜ `testdata/golden/models/{villager-recipes,rocks,roads}.json`（约 8k 行）无任何 Go 消费者——P4 装配/移植必须接上对拍，否则基准白放、漂移无感。

## ⚪ 备注（择要）

- `DecodeModels(paths,data)` 平行数组次序耦合；`FileRef.Rec` 指向 map 值副本（只读安全、回写踩空）；自定义 Unmarshaler 错误只定位到文件不到行列；「done 恰好一次」实为框架语义「一次或零次」。
- `spike/season`：`bough==1` 浮点精确比较偏脆；`glb.go` 无 mesh 节点静默跳过；`renderer.go:217` `linearPath=true` 位置误导、白色清屏是 spike 专属、FXAA 兜底未实现（均已在 ADR-004/计划记 P4）。
- 复制面：WAV 头解析 ×3、vite SSR 引导 ×4（P3.5 的 smpl 偏移错就是重复实现的学费）——宜收敛共享件。
- 工具卫生：`--manifest-only` 早退仍需 playwright import；`compare.py` `np.roll` 环绕边界、`fit` 圆角补丁拿 TS 像素替换（口径已声明、方向利好 Go，建议报告注明像素数）；`buildings.mjs` 控制台三角面统计不含 flags；`flagsOf` label 恒 `'flag'` 报错定位弱；`/bake-write` 允许写 `manifest.json` 文件名且 body 无上限（本地信任模型可接受）；`villagers.mjs:70` 死代码；`export.mjs` `goldenText` 对含非有限数数组会输出 `Infinity`（非法 JSON，潜在）。
- 索引/golden 里 `hex` 是 sRGB、`rgb` 是**线性**（three ColorManagement 转换），palette 的 `rgb` 字段语义没文档。

## 干净面（核对通过）

节点集双向对账 / 属性表三向 / 包围盒（0 容差实测精确）/ smpl↔loop 口径零歧义；烘焙忠实性（导出器执行 TS 几何、rounding 无移植面、共享 foundation 去重、GLB 写出合规、空几何跳过实证有效）；确定性无时间戳/路径泄漏；`/bake-write` 无路径穿越、TS 仓零写入；fade/terrain/trees/shaders 与 TS 逐式吻合且被 golden 钉死（sway 四件套逐位一致）；RGBA16F+ToneMap+线性透明混合+MSAA4× 有 0.12% 截图对照背书；CI gofmt/vet/test 门、`go.mod` 全程未动、`golden.json` 未被 P3 触碰、`spike/season/out/` 正确 gitignore。

## 修复顺序建议

1. ✅ 四个 🔴（本轮）；
2. ⬜ 「证据链会骗人」类：compare.py 口径、runProbe 注释漂移（各不到十行）；
3. ⬜ P4 搬家前置：trees.go 静默丢树、fade 长度断言、sway sRGB 警示、glb.go 勿复用注释；
4. ⬜ 测试缺口一轮 + golden 消费者接线（P4 范围，列出备查）。
