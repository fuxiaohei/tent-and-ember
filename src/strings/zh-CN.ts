/**
 * 简体中文字典：键与函数参数同 `en.ts` 一一对应（`satisfies Strings` 守着），漏一条类型检查就报。
 *
 * 口径：全角标点；句子里的数字 / 英文前后留一个空格，读数与单位贴着写（`第2/5天`）；地名不翻。
 */
import { GAME_SECONDS_PER_REAL_SECOND } from '@src/game/core/balance'
import type { Strings } from '@src/strings/en'
import {
  clockValue,
  countValue,
  fpsValue,
  inventoryValue,
  speedValue,
  triangleValue,
  zoomValue,
} from '@src/strings/format'

export const zhCN = {
  /** 左下角工具栏 */
  toolbar: {
    label: '视角控制',
    pan: '平移',
    rotate: '旋转',
    reset: '复位视角',
    zoom: '缩放',
    zoomHint: (min: number, max: number) => `缩放（滚轮，${zoomValue(min)}–${zoomValue(max)}）`,
    zoomValue,
    photo: '保存照片',
    expand: '扩大地图',
    photoFailed: '保存失败',
  },

  /** FPS 卡 */
  debug: {
    label: '调试统计',
    fps: 'FPS',
    triangles: '三角形',
    drawcall: '绘制调用',
    fpsValue,
    triangleValue,
    countValue,
  },

  /** 季节下拉 */
  season: {
    label: '季节',
    name: { spring: '春', summer: '夏', autumn: '秋', winter: '冬' },
  },

  /** 天气下拉 */
  weather: {
    label: '天气',
    name: { sunny: '晴', cloudy: '多云', rain: '雨', snow: '雪' },
  },

  /** 时间控制：地图名字 + 时钟 + 日历 + 暂停 / 倍率 */
  timeline: {
    label: '时间控制',
    mapName: '地图名',
    mapNameAria: (value: string) => `地图名 ${value}`,
    clock: `游戏时间 —— 1 秒 = ${GAME_SECONDS_PER_REAL_SECOND / 60} 分钟`,
    clockAria: (value: string) => `游戏时间 ${value}`,
    clockValue,
    calendar: '日历',
    calendarAria: (value: string) => `日历 ${value}`,
    /** 如 "冬 第2/5天 · 第20年" */
    calendarValue: (season: string, day: number, daysPerSeason: number, year: number) =>
      `${season} 第${day}/${daysPerSeason}天 · 第${year}年`,
    pause: '暂停',
    resume: '继续',
    speedValue,
    speed: (value: number) => `速度 ${speedValue(value)}`,
  },

  /** 资源名：木头 / 石头 / 鱼 */
  /** 库存卡标题与资源名 */
  resources: {
    title: '库存',
    name: {
      wood: '木头',
      stone: '石头',
      fish: '鱼',
      plank: '木板',
      cloth: '布',
      coin: '金币',
      clay: '黏土',
      iron: '铁',
    },
  },

  /** 村民卡汇总、人物 modal */
  villagers: {
    label: '村民',
    /** 汇总一行，如 "村民 4 · 工作 2 · 闲 2" */
    summary: (total: number, working: number, idle: number) =>
      `村民 ${total} · 工作 ${working} · 闲 ${idle}`,
    columns: {
      name: '名字',
      home: '住处',
      status: '状态',
      carry: '随身',
      actions: '操作',
    },
    homeName: '营地',
    /** 工作区的段标题 */
    workTitle: '工作',
    /** 搜索框占位与读屏名 */
    search: '搜索村民…',
    /** 筛选：全部 */
    filterAll: '全部',
    /** 排序 */
    sortName: '按名称',
    sortStatus: '按状态',
    /** 搜索 / 筛选没结果 */
    noMatch: '没有匹配的村民',
    /** 卡片上的短状态：跟着状态点走 */
    statusShort: {
      work: '工作中',
      move: '路上',
      idle: '空闲中',
      rest: '休息中',
    },
    /** 状态：在某格干某工作，如 "伐木中 · 12,5" */
    statusWorking: (work: string, at: string) => `${work}中 · ${at}`,
    /** 状态：有工种但没格可采，挂着等 */
    statusWaiting: (work: string) => `${work}中 · 等活`,
    statusHaul: '搬回营地',
    statusCommute: '上工路上',
    statusWandering: '闲逛中',
    statusResting: '休息中',
    /** 随身货，如 "12/20" */
    carry: (value: number, cap: number) => `${value}/${cap}`,
    /** 两条心情因子的图标文案：齐 = 吃饱 / 烤火，缺 = 挨饿 / 受冻 */
    needs: {
      fed: '吃饱',
      hungry: '挨饿',
      warm: '烤火',
      cold: '受冻',
    },
    /** 坐标，如 "12,5" */
    at: (col: number, row: number) => `${col},${row}`,
    /** 召回：人回住所闲逛，格上的进度留着 */
    recall: '召回',
    close: '关闭',
    /** 派不出去的提示 */
    noWork: (work: string) => `附近没有可${work}的格子`,
  },

  /** 建筑：五种可建的名字 */
  buildings: {
    home: '居所',
    warehouse: '仓库',
    'wood-camp': '伐木场',
    'stone-camp': '采石场',
    fishery: '渔场',
  },

  /** 目标清单与升营 */
  goals: {
    title: '目标',
    wood: '木头备足',
    stone: '石头备足',
    needs: '吃饱烤火',
    crew: '两人在工',
    promote: '升营',
    banner: '升营！雾散一圈，进 II 纪',
  },

  /** 工作名：跟采集资源一一对应 */
  works: {
    name: {
      wood: '伐木',
      stone: '采石',
      fish: '钓鱼',
    },
  },

  /** 地块信息卡：坐标 + 地形 / 地面元素 / 资源读数 */
  tile: {
    /** 建造按钮 / 建筑行 */
    build: '建造',
    range: '采集范围',
    rangeTiles: (n: number) => `${n} 格`,
    built: '已建成',
    buildFailed: '盖不了：格被占着，或者料不够',
    progress: (percent: number) => `${percent}%`,
    /** 编号前缀：数值单独放大，所以前缀与数值分开 */
    label: '格',
    separator: ',',
    terrain: '地形',
    terrainName: {
      flat: '平地',
      meadow: '草甸',
      grass: '草地',
      forest: '森林',
      rocky: '岩地',
      gravel: '碎石地',
      lake: '湖泊',
      deeplake: '深水湖',
    },
    frozen: '结冰',
    element: '地表',
    elementName: {
      'dense-forest': '密林',
      'sparse-forest': '疏林',
      'many-stones': '多石',
      'few-stones': '少石',
      clay: '黏土矿',
      'iron-ore': '铁矿',
    },
    /** 资源行的键名：地上未采的读数（镇上存量在库存卡） */
    resources: '地上',
    resourceItem: (name: string, value: string) => `${name} ${value}`,
    inventoryValue,
    center: '镜头挪过来',
  },

  /** 设置面板 */
  settings: {
    label: '设置',
    title: '设置',
    showFps: '显示 FPS',
    dayNight: '日夜交替',
    terrainSurface: '地表',
    edgePan: '贴边滚动',
  },

  /** 语种下拉 */
  lang: {
    label: '语言',
  },

  /** 渲染器起不来时的兜底提示 */
  render: {
    unsupported: '这个浏览器不支持 WebGPU —— 无法渲染场景',
  },
} satisfies Strings
