# P3 review 记录（P0–P3 问题清单）

- 日期：2026-12-06/07；范围：P3 相关提交（44d8f1c…0cdc79b）与 Go 代码，问题清单覆盖 P0–P3。
- 方法：三路独立审读（`internal/assets` / JS 烘焙工具 / spike Go 代码，各路含 TS 冻结拷贝逐式对照与实测探针）+ 横向自查（提交历史、文档-实现一致性、CI/卫生、golden 完整性）。
- 状态标记：✅ 已修（`fix` 提交）；➖ 已裁决不改（附理由，含记录在案的既有近似）；⬜ 移交 P4。
- **修复过程中追加抓到 1 个 🔴（#5）**：三个异步装载入口传裸路径给 `core.Scope.ReadAsset`，而它只收 `asset:` URL——运行时全断；端到端异步测试（`async_test.go`）补上后抓获。

## 🔴 行为错误（5，全部已修 ✅）

| # | 位置 | 问题 | 修法 |
| --- | --- | --- | --- |
| 1 | `internal/assets/load.go`（`glb.go`/`audio.go` 同款） | 资源读取失败不返回 `*loaderr.Error`：`WithFile` 对非 `*Error` 原样返回，文件名没加上、`loaderr.As` 取不到，违背立包契约 | 统一 `readError`（先 `loaderr.Errorf` 建壳保链、再 `WithFile` 补文件名）；`TestReadError` 钉形状与 `errors.Is` 哨兵 |
| 2 | `internal/assets/models.go` `OptionValue.UnmarshalJSON` | 静默吞 `null`（`json.Unmarshal(null,&string)` 是 no-op）→ 坏清单变空串假数据；数组元素 `[null]`/`["a",null]` 同病 | 拒 `null`（顶层与逐元素）；`TestOptionValueStrict` 钉 9 个坏形状 |
| 3 | `internal/assets/models.go` `FieldsIndex.Fields` | 唯一的指针 map，`{"fields":{"a":null}}` 解码通过后 `Files()` nil 解引用 panic | 改值类型 `map[string]Field`（与其余三份一致，null 解成零值）；`TestFieldsNullNoPanic` |
| 4 | `tools/bake-audio/bake.mjs` `--only` | `--only` 不带 `--out` 把正式 manifest.json 覆写成子集（README 恰好示范这么用），19 个 WAV 变孤儿 | 缺省目录 + `--only` 拒绝执行（exit 1 带指引）；README/头注示例改带 `--out` |
| 5 | `internal/assets` 三个异步入口 | `cx.ReadAsset("models/x.glb")` 传裸路径，而 `core.assetPath` **只收 `asset:` scheme** → 读取路径在运行时 100% 失败（P4/P6 一接线就炸） | 调用处补 `"asset:"+path`；新增 `async_test.go` 假宿主端到端覆盖三个入口（成功/缺文件/哨兵保留） |

## 🟡 瑕疵 / 风险（已修 ✅）

**P0（spike）**
- ✅ `spike/sway/shaders.go` 两套管线缺 sRGB 警示 → 文件头加「线性色直写 unorm、勿复用到 P4/P5，正确做法见 ADR-004」警示。
- ✅ `spike/season/glb.go` 结构索引不查界 + 没写勿复用 → 三处下标检查（mesh/accessor/bufferView）+ 头注「勿复用，正式加载器是 internal/assets」。

**P1（工程）**
- ✅ G2 截图门不在 CI → `ci.yml` 的 macOS test 作业加 compare.py 门；**先报告不挡门**（`continue-on-error`，跨 runner 像素基线未钉，P4 的 5 组基线钉住后转正）。

**P3.3（spike/season + 对照工具）**
- ✅ `trees.go` 套件缺失静默丢树 → panic fail fast（数据错配就地炸）。
- ✅ `fade.go` `setNow/setNext` 不校验长度 → 长度断言（短/长都 panic，不再无痕）。
- ✅ `compare.py` 掩膜后按通道计 over（低估 ≤3×）→ 逐像素 `max(axis=1)`，与未掩膜口径一致；同修 `np.roll` 环绕（改边缘填充）、`fit` 圆角补丁补像素数注记。
- ✅ `bake-audio/main.js` runProbe 注释漂移 → 补 **+64/+16/+1 错相位对照**（G/H/I marks + 3 条 cmp），ADR-005 §4 证据可从提交探针复现；注释改口对齐实现；顺修 `const only` 块缩进。

