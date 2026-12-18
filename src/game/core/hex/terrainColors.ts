/**
 * 地形基础色：地形 → 显示色的唯一一处映射。
 *
 * 3D 地面顶点色与启动页 minimap 共用这一张表;
 * 两档斑驳（土黄 / 深水）与季节变换在 `game/render/terrainPalette`,不在这。
 */
import type { Terrain } from '@src/game/core/hex/terrain'

export const TERRAIN_COLORS: Record<Terrain, string> = {
  flat: '#f8fdf2',
  meadow: '#dcefb8',
  gravel: '#cfd3d4',
  grass: '#aedf6a',
  forest: '#78c34a',
  rocky: '#b5bcc0',
  lake: '#8fe6f8',
  deeplake: '#2fa8d2',
}
