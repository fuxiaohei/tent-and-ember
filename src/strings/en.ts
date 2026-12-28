/**
 * 英文字典：全部用户可见文案（含 tooltip / aria-label），也是 `Strings` 类型的来源。
 *
 * i18n 约定：
 * - 文案只住在字典里，组件一律 import { strings }，不写字面量；
 * - 带插值的文案是函数；其他语种在 zh-CN.ts 这样的字典里逐键对应，在 index.ts 按语种取；
 * - 与语种无关的读数（时钟 / 缩放 / 进位）在 format.ts，各份字典直接引用。
 */
import { GAME_SECONDS_PER_REAL_SECOND } from '@src/game/core/balance'
import type { Terrain } from '@src/game/core/hex/terrain'
import type { GroundElement } from '@src/game/core/hex/tiles'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import {
  clockValue,
  countValue,
  fpsValue,
  inventoryValue,
  speedValue,
  triangleValue,
  zoomValue,
} from '@src/strings/format'

export const en = {
  /** 左下角工具栏 */
  toolbar: {
    /** 整条工具条的读屏名 */
    label: 'View controls',
    pan: 'Pan',
    rotate: 'Rotate',
    reset: 'Reset view',
    /** 缩放读数的 tooltip / 读屏名前缀 */
    zoom: 'Zoom',
    /** 缩放范围的 tooltip，如 "Zoom (scroll, 0.5×–3.0×)" */
    zoomHint: (min: number, max: number) => `Zoom (scroll, ${zoomValue(min)}–${zoomValue(max)})`,
    /** 缩放读数，如 "1.0×" */
    zoomValue,
    /** 拍照：场景画进 PNG 下载 */
    photo: 'Save photo',
    /** 扩大一档：雾散开露出下一圈 */
    expand: 'Expand',
    /** 存不下 PNG 时的提示 */
    photoFailed: 'Save failed',
  },

  /** FPS 卡 */
  debug: {
    /** 整条的读屏名 */
    label: 'Debug stats',
    fps: 'FPS',
    triangles: 'Triangles',
    drawcall: 'Draw calls',
    /** FPS 读数，如 "60"；统计未就绪时是 "--" */
    fpsValue,
    /** 三角形读数：K / M / B 保留一位小数，如 "98.1K"；未就绪 "--" */
    triangleValue,
    /** 计数读数，如 "1,234"；统计未就绪时是 "--" */
    countValue,
  },

  /** 季节下拉 */
  season: {
    /** 整条的读屏名 */
    label: 'Season',
    /** 四季名：键要覆盖所有 SeasonKind，漏一个类型检查就报错 */
    name: {
      spring: 'Spring',
      summer: 'Summer',
      autumn: 'Autumn',
      winter: 'Winter',
    } satisfies Record<SeasonKind, string>,
  },

  /** 天气下拉 */
  weather: {
    /** 整条的读屏名 */
    label: 'Weather',
    /** 天气读值：键要覆盖所有 Weather 取值，漏一个类型检查就报错 */
    name: {
      sunny: 'Sunny',
      cloudy: 'Cloudy',
      rain: 'Rain',
      snow: 'Snow',
    } satisfies Record<Weather, string>,
  },

  /** 时间控制：地图名字 + 时钟 + 日历 + 暂停 / 倍率 */
  timeline: {
    /** 整段的读屏名 */
    label: 'Time controls',
    /** 地图名字 tooltip */
    mapName: 'Map name',
    /** 地图名字的读屏名，如 "Map name Willowbrook" */
    mapNameAria: (value: string) => `Map name ${value}`,
    /** 时钟 tooltip：把时间尺度写进去，分钟数取自 core 的速率常量 */
    clock: `Game time — 1 s = ${GAME_SECONDS_PER_REAL_SECOND / 60} min`,
    /** 时钟的读屏名，如 "Game time 11:10" */
    clockAria: (value: string) => `Game time ${value}`,
    /** 时钟读数，如 "11:10"；时与分都补零到两位 */
    clockValue,
    /** 日历 tooltip */
    calendar: 'Calendar',
    /** 日历的读屏名，如 "Calendar Spring D1/5 · Y1" */
    calendarAria: (value: string) => `Calendar ${value}`,
    /** 日历读数，如 "Spring D1/5 · Y1" */
    calendarValue: (season: string, day: number, daysPerSeason: number, year: number) =>
      `${season} D${day}/${daysPerSeason} · Y${year}`,
    /** 暂停 / 继续 */
    pause: 'Pause',
    resume: 'Resume',
    /** 倍率读数，如 "2×" */
    speedValue,
    /** 倍率按钮的读屏名 / tooltip，如 "Speed 2×" */
    speed: (value: number) => `Speed ${speedValue(value)}`,
  },

  /** 库存卡标题与资源名 */
  resources: {
    title: 'Stock',
    name: {
      wood: 'Wood',
      stone: 'Stone',
      fish: 'Fish',
      plank: 'Plank',
      cloth: 'Cloth',
      coin: 'Coin',
      clay: 'Clay',
      iron: 'Iron',
    },
  },

  /** 村民卡汇总、人物 modal */
  villagers: {
    /** 整条的读屏名 */
    label: 'Villagers',
    /** 汇总一行，如 "4 villagers · 2 working · 2 idle" */
    summary: (total: number, working: number, idle: number) =>
      `${total} villagers · ${working} working · ${idle} idle`,
    columns: {
      name: 'Name',
      home: 'Home',
      status: 'Status',
      carry: 'Carry',
      actions: 'Actions',
    },
    homeName: 'Basecamp',
    /** 工作区的段标题 */
    workTitle: 'Work',
    /** 搜索框占位与读屏名 */
    search: 'Search villagers…',
    /** 筛选：全部 */
    filterAll: 'All',
    /** 排序 */
    sortName: 'By name',
    sortStatus: 'By status',
    /** 搜索 / 筛选没结果 */
    noMatch: 'No matching villagers',
    /** 卡片上的短状态：跟着状态点走 */
    statusShort: {
      work: 'Working',
      move: 'On the way',
      idle: 'Idle',
      rest: 'Resting',
    },
    /** 状态：在某格干某工作，如 "Fishing at 12,5" */
    statusWorking: (work: string, at: string) => `${work} at ${at}`,
    /** 状态：有工种但没格可采，挂着等 */
    statusWaiting: (work: string) => `${work} · waiting`,
    statusHaul: 'Hauling home',
    statusCommute: 'Walking to work',
    statusWandering: 'Wandering',
    statusResting: 'Resting',
    /** 随身货，如 "12/20" */
    carry: (value: number, cap: number) => `${value}/${cap}`,
    /** 两条心情因子的图标文案：齐 = 吃饱 / 烤火，缺 = 挨饿 / 受冻 */
    needs: {
      fed: 'Fed',
      hungry: 'Hungry',
      warm: 'Warm by the fire',
      cold: 'Cold',
    },
    /** 坐标，如 "12,5" */
    at: (col: number, row: number) => `${col},${row}`,
    /** 召回：人回住所闲逛，格上的进度留着 */
    recall: 'Recall',
    close: 'Close',
    /** 派不出去的提示 */
    noWork: (work: string) => `No spots nearby for ${work}`,
  },

  /** 建筑：五种可建的名字 */
  buildings: {
    home: 'Residence',
    warehouse: 'Warehouse',
    'wood-camp': 'Lumber camp',
    'stone-camp': 'Quarry',
    fishery: 'Fishery',
  },

  /** 目标清单与升营 */
  goals: {
    title: 'Goals',
    wood: 'Stock enough wood',
    stone: 'Stock enough stone',
    needs: 'Fed and warm',
    crew: 'Two on the job',
    promote: 'Promote camp',
    banner: 'Camp promoted! A new window opens — Era II',
  },

  /** 工作名：跟采集资源一一对应 */
  works: {
    name: {
      wood: 'Woodcutting',
      stone: 'Quarrying',
      fish: 'Fishing',
    },
  },

  /** 地块信息卡：坐标 + 地形 / 地面元素 / 资源读数 */
  tile: {
    /** 建造按钮 / 建筑行 */
    build: 'Build',
    range: 'Gather range',
    rangeTiles: (n: number) => `${n} tiles`,
    built: 'Built',
    buildFailed: 'Cannot build here: the tile is taken or materials are short',
    progress: (percent: number) => `${percent}%`,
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
    /** 冬天冻住的湖面：地形值下面补一行淡蓝提示 */
    frozen: 'Frozen',
    /** 地面元素：密林 / 疏林 / 多石 / 少石 */
    element: 'Element',
    elementName: {
      'dense-forest': 'Dense forest',
      'sparse-forest': 'Sparse forest',
      'many-stones': 'Many stones',
      'few-stones': 'Few stones',
      clay: 'Clay',
      'iron-ore': 'Iron ore',
    } satisfies Record<GroundElement, string>,
    /** 资源行的键名：地上未采的读数（镇上存量在库存卡） */
    resources: 'Ground',
    /** 一项资源的 tooltip / 读屏名，如 "Wood 210" */
    resourceItem: (name: string, value: string) => `${name} ${value}`,
    /** 库存读值，如 "12/100" */
    inventoryValue,
    /** 镜头挪到这一格的按钮 */
    center: 'Center here',
  },

  /** 设置面板 */
  settings: {
    /** 设置入口按钮的 tooltip / 读屏名 */
    label: 'Settings',
    title: 'Settings',
    showFps: 'Show FPS',
    dayNight: 'Day/night cycle',
    /** 地形素材：关 = 地表回平色填色 */
    terrainSurface: 'Ground surface',
    /** 贴边滚屏：指针贴近画布四边时镜头自动平移 */
    edgePan: 'Edge scroll',
  },

  /** 语种下拉 */
  lang: {
    /** 整条的读屏名 */
    label: 'Language',
  },

  /** 渲染器起不来时的兜底提示 */
  render: {
    unsupported: 'WebGPU is not supported in this browser — cannot render the scene',
  },
}

export type Strings = typeof en