**P3.1/3.2（导出工具）**
- ✅ `partOf` 放过 0 顶点几何 → `partOf` 显式拒绝 + `writeGlb` 空 accessor 断言；`partsOf` 的空几何跳过移到 `describeGeometry` 之前（原来会先被新守卫误伤）。
- ✅ `fields.mjs` crop 反查可 undefined → 找不到即 throw。
- ✅ `villagers.mjs` 探测下标死代码 → 改为「取与参考不同的下标」（原来相等时 skip 会漏槽位）。
- ✅ 对账缺口 → `verifyAndHash` 复验 `durationSeconds`；`--manifest-only` 加孤儿 WAV 审计（目录 ↔ 清单双向）。
- ➖ `nature.mjs` 手抄 TS 私有常量无机械自检——**裁决不改**：TS 基准冻结在 v0.2.16（AGENTS 不追更新），漂移只在升级参考版本时发生，届时随重烘一并补机械对账（terrain.mjs 模式）。
- ➖ `export-gltf clean()` 删未重烘文件——**裁决不改**：清陈旧产物是设计行为且有注释，已有「重复烘焙字节一致」兜底。

**P3.5（internal/assets）**
- ✅ 报错顺序不确定 → `crossCheck` 按节点名、属性比对按语义排序（多故障诊断可复现）。
- ✅ 0 顶点空几何溜过 → `decodeGLB` 显式拒（烘焙约定空几何不写节点）。
- ✅ 自定义语义无有限性检查 → `finiteAttr` 全属性 NaN/Inf 拦截。
- ✅ audio 清单语义自洽无人管 → `validateSoundSemantics`（kind↔loop、loop ⊂ [0,frames]、score 形状对 kind）。
- ✅ WAV 遍历小洞 → RIFF 头总长校验、data 块整帧校验、缺 smpl 报「没有 smpl 循环点块」。
- ✅ 测试缺口 → 语料计数断言（99/205/121683 基线）；补分支：清单少记节点/节点重名/网格名/三角面数/属性类型、audio 通道/采样率/时长/bytes/smpl 双循环（字节级篡改）、异步入口端到端；Field 断言改 `loaderr.Path` 构造。
- ➖ `FileRef.Rec` 指向副本、`DecodeModels` 平行数组、自定义 Unmarshaler 错误无行列、done「一次或零次」——注释/文档注明即收口。

**跨阶段**
- ⬜ `testdata/golden/models/{villager-recipes,rocks,roads}.json`（约 8k 行）无 Go 消费者——**移交 P4**（树批次/村民拼装/石/路的 Go 侧装配接上对拍即闭环；P4 任务 4.2–4.4 范围内）。

## ⚪ 备注（择要，已处置）

- ✅ `compare.py` `np.roll` 环绕 → 边缘填充；`fit` 补丁方向利好 Go → 报告注明像素数。
- ✅ `buildings.mjs` 控制台三角面统计不含 flags → 补上；`flagsOf` label 恒 `'flag'` → 带建筑 id（只进报错文案，产物零漂移，全量重烘对账通过）。
- ✅ `/bake-write` 允许写 `manifest.json` 名 + body 无上限 → 禁 manifest 名 + 512MB 上限。
- ✅ `export.mjs` `goldenText` 非有限数输出 `Infinity` → throw。
- ✅ palette `hex` 是 sRGB、`rgb` 是线性 → resources/README.md 注明。
- ➖ WAV 头解析 ×3、vite SSR 引导 ×4 复制面——裁决不改（JS 工具与 Go 运行时天然两份；收敛为共享件的收益低于动稳定工具的风险，升级期再议）。
- ➖ `spike/season` `bough==1` 浮点精确比较、`glb.go` 无 mesh 节点静默跳过、`renderer.go` 白色清屏/FXAA 兜底——spike 临时品或已记 P4 项，不值得再动。

## 干净面（核对通过）

