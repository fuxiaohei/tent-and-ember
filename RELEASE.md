# Tent & Ember 发布说明与回滚方案

## 0.4.16（v0.4.16 追平 · 2026-12-21）

与 TS 版本号对齐（P9 收官）：core/render/models/UI/strings 全面追平 tiny-town v0.4.16（rev `a6b4819`）——
施工动画系统、地形素材层、HUD 卡片化、SettingsModal 三区、ChroniclePanel、MiniMap 2×2、
i18n 698 key 对账归零、语料 tsRev=a6b4819（TestConformance 零差）、G2 分层口径。

## 0.1.0-rc.1（Release Candidate · 2026-12-16）

> 首个原生 RC：NSGo 移植版 **Tent & Ember（帐篷与篝火）**，功能对齐 TypeScript 参考版 **tiny-town v0.4.8（rev `354c5b9`）**。
> 本 RC 产物为历史标识：Id `dev.tinytown.app`、存储键 `tiny-town/*`、导出名 `tiny-town-<槽>.json`、仓库 `fuxiaohei/tiny-town`。**P9.0 D1=A（2026-12-18）起标识随上游统一为 `tent-and-ember`**（Id `dev.tent-and-ember.app`、存储键/存档目录 `tent-and-ember/*`、导出名 `tent-and-ember-<槽>-<图>.json`、仓库 `fuxiaohei/tent-and-ember`）；旧键/旧目录不做迁移（游戏未发布），下个版本起生效。

### 亮点

- **完整 v0.4.8 玩法**：AGE III 纪元完整线——拓土第二块地 / 2×2 分块地图 / 黏土与铁矿矿点、新材产业链（采土场/采矿场/砖窑/工坊/石料场/石院居所/迁移者营地）、采石场/住宅/伐木场升级、12 张科技卡（本期 offers）、住址工具架与仓库补货小车、近道/石板路/48 格物流、维护分年龄、节庆盛办、净速率趋势、下雪盖雪、25 条里程碑与建城收尾（总结照片弹框）。
- **新界面/HUD**：四页建造菜单、贸易坞（卖/买/订单/科技卡）、地块卡与人物卡新字段（地块号/矿点余量/采速/工具架/升级）、AGE III 三行资源栏、时间栏折叠/日夜与天气开关、三槽存档（手动 1/2/自动）、新图标与中英双语。
- **Tent & Ember 品牌**：品牌色 tokens、新 logo/favicon/Icon/og-card、黄昏启动页与 Web 元信息；游戏内与页面底色保持原口径。
- **原生单代码库四端**：macOS arm64/x64（DMG）、Windows x64（setup.exe）、Linux x64/arm64（deb / Arch pkg / AppImage）、Web（内容寻址 wasm + br/gzip）。
- **质量基线**：跨语言对拍 `TestConformance` 16/16 零差（含 `seed-999-age3-220d` AGE III 完整线、`seed-42-snow-20d` 雪/趋势）；137 条模型记录 / 121 GLB / 42 条音频；parity 清单 35 项全部闭环或已接受偏差（`docs/parity-v0.4.8.md`）。

### 主要变更（自迁移骨架以来）

- 模拟核心 `internal/sim` / `internal/sim/world` 与 TS 1:1 移植；ECS 调度、存档 v1 与旧档（v0.2.16/v0.4.0）兼容。
- 渲染 `internal/render`：NSGo GPU 批渲染（地面/湖/树石/建筑/村民/矿点/雪盖/石板路/显形）；2×2 场景与全部 23 建筑三态。
- 音频 `internal/audio`：42 条烘焙 WAV；切季 2.5s crossfade、环境音分层、后台生命周期暂停/恢复、音效开关。
- 启动页/存档/设置：中文真窗口截图覆盖主要新面板；UI 文案与 TS `src/strings` 逐键对差。
- 打包：Web 体积门 PASS（wasm raw 31.14/40 MiB，gzip 9.98/12 MiB）；macOS 包由 `scripts/package-macos.mjs` 修补 NSGo v0.6.0 `Info.plist` 的 `&` 转义并重签/重打 DMG（上游修复后可退役）。

### 已知限制与已接受差异

