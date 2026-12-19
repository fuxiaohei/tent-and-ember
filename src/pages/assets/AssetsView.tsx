/**
 * 素材页：左侧栏按 Terrain / Resources / Buildings / Parts / Fields / Villagers 分组折叠（手风琴，一次展开一组；
 * Parts 里的二级分类同款折叠，一次展开一类），
 * 右侧四宫格按 45° / 135° / 225° / 315° 展示选中的那一件；
 * 第一格右上角的放大按钮可以把它铺满整块四宫格。
 *
 * 侧栏最后一类 Icons 底下按用途分四档（一般 / 资源 / 建筑 / 科技）：点一档右侧整块换成那一档的图标墙，
 * 把 `ui/icons.tsx` 的导出按 `iconCatalog.ts` 的分桶摆出来。
 *
 * 画面全部交给 `assetScene` 的四个展示格，页面只负责：选谁、分组展开、季节、昼夜、建造阶段、四宫格还是单图、每帧喂时间。
 * 页面状态全写在地址栏里（`asset` / `season` / `time` / `stage`，见 `assetQuery.ts`），
 * 刷新 / 分享都能回到同一屏；地址栏点了名的那一件所在的分组会自动展开。
 */
import { For, Show, createEffect, createSignal, onMount, type Component } from 'solid-js'
import {
  CROP_STAGES,
  buildAssetGroups,
  type AssetGroupId,
  type AssetId,
  type AssetSpecimen,
  type AssetStage,
  type BuildingId,
  type CropStage,
  type GroundSpecimen,
  type PartFamily,
  type PartSpecimen,
} from '@src/game/core/hex/specimens'
import { SITE_STAGES } from '@src/game/core/construction'
import { PANEL_AZIMUTHS, createAssetPanel, type AssetPanelHandle } from '@src/game/render/assetScene'
import { strings } from '@src/strings'
import { Dropdown, type DropdownOption } from '@src/ui/Dropdown'
import { BUILDING_MARKS } from '@src/ui/buildMarks'
import {
  ICON_ENTRIES,
  ICON_GROUP_IDS,
  type IconEntry,
  type IconGroupId,
} from '@src/ui/iconCatalog'
import {
  ICONS_ASSET_PREFIX,
  assetSeasonKind,
  assetSeasonSnow,
  buildAssetSearch,
  parseAssetView,
  parseIconGroup,
  type AssetSeason,
  type SmokeMode,
} from '@src/pages/assets/assetQuery'
import { seasonOptions } from '@src/ui/seasonOptions'
import {
  IconArrowLeft,
  IconBasket,
  IconBerry,
  IconChevron,
  IconExpand,
  IconHammer,
  IconMoon,
  IconPause,
  IconPlay,
  IconSeed,
  IconShrink,
  IconSnow,
  IconSprout,
  IconStake,
  IconSun,
  IconTent,
  IconTree,
  IconTriangles,
  type IconProps,
} from '@src/ui/icons'

/** 单帧最多推进的现实毫秒数：切后台回来别让树摆跳一大段 */
const MAX_FRAME_MS = 250

/** 素材页的季节下拉：游戏四季之后多一档「冬雪」（冬季 + 雪盖，只在素材页有） */
function assetSeasonOptions(): readonly DropdownOption<AssetSeason>[] {
  return [
    ...seasonOptions(),
    { value: 'winter-snow', label: strings.season.name['winter-snow'], icon: IconSnow },
  ]
}

/** 侧栏里的分区：四类样张 + 没有样张的 Icons */
type SidebarSection = AssetGroupId | 'icons'

/** 图标墙上一张卡片：24 格图标与 48 格的建筑图标共用，只是尺寸不同 */
interface WallEntry {
  readonly label: string
  /** 悬停给的完整符号名 */
  readonly title: string
  readonly Icon: Component<IconProps>
  readonly size: number
}

/** 24 格图标的显示尺寸；建筑图标是 48 格画的，按原大摆 */
const ICON_PX = 30
const MARK_PX = 56
/** 科技卡图标在 TradeDock 里按 44 原大显示，素材墙跟着原大，不缩 */
const TECH_PX = 44

