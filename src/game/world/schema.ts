/**
 * 世界 schema：只登记描述符，不含逻辑。
 *
 * 命名统一 `Game/` 前缀 —— ECS 库按 id 全局唯一，前缀就是命名空间。
 */
import { Resource, Service } from '@src/ecs'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TerrainMap } from '@src/game/core/hex/terrain'

/** 地图形状：开局生成一次，场景与后续系统读同一份 */
export const Grid = Resource<MapShape>()('Game/Grid')

/** 每格地形：与地图同一 seed 生成一次 */
export const Terrain = Resource<TerrainMap>()('Game/Terrain')

/** 世界唯一的时间轴：游戏总秒数 */
export interface WorldTime {
  readonly seconds: number
}

export const Time = Resource<WorldTime>()('Game/Time')

/** 宿主输入：页面每帧往字段里填，系统消费后清空 */
export interface HostInputState {
  /** 这一帧现实过了多少秒 */
  realSeconds: number
}

export const HostInput = Service<HostInputState>()('Game/HostInput')
