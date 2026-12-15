# scripts

| 文件 | 干什么 |
|---|---|
| `collect.ts` | 参数表与世界生成的黄金值，由 `npm run params` 调用 |
| `export.mjs` | 把 `collect.ts` 的结果写成 `docs/params.json` / `docs/params.md` / `test/fixtures/golden.json` |
| `shoot-buildings.mjs` | 素材页逐座建筑截四视角图到 `public/images/buildings/` |
| `shot-page.mjs` | 验收模板：连调试端口 Chrome，开页、截图、列控件、抓控制台 |
| `make-brand-save.mjs` | 品牌取景①：vite SSR 造「夏日黄昏湖边小镇」存档到 `temp/start-save.json` |
| `shoot-brand-bg.mjs` | 品牌取景②：9568 硬件 GPU 载入存档、照片模式钉黄昏、拖镇推近，截 `temp/start-bg-raw.png` |
| `grade-brand-bg.mjs` | 品牌取景③：天空平色键出换黄昏渐变，出 `temp/start-bg-graded.png`（再 `cwebp` 进 `public/`） |
| `og-card.html` | og 分享卡排版源（1200×630：左纸面栏 + 旗串 + 锁口，右实景）；`shot-page.mjs` 截图后 `cwebp` 进 `public/og-card.webp` |

## 品牌取景（start-bg / 宣传图）

```bash
node scripts/make-brand-save.mjs     # 造档（seed 自动挑到凑齐湖边小镇）
node scripts/shoot-brand-bg.mjs     # 真机取景（端口 9568 要是硬件 GPU，headless 判色不可信）
node scripts/grade-brand-bg.mjs     # 天空换黄昏渐变
cwebp -q 82 temp/start-bg-graded.png -o public/start-bg.webp
```

三步产物都落 `temp/`；取景脚本里的拖拽 / 推近坐标按 2560×1440 写死，换画幅要同步改。

## 验收模板

```bash
# Chrome 要带调试端口启动：--remote-debugging-port=9568
node scripts/shot-page.mjs 'http://[::1]:5173/' temp/shot.png
```

连已在跑的 Chrome（端口走 `CHROME_DEBUG_PORT`，缺省 9568），截图存 `temp/`；
「两张截图逐像素比」的片段在文件末尾注释里，验动效前后变化时解注释。

## 建筑截图

```bash
npm run dev                                     # 另开一个终端
npm run shots                                   # 全部建筑
node scripts/shoot-buildings.mjs --only market,quarry   # 只截几座
```

做的是：起一个 headless Chrome，逐座打开素材页，等画面画出来、季节淡入结束，只截右侧四宫格
（45° / 135° / 225° / 315° 四个视角，不带侧栏与页头），存成短边 1024 的 webp。
建筑清单从页面里现读样张表，新增建筑不用改脚本。文件名是 `<侧栏序号>-<id>.webp`，序号跟素材页左侧
Buildings 的次序一致；`--only` 取子集时序号照旧。

截图用的是当前工作区代码（dev server 现编译），改完模型重跑一次就更新。

### 环境变量

| 变量 | 缺省 | 说明 |
|---|---|---|
| `TENT_AND_EMBER_ASSETS_URL` | `http://localhost:5173/assets.html` | 素材页地址；查询参数原样带上，只替换 `asset=<id>`，例如 `?season=winter&time=night&stage=construction` |
| `CHROME_PATH` | macOS 的 Google Chrome | 浏览器可执行文件 |

### 参数

| 参数 | 缺省 | 说明 |
|---|---|---|
| `--url` | 见 `TENT_AND_EMBER_ASSETS_URL` | 同环境变量，命令行优先 |
| `--out` | `public/images/buildings` | 输出目录 |
| `--only` | 全部 | 逗号分隔的建筑 id |
| `--edge` | `1024` | 图片短边像素 |

### 注意

- 需要 WebGPU：脚本按 Chrome + Metal 起（`--enable-unsafe-webgpu --use-angle=metal`）。缺了这些开关，
  headless Chrome 会画不出场景，素材页只剩「这个浏览器不支持 WebGPU」。
- 窗口开到 2200×1600 再缩放输出：四宫格本身要够 1024 短边，直接放大截出来的画面是糊的。
- 脚本自己起、自己收 Chrome 实例（独立 `--user-data-dir`），不碰已经在跑的浏览器。
