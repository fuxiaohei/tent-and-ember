# Tiny Town

一个温馨小镇建造游戏的基础工程：three.js + SolidJS 1.x + Vite + TypeScript。

现在首页只有一块 **32 × 40 的六边形网格**，35° 正交视角；页面底色 `#EAEAEA`，
格子填充 `#FAFAFA`，网格线用淡 zinc（内部 `zinc-200`，外框 `zinc-300`）。

## 命令

```bash
npm run dev        # 开发服务器
npm run typecheck  # 类型检查
npm test           # 纯逻辑测试（六边形坐标 / 网格几何）
npm run build      # 构建到 dist/
```

## 目录

```
src/
├── main.tsx                    入口：把 App 挂到 #root
├── App.tsx                     页面外壳（以后启动页 / 素材页从这里分）
├── styles/app.css              页面底色与画布布局（底色只在这里定义一次）
├── pages/home/HomeView.tsx     首页：挂载 / 销毁网格场景
└── game/
    ├── core/hex/coords.ts      六边形坐标（纯数学，不依赖 three / DOM）
    ├── core/hex/grid.ts        32 × 40 网格常量、面片与网格线几何
    └── render/
        ├── cameraRig.ts        35° 正交相机：把整块网格装进视口
        └── hexGridScene.ts     three 场景：透明画布 + 网格本体
test/                           坐标与网格几何的测试（node 环境）
```

## 约定

- **纯数学与渲染分层**：`core/hex/` 只产出坐标数组、不碰 three，渲染层只负责拼几何体。
- **页面底色只有一处**：画布用透明清屏（`alpha: true`），`#EAEAEA` 交给 CSS，
  场景里不再重复一份底色。
- **桌面优先，最低宽度 800px**：页面在 CSS 里声明 `min-width: 800px`，更窄的窗口横向滚动；
  先不做手机端适配。
- 场景是静态的：只在容器尺寸变化时重绘，不跑 rAF 循环。