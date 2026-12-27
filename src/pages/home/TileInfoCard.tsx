/**
 * 地块信息卡：坐标 + 地形 / 地面元素 / 资源读数；冻住的水面在地形值下面补一行 Frozen。
 * 只读卡片，点击它不会落到地图上；底部按钮把镜头挪到这一格。
 */
import { Show, type JSX } from 'solid-js'
import type { TileSelection } from '@src/game/driver'
import { strings } from '@src/strings'
import { ResourceIcon } from '@src/ui/resourceIcon'
import type { ResourceKind } from '@src/game/core/resources'

/** 一项资源：图标 + 数值，名字进 tooltip 与读屏名；带 cap 的显示 `当前/上限` */
function ResourceItem(props: {
  readonly name: string
  readonly value: number
  /** 上限：有就显示 `当前/上限`（鱼） */
  readonly cap?: number
  readonly icon: JSX.Element
}) {
  const text = (): string =>
    props.cap === undefined
      ? strings.debug.countValue(props.value)
      : strings.tile.inventoryValue(props.value, props.cap)
  return (
    <span
      class="home_tile-res-item"
      title={strings.tile.resourceItem(props.name, text())}
      aria-label={strings.tile.resourceItem(props.name, text())}
    >
      {props.icon}
      <span class="home_tile-value">{text()}</span>
    </span>
  )
}

/** 地块卡 = 驱动层交来的选中格读数 */
interface TileInfoCardProps extends TileSelection {
  /** 镜头挪到这一格 */
  readonly onCenter: () => void
  /** 有闲人可派 */
  readonly canDispatch: boolean
  /** 派一个闲人来采这一格 */
  readonly onDispatch: () => void
  /** 召回这一格的工人 */
  readonly onRecall: (villagerId: number) => void
}

export function TileInfoCard(props: TileInfoCardProps) {
  const resourceItem = (kind: ResourceKind, value: number, cap?: number): JSX.Element => (
    <ResourceItem
      name={strings.resources.name[kind]}
      value={value}
      {...(cap === undefined ? {} : { cap })}
      icon={<ResourceIcon kind={kind} size={16} />}
    />
  )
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
      <Show when={props.element}>
        {(element) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.tile.element}</span>
            <span class="home_tile-value">{strings.tile.elementName[element()]}</span>
          </div>
        )}
      </Show>
      {/* 有资源才摆这一行：木 / 石为 0 不进来，鱼按 cap > 0（消耗到 0 也在恢复） */}
      <Show
        when={
          props.resources.wood > 0 ||
          props.resources.stone > 0 ||
          props.resources.fish.cap > 0
        }
      >
        <div class="home_tile-row home_tile-row-res">
          <span class="home_tile-key">{strings.tile.resources}</span>
          <span class="home_tile-res">
            <Show when={props.resources.wood > 0}>
              {resourceItem('wood', props.resources.wood)}
            </Show>
            <Show when={props.resources.stone > 0}>
              {resourceItem('stone', props.resources.stone)}
            </Show>
            <Show when={props.resources.fish.cap > 0}>
              {resourceItem('fish', props.resources.fish.current, props.resources.fish.cap)}
            </Show>
          </span>
        </div>
      </Show>
      {/* 可派工的格多一行：谁在这格干活 / 派工按钮 */}
      <Show when={props.work}>
        {(work) => (
          <div class="home_tile-row home_tile-work">
            <span class="home_tile-key">{strings.resources.name[work().resource]}</span>
            <Show
              when={work().worker}
              fallback={
                <button
                  type="button"
                  class="home_tile-cta home_tile-cta-inline"
                  disabled={!props.canDispatch}
                  title={props.canDispatch ? strings.villagers.dispatch : strings.villagers.busy}
                  onClick={props.onDispatch}
                >
                  {strings.villagers.dispatch}
                </button>
              }
            >
              {(worker) => (
                <span class="home_tile-values">
                  <span class="home_tile-value">{worker().name}</span>
                  <button
                    type="button"
                    class="home_tile-cta home_tile-cta-inline"
                    onClick={() => props.onRecall(worker().id)}
                  >
                    {strings.villagers.recall}
                  </button>
                </span>
              )}
            </Show>
          </div>
        )}
      </Show>
      <button type="button" class="home_tile-cta" onClick={props.onCenter}>
        {strings.tile.center}
      </button>
    </div>
  )
}
