/**
 * 地形基础色：地形 → 显示色的唯一一处映射。
 *
 * 3D 地面顶点色与启动页 minimap 共用这一张表;
 * 两档斑驳（土黄 / 深水）与季节变换在 `game/render/terrainPalette`,不在这。
 */
import type { Terrain } from '@src/game/core/hex/terrain'

export const TERRAIN_COLORS: Record<Terrain, string> = {
  flat: '#f8fdf2',
  meadow: '#e5eecb',
  gravel: '#d0d4d6',
  grass: '#d1e3a7',
  forest: '#b8d083',
  rocky: '#b7bdc0',
  lake: '#c4eff9',
  deeplake: '#68bddb',
}