/** 只收一个参数：可以安全地当 `map` 回调用（`map` 的第二个参数是下标，不是尺寸） */
function iconWallEntry(entry: IconEntry): WallEntry {
  return { label: entry.name, title: `Icon${entry.name}`, Icon: entry.Icon, size: ICON_PX }
}

/** 每档摆什么：Buildings 先摆建造菜单那几张建筑图标，再摆工地阶段图标 */
const WALL: Readonly<Record<IconGroupId, readonly WallEntry[]>> = {
  general: ICON_ENTRIES.general.map(iconWallEntry),
  resources: ICON_ENTRIES.resources.map(iconWallEntry),
  buildings: [
    ...Object.entries(BUILDING_MARKS).map(([id, Icon]) => ({
      label: strings.assets.buildings[id as BuildingId],
      title: strings.assets.buildings[id as BuildingId],
      Icon,
      size: MARK_PX,
    })),
    ...ICON_ENTRIES.buildings.map(iconWallEntry),
  ],
  tech: ICON_ENTRIES.tech.map((entry) => ({ ...iconWallEntry(entry), size: TECH_PX })),
}

export function AssetsView() {
  // 样张是纯数据、确定性的：组件建出来就有一份
  const groups = buildAssetGroups()
  const specimens = groups.flatMap((group) => group.specimens)
  /** 构件的二级分类：类与类的顺序取样张表里的先后，件与件的顺序不动 */
  const partSections: readonly { family: PartFamily; specimens: readonly PartSpecimen[] }[] = (() => {
    const buckets = new Map<PartFamily, PartSpecimen[]>()
    for (const specimen of specimens) {
      if (specimen.kind !== 'part') continue
      const bucket = buckets.get(specimen.family)
      if (bucket === undefined) buckets.set(specimen.family, [specimen])
      else bucket.push(specimen)
    }
    return [...buckets].map(([family, items]) => ({ family, specimens: items }))
  })()
  /** 地址栏里的页面状态：认得出的用，认不出的落回缺省 */
  const initial = parseAssetView(window.location.search)
  /** 地址栏里指定的那一件：认得出就用它，认不出当作没给 */
  const requested = ((): AssetId | null => {
    const raw = initial.asset
    return specimens.some((specimen) => specimen.id === raw) ? (raw as AssetId) : null
  })()
  const initialId = requested ?? specimens[0]!.id
  const initialSpecimen = specimens.find((specimen) => specimen.id === initialId)!
  const [selected, setSelected] = createSignal<AssetId>(initialId)
  /** 构件里展开的二级分类：手风琴式，一次展开一类 —— 先开当前件那一类 */
  const [openFamily, setOpenFamily] = createSignal<PartFamily | null>(
    initialSpecimen.kind === 'part' ? initialSpecimen.family : 'tents',
  )
  /** 地址栏里点名的那一档图标：有心就落在图标墙上 */
  const initialIconGroup = parseIconGroup(initial.asset)
  /**
   * 各分组的展开状态：默认全部收起（点分类名才展开）——
   * 以后分类多了，侧栏也不会一屏全是条目；当前在看哪一件由页头那行说明交代。
   * 例外：地址栏点了名的那一件，把它所在的分组展开，不然侧栏里看不见它。
   */
  const [open, setOpen] = createSignal<Record<SidebarSection, boolean>>({
    ...(Object.fromEntries(
      groups.map((group) => [
        group.id,
        requested !== null && group.specimens.some((specimen) => specimen.id === requested),
      ]),
    ) as Record<AssetGroupId, boolean>),
    icons: initialIconGroup !== null,
  })
  /** 季节：树冠与地面按当季重建；「冬雪」额外带雪盖 */
  const [season, setSeason] = createSignal<AssetSeason>(initial.season)
  /** 白天 / 夜晚：夜里底色压暗，火堆的光才看得出来 */
  const [night, setNight] = createSignal(initial.time === 'night')
  /** 建造阶段与施工动画：只对建筑样张有意义 */
  const [stage, setStage] = createSignal<AssetStage>(initial.stage)
  /** 这一茬：播种 / 成长 / 结果 / 收获完；只对田地样张有意义 */
  const [crop, setCrop] = createSignal<CropStage>(initial.crop)
  /** 烟的播 / 停；只对有烟的样张有意义（如熏鱼坊的烧鱼堆） */
  const [smoke, setSmoke] = createSignal<SmokeMode>(initial.smoke)
  /** 幼林 / 成林：只对树林样张有意义 */
  const [young, setYoung] = createSignal(initial.young)
  /** Icons 里选中的那一档：`null` = 右侧还在看样张 */
  const [iconGroup, setIconGroup] = createSignal<IconGroupId | null>(initialIconGroup)
  /** 当前样张是不是树林：幼林 / 成林开关只对它出现 */
  const isForest = (): boolean => {
    const specimen = current()
    return specimen.kind === 'ground' && specimen.trees.length > 0
  }
  /** 当前样张是不是有烟的样张：烟的播 / 停开关只对它出现（熏鱼坊的烧鱼堆、烟柱） */
  const smokes = (): boolean => {
    const specimen = current()
    return (specimen.kind === 'building' || specimen.kind === 'part') && specimen.smoke === true
  }
  /** 第一格是否铺满整块四宫格 */
  const [zoomed, setZoomed] = createSignal(false)
  const [failed, setFailed] = createSignal(false)
  /** 当前样张在一格里画了多少三角形（四格一样，只取第一格报的数） */
  const [triangles, setTriangles] = createSignal<number | null>(null)

  /** 每个建造阶段与动画档一个图标 */
  const STAGE_ICONS: Record<AssetStage, Component<IconProps>> = {
    foundation: IconStake,
    construction: IconHammer,
    finished: IconTent,
    animation: IconPlay,
  }

  /** 当前样张展示哪几档：没登记阶段档的建筑三档全出；有施工动画的末尾接一档动画 */
  const stageList = (): readonly AssetStage[] => {
    const specimen = current()
    if (specimen.kind !== 'building') return SITE_STAGES
    const stages: readonly AssetStage[] = specimen.stages ?? SITE_STAGES
    return specimen.animation === undefined ? stages : [...stages, 'animation']
  }

  /** 阶段按钮的提示：动画档点名这一座的施工动画 */
  const stageName = (value: AssetStage): string => {
    if (value === 'animation') {
      const specimen = current()
      const animation = specimen.kind === 'building' ? specimen.animation : undefined
      if (animation !== undefined) return strings.assets.builds[animation]
    }
    return strings.assets.stage.name[value]
  }

  /** 田地的四茬各一个图标 */
  const CROP_ICONS: Record<CropStage, Component<IconProps>> = {
    sown: IconSeed,
    growing: IconSprout,
    ripe: IconBerry,
    harvested: IconBasket,
  }

  const panels: (HTMLDivElement | undefined)[] = []
  const handles: (AssetPanelHandle | null)[] = []

  const current = (): AssetSpecimen => specimens.find((specimen) => specimen.id === selected())!

  const nameOf = (specimen: AssetSpecimen): string => {
    if (specimen.kind === 'building') return strings.assets.buildings[specimen.id]
    if (specimen.kind === 'terrain') return strings.assets.terrain[specimen.id]
    if (specimen.kind === 'part') return strings.assets.parts[specimen.id]
    if (specimen.kind === 'field') return strings.assets.fields[specimen.id]
    if (specimen.kind === 'villager' || specimen.kind === 'caravan' || specimen.kind === 'sheep') {
      return strings.assets.villagers[specimen.id]
    }
    return strings.tile.elementName[specimen.id]
  }

  /** 地面样张的数量：树林数树，石滩数石头 */
  const countOf = (specimen: GroundSpecimen): string => {
    if (specimen.deposits.length > 0) return strings.assets.deposits(specimen.deposits.length)
    return specimen.trees.length > 0
      ? strings.assets.trees(specimen.trees.length)
      : strings.assets.stones(specimen.rocks.length)
  }

  /** 侧栏副行与页头说明：地面标「地形 · 数量」，建筑标脚下地形，村民标人数 */
  const metaOf = (specimen: AssetSpecimen): string => {
    if (specimen.kind === 'caravan') {
      return specimen.setup === 'camp' ? strings.assets.caravanCampCrew : strings.assets.caravanCrew
    }
    if (specimen.kind === 'sheep') return strings.assets.sheepFleece[specimen.wool]
    if (specimen.kind === 'villager') return strings.assets.villagerCrowd(specimen.seeds.length)
    return specimen.kind === 'ground'
      ? `${strings.tile.terrainName[specimen.terrain]} · ${countOf(specimen)}`
      : strings.tile.terrainName[specimen.terrain]
  }

  /** 图标总数：Icons 分组头的读屏名用 */
  const iconTotal = (): number => ICON_GROUP_IDS.reduce((sum, group) => sum + WALL[group].length, 0)

  const noteOf = (): string => {
    const group = iconGroup()
    if (group !== null) {
      return strings.assets.note(
        strings.assets.iconSection(strings.assets.iconGroups[group]),
        strings.assets.iconCount(WALL[group].length),
      )
    }
    const specimen = current()
    return strings.assets.note(nameOf(specimen), metaOf(specimen))
  }

  /** 侧栏点了一件：收起图标墙，四个格子换成它 */
  const pick = (id: AssetId): void => {
    setIconGroup(null)
    setSelected(id)
  }

  /** 侧栏一条样张：建筑带图标；构件里外层再按二级分类分段 */
  const specimenItem = (specimen: AssetSpecimen) => {
    const Mark = specimen.kind === 'building' ? BUILDING_MARKS[specimen.id] : null
    return (
      <button
        type="button"
        class="assets_item"
        classList={{
          'assets_item-active': specimen.id === selected(),
        }}
        aria-pressed={specimen.id === selected() ? 'true' : 'false'}
        onClick={() => pick(specimen.id)}
      >
        <span class="assets_item-name">
          {Mark === null ? null : <Mark size={22} />}
          {nameOf(specimen)}
        </span>
        <span class="assets_item-meta">{metaOf(specimen)}</span>
      </button>
    )
  }

  /**
   * 手风琴式折叠：展开一组就自动收起其余组。
   * Icons 那一组没有样张：展开就落到一档图标上（已经选过就留在那一档），收起回样张。
   */
  const toggleGroup = (id: SidebarSection): void => {
    const expanded = !open()[id]
    setOpen(() => {
      const next = {} as Record<SidebarSection, boolean>
      for (const group of groups) next[group.id] = group.id === id && expanded
      next.icons = id === 'icons' && expanded
      return next
    })
    setIconGroup(id === 'icons' && expanded ? (iconGroup() ?? ICON_GROUP_IDS[0]!) : null)
  }

  /** 二级分类同款手风琴：点开一类就收起其余类，点开着的那下就是收起 */
  const toggleFamily = (family: PartFamily): void => {
    setOpenFamily((value) => (value === family ? null : family))
  }

  onMount(() => {
    let disposed = false
    let raf = 0
    let last = performance.now()

    // 四个格子各建一个渲染器（独立卡片，放大时其余三格直接藏起来）
    void Promise.allSettled(
      PANEL_AZIMUTHS.map((azimuth, index) =>
        createAssetPanel(panels[index]!, {
          azimuth,
          onTrianglesChange: index === 0 ? setTriangles : undefined,
        }),
      ),
    ).then((results) => {
      const created = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      )
      // 渲染器初始化完成前就离开了页面：直接回收
      if (disposed) {
        for (const handle of created) handle.dispose()
        return
      }
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      )
      if (rejected.length > 0) {
        console.error('failed to create asset panels', rejected.map((result) => result.reason))
        for (const handle of created) handle.dispose()
        setFailed(true)
        return
      }
      created.forEach((handle, index) => {
        handles[index] = handle
        handle.setSpecimen(current())
        handle.setSeason(assetSeasonKind(season()), assetSeasonSnow(season()))
        handle.setStage(stage())
        handle.setCropStage(crop())
        handle.setYoung(young())
        // 昼夜也得补一次：那几个 createEffect 在渲染器建好之前就都跑过了
        handle.setNight(night())
      })
      const tick = (now: number): void => {
        raf = requestAnimationFrame(tick)
        const elapsed = Math.min(now - last, MAX_FRAME_MS) / 1000
        last = now
        // 单图模式只推进露出来的那一格；图标墙盖住四宫格时四格都不用画
        const visible = iconGroup() !== null ? 0 : zoomed() ? 1 : handles.length
        for (let index = 0; index < visible; index++) handles[index]?.advance(elapsed)
      }
      raf = requestAnimationFrame(tick)
    })
      .catch((error: unknown) => {
        if (disposed) return
        console.error('failed to set up asset panels', error)
        setFailed(true)
      })

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      for (const handle of handles) handle?.dispose()
    }
  })

  // 页面状态写回地址栏：用 replaceState，点十次也只留一条历史记录
  createEffect(() => {
    const search = buildAssetSearch({
      asset: iconGroup() === null ? selected() : `${ICONS_ASSET_PREFIX}${iconGroup()}`,
      season: season(),
      time: night() ? 'night' : 'day',
      stage: stage(),
      crop: crop(),
      smoke: smoke(),
      young: young(),
    })
    if (window.location.search.slice(1) === search) return
    const url = new URL(window.location.href)
    url.search = search
    window.history.replaceState(null, '', url)
  })

  // 换样张：四个格子一起换（各自保留自己的方位角）
  createEffect(() => {
    const specimen = current()
    for (const handle of handles) handle?.setSpecimen(specimen)
  })

  // 手里的阶段这一件不支持（比如大营没有地基）：落回这一件的第一档
  createEffect(() => {
    const list = stageList()
    if (!list.includes(stage())) setStage(list[0]!)
  })

  // 季节：四个格子一起换（地面与树色重建）
  createEffect(() => {
    const value = season()
    for (const handle of handles) {
      handle?.setSeason(assetSeasonKind(value), assetSeasonSnow(value))
    }
  })

  // 昼夜：四个格子一起切（底色、色偏与火光一起换）
  createEffect(() => {
    const isNight = night()
    for (const handle of handles) handle?.setNight(isNight)
  })

  // 建造阶段：四个格子一起换（只有建筑样张吃这个）
  createEffect(() => {
    const value = stage()
    for (const handle of handles) handle?.setStage(value)
  })

  // 这一茬：四个格子一起换（只有田地样张吃这个）
  createEffect(() => {
    const value = crop()
    for (const handle of handles) handle?.setCropStage(value)
  })

  // 幼林 / 成林：四个格子一起换（只有树林样张吃这个）
  createEffect(() => {
    const value = young()
    for (const handle of handles) handle?.setYoung(value)
  })

  // 烟的播 / 停：四个格子一起换（只有有烟的样张吃这个）
  createEffect(() => {
    const playing = smoke() === 'play'
    for (const handle of handles) handle?.setSmokePlaying(playing)
  })

  return (
    <main class="assets" aria-label={strings.assets.label}>
      <header class="assets_header">
        <a
          class="assets_back"
          href="/"
          aria-label={strings.assets.back}
          title={strings.assets.back}
        >
          <IconArrowLeft size={16} />
        </a>
        <h1 class="assets_title">{strings.assets.title}</h1>
        <p class="assets_note">{noteOf()}</p>
        {/* 图标墙没有季节 / 阶段 / 用量可调，工具整条收起来 */}
        <Show when={iconGroup() === null}>
          <div class="assets_tools">
            <Dropdown
              options={assetSeasonOptions()}
              value={season()}
              label={strings.season.label}
              onChange={setSeason}
            />
            <button
              type="button"
              class="assets_theme"
              title={night() ? strings.assets.toDay : strings.assets.toNight}
              aria-label={night() ? strings.assets.toDay : strings.assets.toNight}
              aria-pressed={night()}
              onClick={() => setNight((value) => !value)}
            >
              {night() ? <IconSun size={16} /> : <IconMoon size={16} />}
            </button>
            {/* 建造阶段：地基 / 建造中 / 建成；只对建筑样张出现，只有一档的（商队出现点）不给开关 */}
            <Show when={current().kind === 'building' && stageList().length > 1}>
              <div class="assets_stage" role="group" aria-label={strings.assets.stage.label}>
                <For each={stageList()}>
                  {(value) => {
                    const Icon = STAGE_ICONS[value]
                    return (
                      <button
                        type="button"
                        class="assets_stage-button"
                        classList={{ 'assets_stage-button-on': stage() === value }}
                        title={stageName(value)}
                        aria-label={stageName(value)}
                        aria-pressed={stage() === value ? 'true' : 'false'}
                        onClick={() => setStage(value)}
                      >
                        <Icon size={16} />
                      </button>
                    )
                  }}
                </For>
              </div>
            </Show>
            {/* 幼林 / 成林：只对树林样张出现，按钮提示接下来的动作 */}
            <Show when={isForest()}>
              <button
                type="button"
                class="assets_theme"
                title={young() ? strings.assets.toGrownForest : strings.assets.toSaplings}
                aria-label={young() ? strings.assets.toGrownForest : strings.assets.toSaplings}
                aria-pressed={young()}
                onClick={() => setYoung((value) => !value)}
              >
                {young() ? <IconTree size={16} /> : <IconSprout size={16} />}
              </button>
            </Show>
            {/* 烟的播 / 停：只对有烟的建筑样张出现（如熏鱼坊的烧鱼堆） */}
            <Show when={smokes()}>
              <button
                type="button"
                class="assets_theme"
                title={smoke() === 'play' ? strings.assets.smokeStop : strings.assets.smokePlay}
                aria-label={smoke() === 'play' ? strings.assets.smokeStop : strings.assets.smokePlay}
                aria-pressed={smoke() === 'play'}
                onClick={() => setSmoke((value) => (value === 'play' ? 'stop' : 'play'))}
              >
                {smoke() === 'play' ? <IconPause size={16} /> : <IconPlay size={16} />}
              </button>
            </Show>
            {/* 田地四茬：播种 / 成长 / 结果 / 收获完；只对田地样张出现 */}
            <Show when={current().kind === 'field'}>
              <div class="assets_stage" role="group" aria-label={strings.assets.crop.label}>
                <For each={CROP_STAGES}>
                  {(value) => {
                    const Icon = CROP_ICONS[value]
                    return (
                      <button
                        type="button"
                        class="assets_stage-button"
                        classList={{ 'assets_stage-button-on': crop() === value }}
                        title={strings.assets.crop.name[value]}
                        aria-label={strings.assets.crop.name[value]}
                        aria-pressed={crop() === value ? 'true' : 'false'}
                        onClick={() => setCrop(value)}
                      >
                        <Icon size={16} />
                      </button>
                    )
                  }}
                </For>
              </div>
            </Show>
            {/* 素材用量：原始整数，不做 K/M/B 进位 */}
            <span
              class="assets_stat"
              role="img"
              title={strings.assets.triangles}
              aria-label={
                triangles() === null
                  ? strings.assets.triangles
                  : strings.assets.trianglesValue(triangles()!)
              }
            >
              <IconTriangles size={16} />
              <span class="assets_stat-value">
                {triangles() === null ? '--' : triangles()!.toLocaleString('en-US')}
              </span>
            </span>
          </div>
        </Show>
      </header>

      <div class="assets_body">
        <nav class="assets_sidebar" aria-label={strings.assets.gallery}>
          <For each={groups}>
            {(group) => (
              <section class="assets_group">
                <h2 class="assets_group-title-wrap">
                  <button
                    type="button"
                    class="assets_group-title"
                    classList={{ 'assets_group-title-closed': !open()[group.id] }}
                    aria-expanded={open()[group.id]}
                    aria-label={strings.assets.group(
                      strings.assets.groups[group.id],
                      group.specimens.length,
                    )}
                    onClick={() => toggleGroup(group.id)}
                  >
                    <IconChevron size={14} />
                    <span>{strings.assets.groups[group.id]}</span>
                  </button>
                </h2>
                <Show when={open()[group.id]}>
                  <div class="assets_group-items">
                    {/* 构件按二级分类分段，其余组是一张平表 */}
                    <Show
                      when={group.id === 'parts'}
                      fallback={
                        <For each={group.specimens}>
                          {(specimen) => specimenItem(specimen)}
                        </For>
                      }
                    >
                      <For each={partSections}>
                        {(section) => (
                          <>
                            <h3 class="assets_group-sub-wrap">
                              <button
                                type="button"
                                class="assets_group-sub"
                                classList={{
                                  'assets_group-sub-closed': openFamily() !== section.family,
                                }}
                                aria-expanded={openFamily() === section.family}
                                aria-label={strings.assets.group(
                                  strings.assets.partFamilies[section.family],
                                  section.specimens.length,
                                )}
                                onClick={() => toggleFamily(section.family)}
                              >
                                <IconChevron size={12} />
                                <span>{strings.assets.partFamilies[section.family]}</span>
                              </button>
                            </h3>
                            <Show when={openFamily() === section.family}>
                              <For each={section.specimens}>
                                {(specimen) => specimenItem(specimen)}
                              </For>
                            </Show>
                          </>
                        )}
                      </For>
                    </Show>
                  </div>
                </Show>
              </section>
            )}
          </For>
          {/* Icons：没有样张，展开后按用途列四档，点一档右侧换成那一档的图标墙 */}
          <section class="assets_group">
            <h2 class="assets_group-title-wrap">
              <button
                type="button"
                class="assets_group-title"
                classList={{ 'assets_group-title-closed': !open().icons }}
                aria-expanded={open().icons}
                aria-label={strings.assets.group(strings.assets.icons, iconTotal())}
                onClick={() => toggleGroup('icons')}
              >
                <IconChevron size={14} />
                <span>{strings.assets.icons}</span>
              </button>
            </h2>
            <Show when={open().icons}>
              <div class="assets_group-items">
                <For each={ICON_GROUP_IDS}>
                  {(group) => (
                    <button
                      type="button"
                      class="assets_item"
                      classList={{ 'assets_item-active': iconGroup() === group }}
                      aria-pressed={iconGroup() === group ? 'true' : 'false'}
                      onClick={() => setIconGroup(group)}
                    >
                      <span class="assets_item-name">{strings.assets.iconGroups[group]}</span>
                      <span class="assets_item-meta">
                        {strings.assets.iconCount(WALL[group].length)}
                      </span>
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </section>
          <Show when={iconGroup() === null}>
            <p class="assets_hint">{strings.assets.views}</p>
          </Show>
        </nav>

        <div
          class="assets_gallery"
          classList={{
            'assets_gallery-single': zoomed(),
            'assets_gallery-hidden': iconGroup() !== null,
          }}
        >
          <For each={PANEL_AZIMUTHS.map((_, index) => index)}>
            {(slot) => (
              <div class="assets_panel" ref={panels[slot]}>
                <Show when={slot === 0}>
                  <button
                    type="button"
                    class="assets_zoom"
                    title={zoomed() ? strings.assets.restore : strings.assets.zoom}
                    aria-label={zoomed() ? strings.assets.restore : strings.assets.zoom}
                    aria-pressed={zoomed() ? 'true' : 'false'}
                    onClick={() => setZoomed((value) => !value)}
                  >
                    {zoomed() ? <IconShrink size={16} /> : <IconExpand size={16} />}
                  </button>
                </Show>
              </div>
            )}
          </For>
        </div>

        {/* 图标墙：名字是导出名去掉 Icon 前缀，悬停给出完整符号名 */}
        <Show when={iconGroup() !== null}>
          <ul class="assets_icons" aria-label={strings.assets.iconGroups[iconGroup()!]}>
            <For each={WALL[iconGroup()!]}>
              {(entry) => {
                const Icon = entry.Icon
                return (
                  <li class="assets_icon" title={entry.title === entry.label ? undefined : entry.title}>
                    <Icon size={entry.size} />
                    <span class="assets_icon-name">{entry.label}</span>
                  </li>
                )
              }}
            </For>
          </ul>
        </Show>
      </div>

      <Show when={failed()}>
        <p class="assets_message">{strings.render.unsupported}</p>
      </Show>
    </main>
  )
}
