# Tiny Town

一个温馨小镇建造游戏的基础工程：three.js（WebGPU）+ SolidJS 1.x + Vite + TypeScript。

首页是一块从 32 × 40 六边形帧里生成的不规则地块（约占 60%–70%），35° 正交视角；底色 `#EAEAEA`、格子 `#FAFAFA`、网格线淡 zinc。
左下角工具栏：平移 / 旋转 / 复原，滚轮缩放 0.5×–3×。

```bash
npm install
npm run dev
```

开发说明见 [DEVELOP.md](./DEVELOP.md)。