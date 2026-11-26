# 开发说明

## 命令

```bash
npm install        # 依赖（缓存在项目内 .npm-cache/）
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
```

验收三条：`typecheck` / `test` / `build`。

## 目录

```
src/
├── main.tsx                    入口
├── App.tsx                     页面外壳
├── styles/app.css              底色、字体、画布与工具栏
├── pages/home/HomeView.tsx     首页：挂载 / 销毁场景
├── pages/home/ViewToolbar.tsx  左下角视角工具栏
├── pages/home/DebugBar.tsx     右上角调试栏（FPS / 三角形 / drawcall）
├── ui/icons.tsx                图标
└── game/
    ├── core/hex/coords.ts      六边形坐标（odd-r）
    ├── core/hex/grid.ts        32 × 40 网格与几何数据
    └── render/
        ├── cameraRig.ts        正交相机：平移 / 旋转 / 缩放 / 复原
        └── hexGridScene.ts     three 场景（WebGPU）

public/favicon.svg
public/fonts/                  Baloo 2（OFL）
test/                          coords / grid / cameraRig
```

## 约定

- `core/hex/` 只写纯函数，不依赖 three / DOM；three 只在 `render/`，统一从 `three/webgpu` 导入。
- 相机固定 35° 俯角、45° 方位角；1× 时一格对边宽度 70px；缩放 0.5×–3×。
- 页面底色 `#EAEAEA` 只在 `app.css` 定义，画布透明清屏。
- 场景不跑 rAF，只在尺寸变化与视角交互后重绘。
- 桌面优先，`body { min-width: 800px }`。

## 常见改动

- 网格尺寸：`GRID_COLS` / `GRID_ROWS`（`core/hex/grid.ts`）。
- 1× 刻度：`TILE_WIDTH_PX`（`hexGridScene.ts`）。
- 视角与缩放范围：`cameraRig.ts` 顶部常量。
- 配色：页面底色改 `--page-bg`，格子与线色改 `hexGridScene.ts` 顶部常量。
- 字体：`app.css` 的 `@font-face` 与 `--font-ui`。

## 测试

`test/` 只测纯逻辑（node 环境）：相邻两格共用同一条边、网格线不重不漏、相机刻度与范围。
端点键要把 `-0` 与 `0` 归一，否则同一条边会被算成两条。

## 视觉验收

改取景或配色后截图核对；用 headless Chrome 时带独立 `--user-data-dir`，只清自己启动的实例。