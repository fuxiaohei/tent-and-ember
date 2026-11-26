/**
 * 英文字典：全部用户可见文案（含 tooltip / aria-label）。
 *
 * i18n 约定：
 * - 文案只住在这里，组件一律 import { strings }，不写字面量；
 * - 带插值的文案是函数；将来加 zh.ts 时复制本文件，在 index.ts 切换导出。
 */
import type { Terrain } from '@src/game/core/hex/terrain'

export const en = {
  /** 左下角视角工具栏 */
  toolbar: {
    /** 整条工具条的读屏名 */
    label: 'View controls',
    pan: 'Pan',
    rotate: 'Rotate',
    reset: 'Reset view',
    /** 缩放读数的 tooltip / 读屏名前缀 */
    zoom: 'Zoom',
    zoomHint: 'Zoom (scroll, 0.5×–3×)',
    /** 缩放读数，如 "1.0×" */
    zoomValue: (value: number) => `${value.toFixed(1)}×`,
  },

  /** 右上角调试栏 */
  debug: {
    /** 整条的读屏名 */
    label: 'Debug stats',
    fps: 'FPS',
    triangles: 'Triangles',
    drawcall: 'Draw calls',
    /** FPS 读数，如 "60"；统计未就绪时是 "--" */
    fpsValue: (value?: number) => (value === undefined ? '--' : `${Math.round(value)}`),
    /** 计数读数，如 "1,234"；统计未就绪时是 "--" */
    countValue: (value?: number) => (value === undefined ? '--' : value.toLocaleString('en-US')),
  },

  /** 右下角地块信息卡：坐标 + 地形 */
  tile: {
    /** 编号前缀：数值单独放大，所以前缀与数值分开 */
    label: 'HEX',
    /** 两个坐标数值之间的分隔 */
    separator: ',',
    terrain: 'Terrain',
    /** 地形读值：键要覆盖所有 Terrain 取值，漏一个类型检查就报错 */
    terrainName: {
      flat: 'Flat',
      meadow: 'Meadow',
      grass: 'Grass',
      forest: 'Forest',
      rocky: 'Rocky',
      gravel: 'Gravel',
      lake: 'Lake',
      deeplake: 'Deep lake',
    } satisfies Record<Terrain, string>,
  },

  /** 渲染器起不来时的兜底提示 */
  render: {
    unsupported: 'WebGPU is not supported in this browser — cannot render the scene',
  },
}

export type Strings = typeof en
