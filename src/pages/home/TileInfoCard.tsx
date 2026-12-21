/**
 * 右下角地块信息卡：坐标 + 地形 / 地面元素；冻住的水面在地形值下面补一行 Frozen。
 *
 * 生产建筑多一行暂停按钮；按钮只发命令，不改变当前选中的格子，点击卡片也不会落到地图上。
 */
import { For, Show, type JSX } from 'solid-js'
import {
  CAMP_UPGRADE_COST,
  EXPERIENCE_MAX,
  GREAT_CAMP_UPGRADE_COST,
  RESIDENCE_UPGRADE_COST,
  type TraitId,
} from '@src/game/core/balance'
import type { UpgradeBlock } from '@src/game/core/construction'
import type { Villager } from '@src/game/core/villagers'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { CropId } from '@src/game/core/hex/specimens'
import type { SelectedVillagerView, TileSelection } from '@src/game/driver'
import { formatResource } from '@src/game/core/resources'
import { HOME_SUPPLY_KINDS } from '@src/game/core/balance'
import type { SupplySummary, LuxurySummary } from '@src/game/core/supplies'
import { HOME_LUXURY_KINDS } from '@src/game/core/supplies'
import { strings } from '@src/strings'
import { buildingValue, rateValue } from '@src/strings/format'
import { IconAlert, IconIronOre, IconTrendDown } from '@src/ui/icons'
import { ResourceIcon } from '@src/ui/resourceIcon'
import { CropSelect } from './CropSelect'
import { VillagerAvatar } from './VillagerAvatar'
import { VillagerInfo } from './VillagerCard'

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

/** 地块卡 = 驱动层交来的选中格读数 + 卡片自己的操作与名单 */
interface TileInfoCardProps extends TileSelection {
  /** 冬天冻住的湖面：地形下面多一行提醒 */
  readonly frozen?: boolean
  /** 住这一格的人：只有营地有，按名字列表画头像 */
  readonly residents: readonly Villager[]
  /** 这格是住处：可住人数（不是住处不带） */
  readonly homeCapacity?: number
  /** 居住建筑的工具架：三类资源数量与住民效率倍率（不是居住建筑不带） */
  readonly supply?: SupplySummary
  /** 享受料 / 心情读数（AGE IV 起才带）：求和增量 + 逐种件数 */
  readonly luxury?: LuxurySummary
  /** 门外的客人：中心在等答复时列名单与剩时（不是中心不带） */
  readonly guests?: {
    readonly people: readonly { readonly name: string; readonly trait: TraitId }[]
    /** 「等答复：还剩 N 小时」那句 */
    readonly note: string
  }
  /** 答复门外的客人：都收下 / 都请回 */
  readonly onSettleGuests?: (decision: 'accept' | 'reject') => void
  /** 在这一格上工的人：名字可以点，选中那个人 */
  readonly workers: readonly Villager[]
  /** 已派工人通勤 >4 游戏小时：提示在本块建 residence（只读） */
  readonly commuteHint?: boolean
  /** 超 48 格无本地仓：提示本地建仓（只读） */
  readonly localWarehouseHint?: boolean
  /** 点名字选中那个人（再点收起） */
  readonly onPickVillager: (id: number) => void
  /** 点人物块里的建筑名：选中那一格 */
  readonly onShowTile: (coord: TileCoord) => void
  /** 高亮中的那个人：人物块在他被点的那组名单下面展开；`null` = 没选人 */
  readonly focus: SelectedVillagerView | null
  /** 点暂停 / 恢复按钮 */
  readonly onTogglePause?: () => void
  /** 改种植园的作物：只有买下 Corn 科技才有得选 */
  readonly onCropChange?: (crop: CropId) => void
  /** 点升级按钮 */
  readonly onUpgrade?: () => void
}

/** 升级的四种：营地升大营 / 大营建镇 / 伐木场升林场 / 采石场升石料场 */
type UpgradeKind = 'camp' | 'great' | 'lumber' | 'quarry' | 'residence'