- **macOS 包为 ad-hoc 签名、未公证**（Apple Developer 凭据待定）：首次打开需右键「打开」；`spctl` 会拒绝，待证书就绪后按计划另行签名/公证。
- **Windows 安装器未 Authenticode 签名**：SmartScreen 可能提示；安装器/卸载/覆盖升级路径已在 7.2 预检。
- **Linux 桌面包**：`.deb`/`.pkg.tar.gz`/`.AppImage` 结构与包内清理沿用 7.3 预检；本轮未在真实 Linux 桌面重新做 GPU/音频长测。
- **不迁移项/载体差异**（详见 `docs/parity-v0.4.8.md` #32）：`pages/assets`、`pages/map`、`bench`、`tech-preview` 与 TS 截图脚本不迁；`?seed=`/`?load=` URL 直达不迁；DOM pointer capture 无对应；照片导出走系统存盘框；音频每季固定一循环、环境音听感调音 0.84。
- **显形偏差**（#26，负责人已接受为 P2）：树/石矿/路按 reveal 顺序弹出，未做逐顶点 alpha 淡入；地面/湖/网格线已有逐顶点 smoothstep alpha。
- **自动更新未启用**：未配置 `updates.key`/发布签名，本轮为手动分发 RC；无 appcast 自动更新。
- **满城实时 FPS 未长时采样**：2×2 新八座场景 draw=20 / tris=282549，全建筑三态 69 工地 draw=19 / tris=239141（≤150 门）；沿用 P4.9/依赖升级 A/B ~115–120fps 基线，待 P8.3/后续真机长测可补采。

### RC 产物（`cmd/tiny-town/dist/releases/`）

构建命令（项目根 `tiny-town-go/`，`GOWORK=off` 与工作区双模式均可；macOS 用脚本）：

```sh
cd cmd/tiny-town
go tool nsgo build -target windows_x64,linux_x64,linux_arm64,web -release -release-notes "$PWD/../../RELEASE.md"
node ../../scripts/package-macos.mjs -release-notes "$PWD/../../RELEASE.md"
```

产物清单与校验和见下方「RC 校验和」；Web 站点 zip 名 `tent-ember-0.1.0-rc.1-web.zip`，macOS DMG 名 `tent-ember-0.1.0-rc.1-macos-{arm64,x64}.dmg`。

### RC 验证结果

- 全仓测试：`go test ./... -count=1` 工作区 9m25s 与 `GOWORK=off` 9m25s 双模式全绿（含 `TestConformance` 16/16 零差）。
- 对拍：`TestConformance` 16/16 零差。
- 检查：`gofmt -l .` 空、`go build/vet`、`go build -tags release ./...`、`go tool nsgo check -target all`、`game project -check sync` 通过。
- Web 首屏：本机 headless Chrome 1280×800 三次，load 22–61ms、应用 ready 605–838ms、wasm gzip 10.47MB、无 pageerror。
- 体积门：`game size` PASS raw 31.14/40 MiB（77.9%）、gzip 9.98/12 MiB（83.2%；`app.c485aa35e2.wasm`）。
- 打包校验：release `.sha256` 全部校验通过（13 个文件）；macOS `Info.plist`/DMG 内 plist `plutil -lint` 通过、`codesign --verify --deep --strict` 通过、版本 `0.1.0-rc.1`；arm64 `--seed 42` 冒烟 5s 无 panic/error（实机日志 `fps=121.7 cpu=33% draw=21 tris=176112`）；Windows setup 内嵌清单 `Version=0.1.0-rc.1`；Linux deb `Version: 0.1.0~rc.1`、Arch `pkgver=0.1.0_rc.1-1`；Web title/og/manifest/图标与版本元信息核对；`install.sh`/`install.ps1` 指向 `fuxiaohei/tiny-town` 且版本/语法检查通过。

### 回滚方案（保留 Web 版）

**保留策略**：切换发布前保留上一版已上线 Web 站点（TS v0.4.8 原站/上一 RC 包）一个版本周期，并归档本 RC 的所有 `dist/releases/` 产物与 `.sha256` 到发布归档目录；Web 旧站不立即下线，作为原生端回滚兜底，P8.4 并行期结束后再评估下线。存档数据（`SAVE_VERSION=1`）与原生端共享格式，回滚不删除用户存档；注：本 RC 为 `tiny-town/*` 键，P9.0 后新版本为 `tent-and-ember/*`，**跨标识回滚不共享存档**（回滚包只保可构建复现）。本次构建已保留上一 RC 前 Web 包于 `cmd/tiny-town/dist/rollback/0.1.0/`（`tent-ember-0.1.0-web.zip` + `.sha256` + `install.sh`/`install.ps1`），作为回滚基线；本 RC 全量产物在 `cmd/tiny-town/dist/releases/`。

**回滚触发**：启动崩溃/白屏、读档损坏或丢失、核心玩法数值/p0 级功能失效、严重音频/渲染故障；或发布说明/验收发现阻塞问题。

**Web 回滚（保留 Web 版）**：
1. 将站点/CDN 指回上一版归档的 Web 包（TS v0.4.8 站点或上一 RC 的 `*-web.zip`），恢复旧 `index.html`/`nsgo.json` 入口；内容寻址文件名（`app.<hash>.wasm`、资源 hash）不覆盖即可安全回滚，必要时清 CDN 缓存/Service Worker。
2. 校验旧包 `.sha256` 与 `index.html` 中 title/theme-color/og 元信息；确认启动页与存档列表可读（0.1.0-rc.1 产物键 `tiny-town/*`；P9.0 后新版本键 `tent-and-ember/*`，不与本包共享存档）。
3. 保留本 RC Web 包不删，便于修复后重新切换。

