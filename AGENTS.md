# AGENTS.md

> 协作约定。怎么跑、目录怎么分层见 `DEVELOP.md`。

## 思考规则

1. 少用思考 token：只推理到必要的程度，不复读、不反复论证已经确定的想法、不写冗长的理论推演。
2. 行动优先于空想：能验证就动手验证，别停在无尽的权衡里。

## 项目

- three.js（WebGPU）+ SolidJS 1.x + Vite + TypeScript，桌面优先。
- 首页：默认 small 24 × 30 六边形网格（2×2 总图 48 × 60）；medium 32 × 40 保留兼容，35° 正交视角；底色 `#EAEAEA`、flat 格子 `#f8fdf2` / `#f3fae8` 两档、网格线淡 zinc。

## UI

1. 字号不小于 15px；放不下就减内容 / 换行 / 加宽，不缩字号。
2. 最低宽度 800px，不做手机端。
3. 页面底色只在 `app.css` 定义一次，画布透明清屏。品牌色 token（`--brand-*`）只管启动页 / 品牌物料，页面底色与格子色口径不变。

## 代码

1. `core/` 写纯函数，不碰 three / DOM；`models/` 只产几何数据；材质 / 场景 / 渲染器只在 `render/`。
2. 依赖单向：`render/` → `models/`，models 不引 render（`test/modelsLayer.test.ts` 守）。
3. 一个值不存两处，不为「以后可能要用」提前抽象。
4. 目录变了同步改 `DEVELOP.md`。

## 文档与注释

1. 只写「是什么」，不写「为什么不选另一种」，不写备选 / 兜底方案。
2. README 只放项目介绍；命令、目录、约定进 `DEVELOP.md`。
3. 代码注释只留非显然的约束，读代码就能看出来的不写。

## Git

1. 一句话：`type: 简短描述`，不写正文。
2. 未明确指示不 commit / push。
3. 日常提交落 `dev`；`main` 只在发布时快进。
4. 发布由我明确说，流程见下方「发布流程」。
5. 版本号跟切片走：做完一个切片把 `package.json` 与 `package-lock.json`（两处）改成切片号，提交 `chore: 版本 x.y.z`。改版本号不是发布，不用问版本号、不打 tag、不 push。

## Review

触发：「review 一下」或实现流程第 3 步。

1. 看 diff：实现流程里看工作区改动，单独 review 看 `git show HEAD`（源码、文档、测试）。
2. 四把尺子：不过度工程化 / 直接简洁 / 不削已有能力 / 只留简单扩展性。
3. 优先复用已有机制；新增核心文件登记进 `DEVELOP.md`。
4. 输出：P0 必修、P1 应修、P2 可改进、P3 细节；每条给 `文件:行` 与最小修法；
   测试单列一段；没问题的也写一句。

## 测试

- 只测会坏的规则：不测常量等于字面量、不测自己的 setter、不给纯转发写用例。
- 同一对象的多条断言合成一条，名字写清测什么行为。
- 覆盖边界：边界值 / 空输入 / 非法值 / 中途突变。
- 优先测玩家能感知的错。

## 实现流程

触发：「按 plan 实现」。提交预授权，push 仍要单独说。

1. 按最新 plan 做，验收项逐条打勾；plan 外的不加，写进报告。
2. `typecheck` / `test` / `build` 三绿。
3. 自审改动，出 P 级与测试段。
4. P0–P3 修完，重跑第 2 步；要动 plan 范围先问我。
5. 提交 `type: 描述`：改动与 review 的修复合成一个 commit。
6. 报告三段：实现了什么 / 发现了什么 / 修复了什么。

这一版到此结束，不开下一版、不 push。

## 发布流程（正式版本）

触发：我说「可以发布正式版本」。发布即授权 commit / tag / push。

1. 先问我版本号 `x.y.z`，tag 用 `v<版本号>`；plan 里的 `0.1.x` 不是发布号。
2. 看上一个 tag 到 HEAD 的差异（没 tag 就从 `main` 起），写 3~5 条玩家能感知的 release note；有对应 plan 就补在文末。
3. 改 `package.json` 和 `package-lock.json`（两处）的版本号。
4. `npm run typecheck`、`npm test`、`npm run build` 三绿。
5. 提交 `chore: 发布 v<版本号>`，打轻量 tag。
6. 推送：
   ```bash
   git push origin dev
   git checkout main && git merge --ff-only dev && git push origin main
   git checkout dev
   git push origin v<版本号>
   ```
   快进失败就停下问我。
7. 确认 HEAD、`origin/dev`、`origin/main`、tag 是同一个 commit。
