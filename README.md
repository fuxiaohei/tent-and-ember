# Tiny Town Lite

**From one map to a town.**

Tiny Town Lite 是「Tent & Ember」的最小化基础版：只有一块开局地图的展示，还没有游戏功能。
湖、林地、石滩、树与石头按同一份种子长出来，昼夜、四季、天气与积雪都在画面上走；
建造、村民、经济这些玩法还不存在，等着往下加。

![开局地图：湖、林地、石滩与树](docs/screenshots/map.png)

## 这一版有什么

- 默认 small 24 × 30 六边形地图（第一块地的生成算法，与主项目逐格一致）
- 35° 正交视角：平移 / 旋转 / 缩放 / 复原
- 昼夜、季节换色、天气（晴 / 多云 / 雨 / 雪）与积雪
- 顶部 HUD：地图名、时钟、日历、天气、选中格的资源读数
- 拍照导出 PNG；简体中文与英文界面

![冬天：湖面结冰，树石顶上落着雪](docs/screenshots/winter.png)

## 跑起来

```bash
npm install
npm run dev
```

命令、目录与开发约定见 [DEVELOP.md](./DEVELOP.md)。