**原生端回滚**：
- **macOS**：退出应用，替换 `/Applications/Tent & Ember.app` 为上一版 DMG 中的 app（或从归档重装）；本地存档在应用数据目录（0.1.0-rc.1 键 `tiny-town/`；P9.0 后为 `tent-and-ember/`，跨标识不互读）；`SAVE_VERSION=1` 下同标识旧版可读。
- **Windows**：运行上一版 `setup.exe` 覆盖安装（同目录升级逻辑依赖 `InstallLocation`，`/S` 可静默）；或卸载后安装归档包；保留 `%APPDATA%`/本地存档不删。
- **Linux**：`apt install --allow-downgrades ./<上一版>.deb`（或 `pacman -U <上一版>.pkg.tar.gz`），或替换 AppImage 文件；桌面项与 `/opt` 数据不动。
- **自动更新**：本轮未启用 appcast/签名自动更新，无强制升级；回滚只需重新分发上一版安装包并把旧 Web 入口置回。

**回滚后动作**：保留故障包与日志（`~/Library/Logs`/应用日志/浏览器 console）；在 `docs/parity-v0.4.8.md` 或下一 RC 发布说明记录原因与修复；确认数据未丢后再恢复新版本发布。

**并行观察期**：切换后的监控矩阵、巡检节奏、反馈分诊（`.github/ISSUE_TEMPLATE/bug_report.md`）、旧 Web 保留一个版本周期的退出标准与记录表见 [`docs/p8.4-parallel-rollout.md`](docs/p8.4-parallel-rollout.md)；每周用 `node scripts/verify-release.mjs` 复核 RC/回滚归档完整性。

### RC 校验和（`cmd/tiny-town/dist/releases/`，2026-12-16）

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `install.sh` | 4100 | `e1b52bb42396e677f3be7fc31ec71f75122aa1705a3d5d76c8cc478c21f14943` |
| `install.ps1` | 2721 | `24f32e6b0491c45284ebd802fd388599dfe4092915408497b6a8c2af203acca2` |
| `tent-ember-0.1.0-rc.1-web.zip` | 99024102 | `92c3df8d5053a29c54482a979ffa392e4b1d190d8bc4cd3f0465b8ce3aad64d4` |
| `tent-ember-0.1.0-rc.1-macos-arm64.dmg` | 71338864 | `78f2b96e1cd4a3f26b1993d1cd0b71f8a85771dbeaa7a2a48728bebf989b19e1` |
| `tent-ember-0.1.0-rc.1-macos-x64.dmg` | 72423267 | `b26484b6c26ee4a948df2462053d6273e25b6a3bc167555e443e7915e8ae90d3` |
| `tent-ember-0.1.0-rc.1-windows-x64-setup.exe` | 75201770 | `4f819c634ddbc78de364198134151ac81c778d4664df8dcd7f1889cdc934c5e5` |
| `tent-ember-0.1.0-rc.1-linux-x64.deb` | 69643000 | `a5bf9e2823b483a4be3508cafbaae3c58d5d20591f7d977e88bfd0c631c9de32` |
| `tent-ember-0.1.0-rc.1-linux-x64.pkg.tar.gz` | 69648962 | `f61ce07b890603981ba2292e14c60cabc738b1bdd5ece1f6d396bfec79ce82d8` |
| `tent-ember-0.1.0-rc.1-linux-x64.AppImage` | 70703608 | `800dee0431576fad1b36143f2b9b865a49834fe96e7e54d667ca675d4a093a8f` |
| `tent-ember-0.1.0-rc.1-linux-arm64.deb` | 68920480 | `b44c5557334542b4498c06b83a5fa7e79edacc03e536a8169b6ad3413672ea57` |
| `tent-ember-0.1.0-rc.1-linux-arm64.pkg.tar.gz` | 68925153 | `aef6a8b22c2bf8dbc874181aff470a5940be1abcfd19191c733a8c109ae4198f` |
| `tent-ember-0.1.0-rc.1-linux-arm64.AppImage` | 69970440 | `8e598f1b134b35544d9bfe692719d9a6b772531f9460424458240dc20aa9db03` |

> 上述每个包旁均有同名 `.sha256`（`shasum -a 256 -c` 全部 OK）；`AppImage.zsync` 也各带 `.sha256`。上传发布时连同 `install.sh`/`install.ps1` 一并上传；发布前把本表与 `dist/releases/` 实际值做一次 `shasum` 核对。
