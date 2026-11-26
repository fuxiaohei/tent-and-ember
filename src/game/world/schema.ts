/**
 * 世界 schema：只登记描述符，不含逻辑。
 *
 * 命名统一 `Game/` 前缀 —— ECS 库按 id 全局唯一，前缀就是命名空间。
 */
import { Resource, Service } from '@src/ecs'
import type { BuildSite } from '@src/game/core/construction'
import type { GameSpeed } from '@src/game/core/gameTime'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { MapProps } from '@src/game/core/hex/props'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { TileCoord } from '@src/game/core/hex/coords'

/** 地图形状：开局生成一次，场景与后续系统读同一份 */
export const Grid = Resource<MapShape>()('Game/Grid')

/** 坐标 → 格子信息：地形与以后加的建筑 / 资源都从这里查 */
export const Tiles = Resource<TileMap>()('Game/Tiles')

/** 树与石头的位置：场景按它铺几何 */
export const Props = Resource<MapProps>()('Game/Props')

/** 已经落下的建筑：这一版只有一座营地，落位后 append 一条 */
export const Sites = Resource<readonly BuildSite[]>()('Game/Sites')

/** 世界唯一的时间轴：游戏总秒数 + 倍率 */
export interface WorldTime {
  readonly seconds: number
  readonly speed: GameSpeed
}

export const Time = Resource<WorldTime>()('Game/Time')

/** 宿主输入：页面每帧往字段里填，系统消费后清空 */
export interface HostInputState {
  /** 这一帧现实过了多少秒 */
  realSeconds: number
  /** 这一帧要切换的倍率；消费后清空 */
  speed?: GameSpeed
  /** 这一帧要落的营地格子；消费后清空 */
  place?: TileCoord
}

export const HostInput = Service<HostInputState>()('Game/HostInput')
