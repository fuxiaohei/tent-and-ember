# 开发说明

## 命令

```bash
npm install        # 依赖（.npmrc 把缓存放在项目内 .npm-cache/）
npm run dev        # 开发服务器
npm run typecheck  # 类型检查
npm test           # 纯逻辑测试（vitest，node 环境）
npm run build      # 构建到 dist/
npm run preview    # 预览构建产物
```

三条验收命令：`typecheck` / `test` / `build`。

## 目录

```
src/
├── main.tsx                    入口：把 App 挂到 #root，引入全局样式
├── App.tsx                     页面外壳（以后启动页 / 素材页从这里分）
├── styles/app.css              页面底色、最低宽度、画布布局
├── pages/home/HomeView.tsx     首页：挂载 / 销毁场景，WebGL 失败时给兜底文案
└── game/
    ├── core/hex/coords.ts      六边形坐标（尖朝上 odd-r）：角、邻居、格心、包围盒
    ├── core/hex/grid.ts        32 × 40 网格常量、面片几何、网格线分组
    └── render/
        ├── cameraRig.ts        35° 正交相机：把整块网格装进视口
        └── hexGridScene.ts     three 场景：透明画布 + 网格本体

public/favicon.svg
test/                           coords 与 grid 的纯逻辑测试
```

## 约定

**分层**：`core/hex/` 只做纯数学（可直接在 node 里测），three 只出现在 `render/`。
渲染层只做三件事：拿坐标数组建几何体、取景、把画布挂上去。

**取景**：正交相机固定俯角 35°、方位角 45°，按网格投影包围盒 + 视口宽高比取景，
容器尺寸变化（`ResizeObserver`）或 DPI 跨屏变化时重算。整块网格始终装在视口里，
所以 800px 宽的窗口也能看全。

**配色**：页面底色 `#EAEAEA` 只在 `styles/app.css` 定义；画布 `alpha: true` 透明清屏，
场景里不重复存底色。格子填充 `#FAFAFA`、内部网格线 `#E4E4E7`、外框 `#D4D4D8`
在 `hexGridScene.ts` 顶部。

**渲染节奏**：场景是静态的，不跑 rAF —— 只在尺寸变化时 `render()` 一次。
以后有动画再按需加循环。

**桌面优先**：`body { min-width: 800px }`，更窄的窗口横向滚动；不做手机端适配。

## 常见改动

- **改网格尺寸**：`GRID_COLS` / `GRID_ROWS`（`core/hex/grid.ts`），相机自动适应。
- **改视角 / 留白**：`ELEVATION` / `AZIMUTH` / `PADDING`（`render/cameraRig.ts`）。
- **改配色**：页面底色改 CSS 变量 `--page-bg`；格子与线色改 `hexGridScene.ts` 顶部常量。
- **加格子数据**（地形、资源……）：先扩 `core/hex/` 的数据层，再在 `render/` 里按坐标取用；
  不要让 three 的对象（Mesh / Material）出现在 `core/`。

## 测试

`test/` 只测纯逻辑，不起 DOM。重点守两条几何不变量：

- 相邻两格共用同一条边（`edgeEndpoints` + `neighborCoord` 的奇偶行偏移）；
- 网格线不重不漏（内部线 + 外框覆盖每一格的六条边，外框只在帧边界上）。

比较端点键时把 `-1e-16` 与 `0` 归一 —— 相邻两格各自算出的同一条边会出现 `-0.000000` 与
`0.000000` 两种写法，不归一会误报丢边。

## 视觉验收

类型 / 测试 / 构建不代表画面对。改取景或配色后起 `npm run dev`，
用 headless Chrome 截图核对（带独立 `--user-data-dir`，只清自己启动的实例），
或用 DevTools 量画布尺寸与像素色值（背景 `234,234,234`、填充 `250,250,250`）。