/** 各座自己的两句话：还没建好 / 没有合格的附属格 */
const NEED_TEXT: Readonly<Record<UpgradeKind, { 'not-finished': string; 'no-annex': string }>> = {
  camp: {
    'not-finished': strings.build.upgradeNeed['not-finished'],
    'no-annex': strings.build.upgradeNeed['no-annex'],
  },
  great: {
    'not-finished': strings.build.upgradeNeed.greatNotFinished,
    'no-annex': strings.build.upgradeNeed.greatNoAnnex,
  },
  lumber: {
    'not-finished': strings.build.upgradeNeed.lumberNotFinished,
    'no-annex': strings.build.upgradeNeed.lumberNoAnnex,
  },
  quarry: {
    'not-finished': strings.build.upgradeNeed.quarryNotFinished,
    'no-annex': strings.build.upgradeNeed.quarryNoAnnex,
  },
  residence: {
    'not-finished': strings.build.upgradeNeed.residenceNotFinished,
    'no-annex': strings.build.upgradeNeed.residenceNoAnnex,
  },
}

/** 按钮上的名字：各座自己的升级名 */
const UPGRADE_LABEL: Readonly<Record<UpgradeKind, string>> = {
  camp: strings.build.upgrade,
  great: strings.build.upgradeGreat,
  lumber: strings.build.upgradeLumber,
  quarry: strings.build.upgradeQuarry,
  residence: strings.build.upgradeResidence,
}

/** 升级缺项一行：数字从数值表取，不手写第二遍；各座用自己那两句话 */
function upgradeNeedText(block: UpgradeBlock, kind: UpgradeKind): string {
  if (block === null) return ''
  if (block === 'not-finished') return NEED_TEXT[kind]['not-finished']
  if (block === 'experience') return strings.build.upgradeNeed.experience(EXPERIENCE_MAX)
  if (block === 'no-annex') return NEED_TEXT[kind]['no-annex']
  const cost = kind === 'great' ? GREAT_CAMP_UPGRADE_COST : CAMP_UPGRADE_COST
  return strings.build.upgradeNeed.resource(cost[block] ?? 0, strings.resources.name[block])
}