节点集双向对账 / 属性表三向 / 包围盒（0 容差实测精确）/ smpl↔loop 口径零歧义；烘焙忠实性（导出器执行 TS 几何、rounding 无移植面、共享 foundation 去重、GLB 写出合规、空几何跳过实证有效）；确定性无时间戳/路径泄漏（本次全部工具改动后**全量重烘产物逐字节零漂移**）；`/bake-write` 无路径穿越、TS 仓零写入；fade/terrain/trees/shaders 与 TS 逐式吻合且被 golden 钉死（sway 四件套逐位一致）；RGBA16F+ToneMap+线性透明混合+MSAA4× 有 0.12% 截图对照背书；CI gofmt/vet/test 门、`go.mod` 全程未动、`golden.json` 未被 P3 触碰、`spike/season/out/` 正确 gitignore。

## 第二轮（2026-12-07，审慎复查）：回归猎手 / 外部契约 / 一致性 三路 + 自查探针

**元发现**：问题集中在「修复本身的元问题」「隐性契约想当然」「文档数字保鲜」三族；核心互证链（清单↔GLB↔WAV↔测试基线）闭合干净。以下全部已修 ✅（同批提交）：

- ✅ 🔴 `audio.go` 整帧校验 `dataBytes % (2*channels)` **除零 panic**（两侧一致地坏时绕过通道比对；788acf0 重写丢了旧 `max(channels,1)` 守卫）→ `channels<1 || sampleRate<1` 前置拒 + 无 data 块拒；回归用例（零通道探针 WAV）。
- ✅ 🔴 CI G2 门**必然假红**：GOCACHE 里的测试结果命中时 `go test` 不执行、`out/*.png` 不生成 → G2 步骤 `go test ./spike/season/ -count=1` 强制重跑；pip 加 PEP 668 兜底（`--break-system-packages` 回退）。
- ✅ 🟡 `goldenText` 非有限数守卫漏**纯数字数组**分支（`join` 绕过）→ 数组逐元素有限性检查（`[1, Infinity]` 现在 throw）。
- ✅ 🟡 `partsOf` 空几何跳过前移后缺 `position` 时报裸 TypeError → 带 label 报「没有 POSITION」。
- ✅ 🟡 spike panic 式 fail-fast 会被 `core.runtime.guard` 静默吞（无 Catch/Report 时丢弃）→ `Root` 外套 `core.Catch`（记日志 + 回退视图）；renderer 改在 Root 同步构建（修 `TestSeasonScreenshots` 的 nil 解引用回归）。
- ✅ 🟡 `bake.mjs` Chrome/vite 只顺路关闭，出错留僵尸 Chrome → `try/finally` 收口。
- ✅ 🟡 文档保鲜：ADR-005 §5 字节列改 **WAV 文件字节数**旧口径修正（P3.5 修 bug 时漏改）；计划 P3.2「408,132 float」口径失考订正（复算记录级 2,470,122 / 去重 2,135,268）；P3.4「全部 4.5e-8」→ 春/秋/冬 4.47e-8、夏 5.96e-8；`GPUReadPixels`「整扇窗口」→「窗口合成图裁到视图区域」（ADR-004 + 计划）；MB→MiB 单位订正（32.1 / 8.27 / 6.28 / 1.02）；`aa_matrix.py` 复现配方补归档拷贝步骤。
- ✅ ⚪ 择要：孤儿审计大小写/目录过滤；`--only --manifest-only` 组合语义入头注；async_test 的 Post 改 goroutine（框架契约「不得阻塞」）；`identityNode` matrix 文案；`decodeGLB` 断言 `ExtensionsUsed` 空（钉烘焙约定）；spike/season/glb.go 负 count 守卫；main.js 缩进；`Mesh.BBox` 头注声明 accessor Min/Max 未对账（P4 视锥剔除先补）。
- ➖ 仍裁决不改：清单解码接受负 `Bytes/Frames`/重复键 last-wins（下游对账兜底且严格解码面已足）、`FileRef.Rec` 副本语义等（注释已注明）。

## 修复顺序（已全部执行）

1. ✅ 四个 🔴 + 追加发现的 #5；
2. ✅ 「证据链会骗人」类：compare.py 口径、runProbe 注释漂移；
3. ✅ P4 搬家前置：trees 静默丢树、fade 长度断言、sway sRGB 警示、glb.go 勿复用 + 下标检查；
4. ✅ 测试缺口一轮 + CI G2 门（报告位）；⬜ golden 消费者接线随 P4 装配落地。
