/**
 * 右下角地块信息卡：坐标 + 地形 / 地面元素；冻住的水面在地形值下面补一行 Frozen。
 *
 * 只读卡片：点击它不会落到下面的地图上，选中状态保持不变。
 */
import { For, Show, type JSX } from 'solid-js'
import type { Villager } from '@src/game/core/villagers'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { BuildingId } from '@src/game/core/hex/specimens'
import type { Terrain } from '@src/game/core/hex/terrain'
import type { TileResources } from '@src/game/core/hex/props'
import type { GroundElement } from '@src/game/core/hex/tiles'
import { formatResource } from '@src/game/core/resources'
import { strings } from '@src/strings'
import { IconFish, IconStone, IconTrendDown, IconWood } from '@src/ui/icons'
import { VillagerAvatar } from './VillagerAvatar'

/** 一项资源：图标 + 数值，名字进 tooltip 与读屏名；带 cap 的显示 `当前/上限` */
function ResourceItem(props: {
  readonly name: string
  readonly value: number
  /** 上限：有就显示 `当前/上限`（鱼） */
  readonly cap?: number
  /** 采集中：数值后面带一个下降符号 */
  readonly falling?: boolean
  readonly icon: JSX.Element
}) {
  // 访问器：换格子时 props 会变，常量不会跟着重算
  const text = (): string =>
    props.cap === undefined
      ? formatResource(props.value)
      : `${formatResource(props.value)}/${formatResource(props.cap)}`
  return (
    <span
      class="home_tile-res-item"
      title={strings.tile.resourceItem(props.name, text())}
      aria-label={strings.tile.resourceItem(props.name, text())}
    >
      {props.icon}
      <span class="home_tile-value">{text()}</span>
      <Show when={props.falling}>
        <span class="home_tile-trend">
          <IconTrendDown size={14} />
        </span>
      </Show>
    </span>
  )
}

interface TileInfoProps {
  readonly coord: TileCoord
  readonly terrain: Terrain
  readonly element?: GroundElement
  /** 冬天冻住的湖面：地形下面多一行提醒 */
  readonly frozen?: boolean
  /** 这一格上的建筑 */
  readonly building?: BuildingId
  /** 这一格的资源合计 */
  readonly resources: TileResources
  /** 住这一格的人：只有营地有，按名字列表画头像 */
  readonly residents: readonly Villager[]
  /** 这一格工地的岗位：没有岗位要求的建筑不带 */
  readonly job?: { readonly required: number; readonly assigned: number }
  /** 这一格是伐木场正在采的目标格 */
  readonly gathering?: boolean
  /** 这一格是伐木场：自己的库存 / 上限 */
  readonly inventory?: { readonly stored: number; readonly capacity: number; readonly full: boolean }
}

export function TileInfoCard(props: TileInfoProps) {
  return (
    <div class="home_tile" role="status">
      <div class="home_tile-title">
        <span>{strings.tile.label}</span>
        <span>
          <span class="home_tile-coord">{props.coord.col}</span>
          <span class="home_tile-sep">{strings.tile.separator}</span>
          <span class="home_tile-coord">{props.coord.row}</span>
        </span>
      </div>
      <div class="home_tile-row">
        <span class="home_tile-key">{strings.tile.terrain}</span>
        {/* 冻住的水面：地形值下面多一行，仍属于这一块 */}
        <span class="home_tile-values">
          <span class="home_tile-value">{strings.tile.terrainName[props.terrain]}</span>
          <Show when={props.frozen}>
            <span class="home_tile-frozen">{strings.tile.frozen}</span>
          </Show>
        </span>
      </div>
      <Show when={props.building}>
        {(building) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.tile.building}</span>
            <span class="home_tile-value">{strings.assets.buildings[building()]}</span>
          </div>
        )}
      </Show>
      <Show when={props.job}>
        {(job) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.tile.workers}</span>
            <span class="home_tile-value">
              {job().assigned === 0
                ? strings.tile.noWorkers
                : strings.tile.workersValue(job().assigned, job().required)}
            </span>
          </div>
        )}
      </Show>
      <Show when={props.inventory}>
        {(inventory) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.tile.inventory}</span>
            <span class="home_tile-value">
              {strings.tile.inventoryValue(inventory().stored, inventory().capacity)}
            </span>
          </div>
        )}
      </Show>
      <Show when={props.gathering}>
        <div class="home_tile-row">
          <span class="home_tile-key">{strings.tile.status}</span>
          <span class="home_tile-value home_tile-gathering">{strings.tile.gathering}</span>
        </div>
      </Show>
      <Show when={props.residents.length > 0}>
        <div class="home_tile-block">
          <span class="home_tile-key">{strings.tile.residents}</span>
          <div class="home_tile-people">
            <For each={props.residents}>
              {(villager) => (
                <span class="home_tile-person" title={villager.name}>
                  <VillagerAvatar seed={villager.seed} />
                  <span class="home_tile-person-name">{villager.name}</span>
                </span>
              )}
            </For>
          </div>
        </div>
      </Show>
      <Show when={props.element}>
        {(element) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.tile.element}</span>
            <span class="home_tile-value">{strings.tile.elementName[element()]}</span>
          </div>
        )}
      </Show>
      {/* 有资源才摆这一行：木 / 石为 0 不进来，鱼按 cap > 0（消耗到 0 也在恢复） */}
      <Show when={props.resources.wood > 0 || props.resources.stone > 0 || props.resources.fish.cap > 0}>
        <div class="home_tile-row home_tile-row-res">
          <span class="home_tile-key">{strings.tile.resources}</span>
          <span class="home_tile-res">
            <Show when={props.resources.wood > 0}>
              <ResourceItem
                name={strings.resources.name.wood}
                value={props.resources.wood}
                falling={props.gathering}
                icon={<IconWood size={16} />}
              />
            </Show>
            <Show when={props.resources.stone > 0}>
              <ResourceItem
                name={strings.resources.name.stone}
                value={props.resources.stone}
                icon={<IconStone size={16} />}
              />
            </Show>
            <Show when={props.resources.fish.cap > 0}>
              <ResourceItem
                name={strings.resources.name.fish}
                value={props.resources.fish.current}
                cap={props.resources.fish.cap}
                icon={<IconFish size={16} />}
              />
            </Show>
          </span>
        </div>
      </Show>
    </div>
  )
}