export function TileInfoCard(props: TileInfoCardProps) {
  /** 田里还剩多少能采：熟了之后随采摘往下走 */
  const fieldRemaining = (): number => props.field?.remaining ?? 0
  /** 伐木场升林场、采石场升石料场、住宅升石造住宅、营地升大营、大营建镇，五套文案与费用 */
  const upgradeKind = (): UpgradeKind =>
    props.building === 'lumber-camp'
      ? 'lumber'
      : props.building === 'quarry'
        ? 'quarry'
        : props.building === 'residence'
          ? 'residence'
          : props.building === 'grand-camp'
            ? 'great'
            : 'camp'
  const upgradeCost = (): typeof CAMP_UPGRADE_COST =>
    upgradeKind() === 'great'
      ? GREAT_CAMP_UPGRADE_COST
      : upgradeKind() === 'residence'
        ? RESIDENCE_UPGRADE_COST
        : CAMP_UPGRADE_COST
  const upgradeLabel = (): string => UPGRADE_LABEL[upgradeKind()]
  /** 升级的条件一行：数字从数值表取，不手写第二遍；建镇多一项木板；住宅只要木石；伐木场 / 采石场升级免费，不摆这一行 */
  const upgradeHint = (): string =>
    upgradeKind() === 'residence'
      ? strings.build.upgradeResidenceHint(upgradeCost().wood ?? 0, upgradeCost().stone ?? 0)
      : upgradeKind() === 'great'
      ? strings.build.upgradeGreatHint(
          EXPERIENCE_MAX,
          upgradeCost().wood ?? 0,
          upgradeCost().stone ?? 0,
          upgradeCost().food ?? 0,
          upgradeCost().plank ?? 0,
        )
      : strings.build.upgradeHint(
          EXPERIENCE_MAX,
          upgradeCost().wood ?? 0,
          upgradeCost().stone ?? 0,
          upgradeCost().food ?? 0,
        )
  /** 伐木场 / 采石场升级免费：没有条件一行，按钮就叫升级名 */
  const upgradeFree = (): boolean => upgradeKind() === 'lumber' || upgradeKind() === 'quarry'
  const upgradeTitle = (): string | undefined => (upgradeFree() ? undefined : upgradeHint())
  const upgradeAria = (): string =>
    upgradeFree() ? upgradeLabel() : `${upgradeLabel()} — ${upgradeHint()}`
  /** 这一格田正在被采：Status 行亮 Gathering，资源项带下降符号 */
  const fieldHarvesting = (): boolean => props.field?.harvesting === true
  /** 建成的生产建筑被暂停 */
  const paused = (): boolean => props.pause?.paused === true
  /** 木 / 石在范围里采完了：卡片状态行改成红色提示 */
  const exhausted = (): string | null => {
    const inventory = props.inventory
    if (inventory === undefined || inventory.exhausted !== true) return null
    return inventory.resource === 'wood' || inventory.resource === 'stone'
      ? strings.harvest.noResource[inventory.resource]
      : null
  }
  /** 按钮读屏名里的建筑名 */
  const buildingName = (): string =>
    props.building === undefined
      ? ''
      : buildingValue(strings.assets.buildings[props.building], props.serial)
  return (
    <div class="home_tile" role="status">
      <div class="home_tile-title">
        <span>{strings.tile.label}</span>
        <span>
          <span class="home_tile-coord">{props.parcel}</span>
          <span class="home_tile-sep">{strings.tile.separator}</span>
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
            <span class="home_tile-value">
              {buildingValue(strings.assets.buildings[building()], props.serial)}
            </span>
          </div>
        )}
      </Show>
      <Show when={props.caravan}>
        {(stage) => (
          <div class="home_tile-row">
            <span class="home_tile-key">{strings.tile.caravan}</span>
            <span class="home_tile-value">{strings.tile.caravanValue[stage()]}</span>
          </div>
        )}
      </Show>
      <Show when={props.field}>
        {(field) => (
          <>
            <div class="home_tile-row">
              <span class="home_tile-key">{strings.tile.crop}</span>
              <span class="home_tile-value">
                {strings.tile.cropValue(
                  strings.tile.cropType[field().crop],
                  strings.assets.crop.name[field().stage],
                )}
              </span>
            </div>
            <Show when={field().stage === 'sown' || field().stage === 'growing'}>
              <div class="home_tile-cropbar" aria-hidden="true">
                <div
                  class="home_tile-cropfill"
                  style={{ width: `${Math.round(field().progress * 100)}%` }}
                />
              </div>
            </Show>
          </>
        )}
      </Show>
      <Show when={props.growth}>
        {(growth) => (
          <>
            <div class="home_tile-row">
              <span class="home_tile-key">{strings.tile.youngTrees}</span>
              <span class="home_tile-value">
                {strings.tile.growthValue(Math.round(growth().progress * 100))}
              </span>
            </div>
            <div class="home_tile-cropbar" aria-hidden="true">
              <div
                class="home_tile-cropfill"
                style={{ width: `${Math.round(growth().progress * 100)}%` }}
              />
            </div>
          </>
        )}
      </Show>
      <Show when={props.inventory}>
        {(inventory) => (
          <>
            {/* 锯木厂 / 熏鱼坊：先看原料仓各条；种植园：先说种的是什么，再看场里存了多少食物 */}
            <For each={inventory().raws ?? []}>
              {(raw) => (
                <div class="home_tile-row">
                  <span class="home_tile-key">{strings.resources.name[raw.kind]}</span>
                  <span class="home_tile-value">
                    {strings.tile.inventoryValue(raw.stored, raw.capacity)}
                  </span>
                </div>
              )}
            </For>
            <Show when={inventory().crop}>
              {(crop) => (
                <div class="home_tile-row home_tile-row-crop">
                  <span class="home_tile-key">{strings.tile.crop}</span>
                  {/* 能选两种以上时换成下拉；没买 Corn 科技就还是一行文字 */}
                  <Show
                    when={
                      (inventory().cropChoices ?? []).length > 1 &&
                      props.onCropChange !== undefined
                    }
                    fallback={
                      <span class="home_tile-value">{strings.tile.cropType[crop()]}</span>
                    }
                  >
                    <CropSelect
                      choices={inventory().cropChoices ?? []}
                      value={crop()}
                      onChange={(next) => props.onCropChange?.(next)}
                    />
                  </Show>
                </div>
              )}
            </Show>
            <div class="home_tile-row">
              {/* 行名就是采出来的资源：Wood / Stone，两块地一眼分得开 */}
              <span class="home_tile-key">{strings.resources.name[inventory().resource]}</span>
              <span
                class="home_tile-value"
                classList={{ 'home_tile-value-full': inventory().full }}
              >
                <Show when={inventory().full}>
                  <span class="home_tile-full" role="img" aria-label={strings.harvest.fullAria}>
                    <IconAlert size={14} />
                  </span>
                </Show>
                {strings.tile.inventoryValue(inventory().stored, inventory().capacity)}
              </span>
            </div>
            {/* 采石坑：按地形被动挖石的效率，比如石头 0.17/h */}
            <Show when={inventory().perHour !== undefined}>
              <div class="home_tile-row">
                <span class="home_tile-key">{strings.tile.rate}</span>
                <span class="home_tile-value">
                  {rateValue(
                    strings.resources.name[inventory().resource],
                    inventory().perHour ?? 0,
                  )}
                </span>
              </div>
            </Show>
          </>
        )}
      </Show>
      {/* 营地 / 仓库的仓储：合计一行，展开看每种资源各多少 */}
      <Show when={props.storage}>
        {(storage) => {
          // 数字走 formatResource:≤1000 只给整数,和资源条一致
          const text = (): string =>
            strings.tile.storageValue(
              formatResource(storage().total),
              formatResource(storage().capacity),
            )
          return (
            <details class="home_tile-storage">
              <summary
                class="home_tile-row home_tile-storage-row"
                aria-label={text()}
              >
                <span class="home_tile-key">{strings.tile.storage}</span>
                <span
                  class="home_tile-value"
                  classList={{ 'home_tile-value-full': storage().total >= storage().capacity }}
                >
                  <Show when={storage().total >= storage().capacity}>
                    <span class="home_tile-full" role="img" aria-label={strings.harvest.fullAria}>
                      <IconAlert size={14} />
                    </span>
                  </Show>
                  {text()}
                </span>
              </summary>
            <div class="home_tile-stock">
              <For each={storage().kinds}>
                {(kind) => (
                  <span
                    class="home_tile-stock-item"
                    aria-label={strings.tile.storageAria(
                      strings.resources.name[kind],
                      formatResource(storage().stock[kind]),
                    )}
                  >
                    <span class="home_tile-stock-icon">
                      <ResourceIcon kind={kind} size={14} />
                    </span>
                    <span class="home_tile-value">{formatResource(storage().stock[kind])}</span>
                  </span>
                )}
              </For>
              </div>
            </details>
          )
        }}
      </Show>
      <Show
        when={
          paused() ||
          exhausted() !== null ||
          props.gathering !== undefined ||
          fieldHarvesting()
        }
      >
        <div class="home_tile-row">
          <span class="home_tile-key">{strings.tile.status}</span>
          <span
            class="home_tile-value"
            classList={{
              'home_tile-warning': !paused() && exhausted() !== null,
              'home_tile-gathering': !paused() && exhausted() === null,
            }}
          >
            {paused() ? strings.tile.paused : (exhausted() ?? strings.tile.gathering)}
          </span>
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
      {/* 有资源才摆这一行：木 / 石 / 矿点为 0 不进来，鱼按 cap > 0（消耗到 0 也在恢复），
          田里的食物按剩余量算（成熟前就是这一茬的产量） */}
      <Show
        when={
          props.resources.wood > 0 ||
          props.resources.stone > 0 ||
          props.resources.clay > 0 ||
          props.resources.iron > 0 ||
          props.resources.fish.cap > 0 ||
          fieldRemaining() > 0
        }
      >
        <div class="home_tile-row home_tile-row-res">
          <span class="home_tile-key">{strings.tile.resources}</span>
          <span class="home_tile-res">
            <Show when={fieldRemaining() > 0}>
              <ResourceItem
                name={strings.resources.name.food}
                value={fieldRemaining()}
                falling={fieldHarvesting()}
                icon={<ResourceIcon kind="food" size={16} />}
              />
            </Show>
            <Show when={props.resources.wood > 0}>
              <ResourceItem
                name={strings.resources.name.wood}
                value={props.resources.wood}
                falling={props.gathering === 'wood'}
                icon={<ResourceIcon kind="wood" size={16} />}
              />
            </Show>
            <Show when={props.resources.stone > 0}>
              <ResourceItem
                name={strings.resources.name.stone}
                value={props.resources.stone}
                falling={props.gathering === 'stone'}
                icon={<ResourceIcon kind="stone" size={16} />}
              />
            </Show>
            {/* 矿点余量跟地表同名（黏土 / 铁矿石）；采矿场产出是金属，下降符号挂 metal */}
            <Show when={props.resources.clay > 0}>
              <ResourceItem
                name={strings.tile.elementName.clay}
                value={props.resources.clay}
                falling={props.gathering === 'clay'}
                icon={<ResourceIcon kind="clay" size={16} />}
              />
            </Show>
            <Show when={props.resources.iron > 0}>
              <ResourceItem
                name={strings.tile.elementName['iron-ore']}
                value={props.resources.iron}
                falling={props.gathering === 'metal'}
                icon={<IconIronOre size={16} />}
              />
            </Show>
            <Show when={props.resources.fish.cap > 0}>
              <ResourceItem
                name={strings.resources.name.fish}
                value={props.resources.fish.current}
                cap={props.resources.fish.cap}
                falling={props.gathering === 'fish'}
                icon={<ResourceIcon kind="fish" size={16} />}
              />
            </Show>
          </span>
        </div>
      </Show>
      <Show when={props.pause}>
        {(pause) => (
          <button
            type="button"
            class="home_tile-pause"
            onClick={() => props.onTogglePause?.()}
            aria-label={strings.tile.pauseAria(
              buildingName(),
              pause().paused ? strings.tile.resume : strings.tile.pause,
            )}
          >
            {pause().paused ? strings.tile.resume : strings.tile.pause}
          </button>
        )}
      </Show>
      <Show when={props.upgrade}>
        {(upgrade) => (
          <>
            <button
              type="button"
              class="home_tile-upgrade"
              disabled={upgrade().block !== null}
              onClick={() => props.onUpgrade?.()}
              title={upgradeTitle()}
              aria-label={upgradeAria()}
            >
              {upgradeLabel()}
            </button>
            <Show when={upgrade().block !== null}>
              <p class="home_tile-upgrade-need">
                {upgradeNeedText(upgrade().block, upgradeKind())}
              </p>
            </Show>
          </>
        )}
      </Show>
      {/* 人排最后：居民 / 工人名单与人物块都在其余项目之后 */}
      <Show when={props.job}>
        {(job) => (
          <div class="home_tile-block">
            <span class="home_tile-key">{strings.tile.workers}</span>
            {/* 工人名字能点：点了高亮那个人、下面展开人物块；缺员补一句红字 */}
            <div class="home_tile-people">
              <For each={props.workers}>
                {(villager) => (
                  <button
                    type="button"
                    class="home_tile-person"
                    classList={{ 'home_tile-person-on': props.focus?.id === villager.id }}
                    aria-label={villager.name}
                    onClick={() => props.onPickVillager(villager.id)}
                  >
                    <VillagerAvatar seed={villager.seed} />
                    <span class="home_tile-person-name">{villager.name}</span>
                  </button>
                )}
              </For>
              <Show when={job().assigned < job().required}>
                <span class="home_tile-value home_tile-warning">
                  {job().assigned === 0
                    ? strings.tile.noWorkers
                    : strings.tile.missingWorkers(job().required - job().assigned)}
                </span>
              </Show>
            </div>
            <Show when={props.commuteHint}>
              <span class="home_tile-value home_tile-warning">{strings.tile.commuteHint}</span>
            </Show>
            <Show when={props.focus}>
              {(person) => (
                <div class="home_villager-panel">
                  <VillagerInfo villager={person()} onSelect={props.onShowTile} />
                </div>
              )}
            </Show>
          </div>
        )}
      </Show>
      <Show when={props.supply}>
        {(supply) => (
          <div class="home_tile-block">
            <div class="home_tile-supply-head">
              <span class="home_tile-key">{strings.tile.supplies}</span>
              <span class="home_tile-value">
                {strings.tile.supplyBonusValue(Math.round((supply().bonus - 1) * 100))}
              </span>
            </div>
            <div class="home_tile-supply-row">
              <For each={HOME_SUPPLY_KINDS}>
                {(kind) => (
                  <span
                    class="home_tile-supply-item"
                    title={strings.tile.resourceItem(
                      strings.resources.name[kind],
                      formatResource(supply()[kind]),
                    )}
                    aria-label={strings.tile.resourceItem(
                      strings.resources.name[kind],
                      formatResource(supply()[kind]),
                    )}
                  >
                    <ResourceIcon kind={kind} size={16} />
                    <span class="home_tile-value">{formatResource(supply()[kind])}</span>
                  </span>
                )}
              </For>
            </div>
          </div>
        )}
      </Show>
      <Show when={props.luxury}>
        {(luxury) => (
          <div class="home_tile-block">
            <div class="home_tile-supply-head">
              <span class="home_tile-key">{strings.tile.luxury}</span>
              <span class="home_tile-value">
                {strings.tile.moodDeltaValue(luxury().moodDelta)}
              </span>
            </div>
            <div class="home_tile-supply-row">
              <For each={HOME_LUXURY_KINDS}>
                {(kind) => (
                  <span
                    class="home_tile-supply-item"
                    title={strings.tile.resourceItem(
                      strings.resources.name[kind],
                      formatResource(luxury()[kind]),
                    )}
                    aria-label={strings.tile.resourceItem(
                      strings.resources.name[kind],
                      formatResource(luxury()[kind]),
                    )}
                  >
                    <ResourceIcon kind={kind} size={16} />
                    <span class="home_tile-value">{formatResource(luxury()[kind])}</span>
                  </span>
                )}
              </For>
            </div>
          </div>
        )}
      </Show>
      <Show when={props.localWarehouseHint}>
        <div class="home_tile-block">
          <span class="home_tile-value home_tile-warning">{strings.tile.localWarehouseHint}</span>
        </div>
      </Show>
      <Show when={props.homeCapacity !== undefined}>
        <div class="home_tile-block">
          <span class="home_tile-key">
            {strings.tile.residentsValue(props.residents.length, props.homeCapacity!)}
          </span>
          <div class="home_tile-people">
            <For each={props.residents}>
              {(villager) => (
                <button
                  type="button"
                  class="home_tile-person"
                  classList={{ 'home_tile-person-on': props.focus?.id === villager.id }}
                  aria-label={villager.name}
                  onClick={() => props.onPickVillager(villager.id)}
                >
                  <VillagerAvatar seed={villager.seed} />
                  <span class="home_tile-person-name">{villager.name}</span>
                </button>
              )}
            </For>
          </div>
          <Show when={props.focus}>
            {(person) => (
              <div class="home_villager-panel">
                <VillagerInfo villager={person()} onSelect={props.onShowTile} />
              </div>
            )}
          </Show>
        </div>
      </Show>
      <Show when={props.guests !== undefined && props.guests.people.length > 0}>
        <div class="home_tile-block">
          <span class="home_tile-key">{strings.guests.title}</span>
          <For each={props.guests!.people}>
            {(guest) => (
              <div class="home_tile-guest">
                <span>{guest.name}</span>
                <span class="home_tile-guest-note">{strings.traits.name[guest.trait]}</span>
              </div>
            )}
          </For>
          <div class="home_tile-guest-note">{props.guests!.note}</div>
          <div class="home_tile-guest-btns">
            <button
              type="button"
              class="home_tile-guest-btn home_tile-guest-btn-accept"
              onClick={() => props.onSettleGuests?.('accept')}
            >
              {strings.guests.accept}
            </button>
            <button
              type="button"
              class="home_tile-guest-btn"
              onClick={() => props.onSettleGuests?.('reject')}
            >
              {strings.guests.reject}
            </button>
          </div>
        </div>
      </Show>
    </div>
  )
}
