# Tiny Town

一个温馨小镇建造游戏的基础工程：three.js（WebGPU）+ SolidJS 1.x + Vite + TypeScript。

首页是一块从 32 × 40 六边形帧里生成的不规则地块（约占 60%–70%），上面分布森林、草地、石滩与内湖，点击地块可在右下角查看坐标与地形（选中格带 slate-400 描边）；35° 正交视角，底色 `#EAEAEA`、网格线淡 zinc。
左下角工具栏：平移 / 旋转 / 复原，滚轮缩放 0.5×–3×。
另有一张独立素材页 `/assets.html`：四宫格预览密林 / 疏林 / 多石 / 少石四种地面样张，入口在右上角调试栏。
界面文案目前全英文，集中在 `src/strings/en.ts`。

```bash
npm install
npm run dev
```

开发说明见 [DEVELOP.md](./DEVELOP.md)。