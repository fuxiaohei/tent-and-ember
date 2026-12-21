/**
 * 英文字典：全部用户可见文案（含 tooltip / aria-label），也是 `Strings` 类型的来源。
 *
 * i18n 约定：
 * - 文案只住在字典里，组件一律 import { strings }，不写字面量；
 * - 带插值的文案是函数；其他语种在 zh-CN.ts 这样的字典里逐键对应，在 index.ts 按语种取；
 * - 与语种无关的读数（时钟 / 缩放 / 进位）在 format.ts，各份字典直接引用。
 */
import type { MilestoneId, TechId, TraitId } from '@src/game/core/balance'
import type { DayPhase } from '@src/game/core/dayPhase'
import type { MoodBand } from '@src/game/core/mood'
import type { Omen } from '@src/game/core/omen'
import type {
  BuildMenuItem,
  BuildMenuTab,
  PlaceBlock,
} from '@src/game/core/construction'
import type { ExperienceReason } from '@src/game/core/experience'
import type {
  AssetGroupId,
  AssetStage,
  BuildId,
  BuildingId,
  CaravanId,
  CropId,
  CropStage,
  FieldId,
  PartId,
  PartFamily,
  SheepId,
  SheepWool,
  TerrainTileId,
  VillagerId,
} from '@src/game/core/hex/specimens'
import type { Terrain } from '@src/game/core/hex/terrain'
import type { GroundElement } from '@src/game/core/hex/tiles'
import type { IconGroupId } from '@src/ui/iconCatalog'
import type { ResourceKind } from '@src/game/core/resources'
import type { FestivalId } from '@src/game/core/gameTime'
import type { PetitionKind } from '@src/game/core/petition'
import type { SeasonKind } from '@src/game/core/season'
import type { Weather } from '@src/game/core/weather'
import {
  clockValue,
  countValue,
  fpsValue,
  growthValue,
  inventoryValue,
  rateValue,
  signedDelta,
  triangleValue,
  zoomValue,
} from '@src/strings/format'

export const en = {
  /** 左下角视角工具栏 */
  toolbar: {
    /** 整条工具条的读屏名 */
    label: 'View controls',
    pan: 'Pan',
    rotate: 'Rotate',
    reset: 'Reset view',
    /** 缩放读数的 tooltip / 读屏名前缀 */
    zoom: 'Zoom',
    zoomHint: 'Zoom (scroll, 0.5×–3×)',
    /** 缩放读数，如 "1.0×" */
    zoomValue,
    /** 照片模式入口 */
    photo: 'Photo mode',
  },

  /** 右上角调试栏 */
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

  /** 季节下拉：素材页与首页调试栏共用；`winter-snow` 是素材页多出来的一档 */
  season: {
    /** 整条的读屏名 */
    label: 'Season',
    /** 四季名：键要覆盖所有 SeasonKind，漏一个类型检查就报错 */
    name: {
      spring: 'Spring',
      summer: 'Summer',
      autumn: 'Autumn',
      winter: 'Winter',
      'winter-snow': 'Winter Snow',
    } satisfies Record<SeasonKind | 'winter-snow', string>,
  },

  /** 右上角调试栏里的天气下拉 */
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
    /** 自动档（默认）：天气自己滚；选四档里任一档是钉住 */
    auto: 'Auto',
    /** 暂停档：定格晴天，下一换天气预告收起 */
    paused: 'Paused',
    /** 自动档的下一换天气预告 */
    countdown: (left: string, name: string) => `in ${left} · ${name}`,
    hours: (value: number) => `${value} h`,
    minutes: (value: number) => `${value} min`,
  },

  /** 照片模式浮条 */
  photo: {
    /** 整条浮条的读屏名 */
    label: 'Photo mode',
    /** 时段下拉的读屏名 */
    phase: 'Time of day',
    /** 四档时段名：键要覆盖所有 DayPhase，漏一个类型检查就报错 */
    phaseName: {
      dawn: 'Dawn',
      day: 'Day',
      dusk: 'Dusk',
      night: 'Night',
    } satisfies Record<DayPhase, string>,
    /** 拍照 / 退出两颗钮 */
    capture: 'Capture',
    exit: 'Exit',
    /** 存不下 PNG 时浮条里的提示，2 秒自收 */
    failed: 'Save failed',
  },

  /** 左下角工具栏的建造按钮 */
  build: {
    label: 'Build',
    /** 建造卡第二行：一句邀请，同时是按钮的 tooltip */
    start: 'Pick a spot to start your town',
    /** 工地一个工人也没有：地基上方常驻的红色提示 */
    stalled: 'No workers',
    /** 那条提示的读屏名 */
    stalledAria: 'This building has no workers',
    /** 暂停的场子：头顶气泡的读屏名 */
    pausedAria: 'Production paused',
    /** 建造卡第三行：人口图标旁的数字读屏名 */
    peopleAria: (count: number) => `Housing for ${count}`,
    /** 建造菜单里一座要几个工人：锤子图标旁的数字读屏名 */
    workersAria: (count: number) => `${count} workers`,
    /** 建造菜单里一项费用：资源图标旁的数字读屏名，如 "Wood 20" */
    costAria: (name: string, amount: number) => `${name} ${amount}`,
    /** 放置模式上方那条提示的前半句 */
    hint: 'Click a tile to place',
    /** 提示的后半句：按 Esc 退出 */
    cancel: 'Esc to cancel',
    /** 放置模式的取消钮：点它退出放置 */
    cancelTab: 'Cancel',
    /** 建造选择框：几个分页，每个分页里几座建筑 */
    menu: {
      /** 分页条的读屏名 */
      label: 'Build menu',
      tab: {
        gathering: 'Gathering',
        food: 'Food',
        production: 'Production',
        home: 'Home',
      } satisfies Record<BuildMenuTab, string>,
      /** 每座的简介：键要覆盖菜单里的几座（营地已建成，不在菜单里）与 AGE III 的两张展示卡 */
      blurb: {
        'lumber-camp': 'Timber and logs',
        sawmill: 'Boards and sawdust',
        quarry: 'Cut stone and gravel',
        fishery: 'Fish and nets',
        warehouse: 'Crates and barrels',
        market: 'Trade and coins',
        smokehouse: 'Firewood and smoked fish',
        'brick-kiln': 'Kiln fire and clay bricks',
        workshop: 'Anvil and tools',
        plantation: 'Berries and seedlings',
        residence: 'More tents to live in',
        'clay-pit': 'Clay and bricks',
        'iron-mine': 'Metal and ore',
        'migrant-camp': "Travelers' rest stop",
        ranch: 'Wool from the meadow flock',
        loom: 'Weaves 4 wool into 1 cloth',
      } satisfies Record<BuildMenuItem, string>,
    },
    /** 工地头顶进度环的读屏名 */
    building: 'Building',
    /** 营地升级按钮与它的条件一行（数字从数值表传进来） */
    upgrade: 'Upgrade',
    upgradeHint: (exp: number, wood: number, stone: number, food: number) =>
      `EXP ${exp} · Wood ${wood} · Stone ${stone} · Food ${food}`,
    /** 大营建镇的条件一行：比升营多一项 plank */
    upgradeGreatHint: (exp: number, wood: number, stone: number, food: number, plank: number) =>
      `EXP ${exp} · Wood ${wood} · Stone ${stone} · Food ${food} · Plank ${plank}`,
    /** 石造住宅升级的条件一行：只要 wood / stone */
    upgradeResidenceHint: (wood: number, stone: number) => `Wood ${wood} · Stone ${stone}`,
    /** 伐木场升级成 timber camp 的按钮 */
    upgradeLumber: 'Upgrade to Timber camp',
    upgradeQuarry: 'Upgrade to Stone yard',
    upgradeResidence: 'Upgrade to Stone residence',
    /** 大营建镇的按钮 */
    upgradeGreat: 'Found the town',
    /** 升级按钮下方的缺项提示（橙色）：经验 / 费用的数字从数值表传进来 */
    upgradeNeed: {
      'not-finished': 'Camp still under construction',
      lumberNotFinished: 'Lumber camp still under construction',
      greatNotFinished: 'Grand camp still under construction',
      quarryNotFinished: 'Quarry still under construction',
      residenceNotFinished: 'Residence still under construction',
      experience: (exp: number) => `Requires ${exp} EXP`,
      'no-annex': 'Needs a free hex beside the camp',
      lumberNoAnnex: 'Needs a free hex beside the lumber camp',
      greatNoAnnex: 'Needs a free hex beside the grand camp',
      quarryNoAnnex: 'Wait until the stones are mined out',
      residenceNoAnnex: 'Needs a free hex beside the residence',
      resource: (amount: number, name: string) => `Requires ${amount} ${name}`,
    },
    /** 不能落地的原因：键要覆盖所有 PlaceBlock，漏一个类型检查就报错 */
    blocked: {
      outside: 'Off the island',
      water: 'Water in the way',
      trees: 'Trees in the way',
      stones: 'Stones in the way',
      deposits: 'Ore deposit in the way',
      occupied: 'Already occupied',
      adjacent: 'Too close to another building',
      'no-trees': 'Needs trees next door',
      'no-stones': 'Needs stones next door',
      'no-iron-ore': 'Needs iron ore next door',
      'no-clay': 'Needs clay next door',
      'no-migrant-camp': 'Needs a finished migrant camp',
      'not-lake': 'Needs lake water',
      'no-shore': 'Needs a shoreline',
      'no-lumber-camp': 'Needs a lumber camp next door',
      'market-only': 'Only one market allowed',
      'new-land-only': 'Only on newly opened land',
      'one-per-parcel': 'This land already has a migrant camp',
      'no-road': 'No path to the nearest road',
      unreachable: 'No path from the camp',
      resources: 'Not enough resources',
      field: 'Berry field in the way',
      'no-fields': 'No room for berry fields',
      'no-meadow': 'Needs meadow next door',
      'upgrade-only': 'Camp upgrade only',
    } satisfies Record<PlaceBlock, string>,
  },

  /** 左上角时间栏：地图名字 + 时钟 + 日历 + 倍率 */
  timeline: {
    /** 整段的读屏名 */
    label: 'Time controls',
    /** 地图名字 tooltip */
    mapName: 'Map name',
    /** 地图名字的读屏名，如 "Map name Willowbrook" */
    mapNameAria: (value: string) => `Map name ${value}`,
    /** 时钟 tooltip：把时间尺度写进去（1× 下 1 秒 = 10 分钟） */
    clock: 'Game time — 1 s = 10 min',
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
    /** 暂停 / 继续（空格也能切） */
    pause: 'Pause (Space)',
    resume: 'Resume (Space)',
    /** 倍率按钮的读屏名 / tooltip，如 "Speed 2×" */
    speed: (value: number) => `Speed ${value}×`,
  },

  /** 时间栏下面的资源栏：木头 / 石头 / 食物 / 鱼 / 木板 / 熏鱼 / 金币 */
  resources: {
    /** 整段的读屏名 */
    label: 'Resources',
    /** 每种资源的名字 */
    name: {
      wood: 'Wood',
      stone: 'Stone',
      food: 'Food',
      fish: 'Fish',
      plank: 'Planks',
      'smoked-fish': 'Smoked Fish',
      coin: 'Coins',
      clay: 'Clay',
      brick: 'Bricks',
      metal: 'Metal',
      tools: 'Tools',
      wool: 'Wool',
      cloth: 'Cloth',
    },
    /** 趋势词 */
    trend: {
      up: 'rising',
      down: 'falling',
      flat: 'steady',
    },
    /** 每段的读屏名，如 "Wood 1.20K, steady" */
    itemAria: (name: string, value: string, trend: string) => `${name} ${value}, ${trend}`,
    more: 'More',
    less: 'Less',
  },

  /** 调试栏上方的人口栏：经验 / 人口 / 工作 */
  population: {
    /** 整条的读屏名 */
    group: 'Town status',
    /** 两段名字 */
    name: {
      people: 'Population / Housing',
      jobs: 'Jobs',
    },
    /** 人口段的读屏名，如 "Population 0" */
    peopleAria: (value: string) => `Population ${value}`,
    /** 工作段的读屏名，如 "Jobs 0 of 0" */
    jobsAria: (working: string, jobs: string) => `Jobs ${working} of ${jobs}`,
  },

  /** 人口栏最左的经验段 */
  experience: {
    /** 名字 / tooltip */
    label: 'Experience',
    /** 条旁的纪元标签 */
    age2: 'AGE II',
    age3: 'AGE III',
    /** tooltip 读数，如 "20 / 40 · max 100" */
    hint: (value: string, cap: string, max: string) => `${value} / ${cap} · max ${max}`,
    /** 读屏名，如 "Experience 20 of 40, max 100" */
    aria: (value: string, cap: string, max: string) =>
      `Experience ${value} of ${cap}, max ${max}`,
    /** 变动 toast：六类各一句，带实际生效的变动量；里程碑那条在 `goals.toast` */
    toast: {
      camp: (delta: number) => `Experience ${signedDelta(delta)} — base camp placed`,
      daily: (delta: number) => `Experience ${signedDelta(delta)} — peaceful day`,
      starve: (delta: number) => `Experience ${signedDelta(delta)} — starvation`,
      upkeep: (delta: number) => `Experience ${signedDelta(delta)} — unpaid upkeep`,
      market: (delta: number) => `Experience ${signedDelta(delta)} — market built`,
      tech: (delta: number) => `Experience ${signedDelta(delta)} — technology unlocked`,
      festival: (delta: number) => `Experience ${signedDelta(delta)} — festival`,
      petition: (delta: number) => `Experience ${signedDelta(delta)} — wish granted`,
    } satisfies Record<Exclude<ExperienceReason, 'milestone' | 'order'>, (delta: number) => string>,
  },

  /** 年度节庆 */
  festival: {
    /** 两个节的名字：键要覆盖所有 FestivalId */
    name: {
      lake: 'Lake Festival',
      harvest: 'Harvest Market',
    } satisfies Record<FestivalId, string>,
    /** D3 早上还没确认就提醒 */
    tomorrow: (name: string) => `Tomorrow is the ${name} — there is still time to confirm`,
    /** 开席与没办 */
    opened: (name: string) => `The ${name} begins`,
    missed: 'The festival passed unheld this year',
    /** Town 面板「节庆」块 */
    title: 'Festival',
    next: (name: string, season: string, day: number) => `Next: ${name} · ${season} day ${day}`,
    /** 花费清单：`list` 是「food ×8、wood ×4、coins 10」这样的串 */
    cost: (list: string) => `Grand: ${list}`,
    /** 确认按钮的两个状态 */
    confirm: 'Confirm',
    confirmed: 'Confirmed',
    /** 花费 / 缺额片行的行首词 */
    costLabel: 'Grand',
    shortLabel: 'Missing',
    /** 资源不够：按钮灰掉，下面红字差额；`list` 是缺额串 */
    short: (list: string) => `Missing: ${list}`,
    /** 赶集日的加价标 */
    market: 'Market day ×1.5',
  },

  /** 年景：一年一个，只在所属季生效 */
  omen: {
    /** 六种年景名：键要覆盖所有 Omen，漏一个类型检查就报错 */
    name: {
      'cold-spring': 'Cold Spring',
      'fish-boom': 'Fish Boom',
      'fish-famine': 'Fish Famine',
      'autumn-rain': 'Autumn Rains',
      'warm-winter': 'Warm Winter',
      'harsh-winter': 'Harsh Winter',
    } satisfies Record<Omen, string>,
    /** 换季 toast：下一季有年景就顺带预告，没年景只报季节名 */
    toast: (season: string, label: string | null, name: string | null) =>
      label === null || name === null
        ? `${season} begins`
        : `${season} begins · ${label}: ${name}`,
    /** 预告里的季节称呼 */
    thisYear: (season: string) => `This ${season}`,
    nextYear: (season: string) => `Next ${season}`,
    /** 第 1 年开局补报今年年景 */
    opening: (name: string) => `This year's omen: ${name}`,
    /** Town 面板小字：`active` = 年景正在这一季生效 */
    townLine: (name: string, season: string, active: boolean) =>
      `Omen: ${name} (${season})${active ? ' · active' : ''}`,
  },

  /** 请愿 */
  petition: {
    /** 目标条第二行，如 "Cora wants: a smokehouse · 2 days left" */
    want: (name: string, wish: string, left: string) => `${name} wants: ${wish} · ${left} left`,
    /** 四种愿望的短文案：`building` 那条直接用建筑名 */
    wish: (kind: PetitionKind, building: string) =>
      kind === 'building'
        ? building
        : kind === 'smoked-fish'
          ? 'smoked fish on the menu'
          : kind === 'festival'
            ? 'a proper festival'
            : 'a corn field',
    /** 还剩多久，如 "2 days" */
    left: (days: number) => `${days} day${days === 1 ? '' : 's'}`,
    /** 名片「想要」一行 */
    label: 'Wants',
    /** 三条 toast：提出 / 实现 / 落空 */
    raised: (name: string, wish: string) => `${name} wants: ${wish}`,
    done: (name: string) => `${name}'s wish came true`,
    fall: (name: string) => `${name}'s wish went unfulfilled`,
    /** 愿望小泡的读屏名 */
    bubbleAria: 'A wish',
  },

  /** 时间栏下面的目标条与它展开的镇志面板 */
  goals: {
    /** 「目标」二字 */
    label: 'Goal',
    /** 还没放营地 */
    camp: 'Place your camp',
    /** 放下营地的任务介绍（左栏）：它不在清单里，只在目标条那一段出现 */
    campIntro: [
      'Four people and a tent to start out: pick an open tile to set up camp.',
      'The spot must reach the shore, forest and stone — fishery, lumber camp and quarry all start from these three.',
      'The camp receives goods and houses people: 600 storage, 4 beds.',
    ],
    /** 本纪元的里程碑都达成后的收尾句 */
    age: {
      1: 'Fill the experience bar to upgrade the camp',
      2: 'Fill the experience bar to found the town',
      3: 'Complete the AGE III goals to finish the town',
    } satisfies Record<1 | 2 | 3, string>,
    /** 建镇之后目标条末尾的镇志图标（点开总结弹框） */
    founded: (age: number): string => (age >= 3 ? 'City Diary' : 'Town Diary'),
    /** AGE III 标题与收尾完成句 */
    age3: {
      title: 'AGE III',
      done: 'Town complete',
    },
    /** 二十八条目标名：键要覆盖所有 MilestoneId，漏一个类型检查就报错 */
    name: {
      'lumber-camp': 'Build a lumber camp',
      'first-delivery': 'Receive the first cart delivery',
      quarry: 'Build a quarry',
      fishery: 'Build a fishery',
      plantation: 'Build a plantation',
      warehouse: 'Build a warehouse',
      residence: 'Build a residence',
      'wood-stock': 'Stockpile wood',
      'winter-stock': 'Stock enough food for winter',
      'winter-clean': 'Get through winter without shortage',
      'grand-festival': 'One festival a year',
      sawmill: 'Build a sawmill',
      smokehouse: 'Build a smokehouse',
      'first-trade': 'Make your first trade',
      'plank-stock': 'Stockpile planks',
      'smoked-stock': 'Stockpile smoked fish',
      'people-grown': 'Grow the population',
      'coin-purse': 'Save up coins',
      'new-land': 'Open the second parcel',
      'migrant-camp': 'Build a migrant camp',
      'clay-pit': 'Build a clay pit',
      'iron-mine': 'Build an iron mine',
      'brick-kiln': 'Build a brick kiln',
      workshop: 'Build a workshop',
      'brick-stock': 'Stockpile bricks',
      'tool-stock': 'Stockpile tools',
      'stone-residence': 'Build a stone residence',
      machinery: 'Research the machinery tech',
    } satisfies Record<MilestoneId, string>,
    /** 二十八条目标介绍：左栏逐行摆，1~3 行短句，只写事实 */
    intro: {
      'lumber-camp': [
        'Open ground next to forest; 2 workers, 20 wood.',
        'Produces 1 wood per game hour by day, half at night.',
        'Wood feeds building, the sawmill and winter fuel; upgrades to a timber camp, and the tree planting tech lets it replant.',
      ],
      'first-delivery': [
        'Once a site gathers 10 goods, a cart hauls them back to storage.',
        'Done when the first cart arrives.',
      ],
      quarry: [
        'Open ground next to stone; 2 workers, 40 wood.',
        'Produces 1 stone per 2 game hours by day — half the lumber camp pace.',
        'Stone is the main building and upgrade material; the stone yard tech unlocks its upgrade.',
      ],
      fishery: [
        'On the shore; 2 workers, 20 wood.',
        'Produces 1 fish per game hour by day; fish stocks take time to recover and freeze over in winter.',
        'Fish is food, and the smokehouse cures it into smoked fish.',
      ],
      plantation: [
        '2 workers, 30 wood + 10 stone.',
        'Grows berries, corn, cabbage and wheat by season; the last three need their techs.',
        'Produces food.',
      ],
      warehouse: ['1 worker, 50 wood + 10 stone.', 'Adds 1200 storage, shared with the camp.'],
      residence: [
        '40 wood; houses 4.',
        'With the stone residence tech it upgrades: 50 wood + 50 stone, 8 beds over two tiles.',
      ],
      'wood-stock': ['Save up 150 wood in storage.', 'Mostly from lumber camps and timber camps.'],
      'winter-stock': [
        'By winter day 1 (any time that day), rations must cover the whole winter.',
        'Per person: food and fish count 1 each, smoked fish counts 3.',
      ],
      'winter-clean': [
        'On spring day 1, looking back: no starvation and no incidents.',
        'Stock fuel and rations before winter sets in.',
      ],
      sawmill: [
        '3 workers, 60 wood + 20 stone.',
        'Turns wood into planks; planks are prime goods for the great camp upgrade and for trade.',
      ],
      smokehouse: [
        '2 workers, 60 wood + 10 stone.',
        'Cures fish into smoked fish: 1 counts as 3 rations, the winter staple.',
      ],
      'first-trade': [
        'Caravans visit by the year; one deal at the market completes this.',
        'Market: 2 workers, 80 wood + 20 stone. Sell for coins, buy to cover gaps.',
      ],
      'plank-stock': [
        'Save up 20 planks.',
        'The sawmill makes them from wood — keep wood coming.',
      ],
      'smoked-stock': [
        'Save up 20 smoked fish.',
        'The smokehouse cures fish, 1 smoked fish counting as 3 rations.',
      ],
      'people-grown': [
        'Reach 16 people.',
        'Newcomers need free beds: the camp, residence and stone residence all provide beds.',
      ],
      'coin-purse': [
        'Save up 100 coins.',
        'Mostly from selling to caravans; the tax tech adds a daily tax.',
      ],
      'grand-festival': [
        'Hold one festival.',
        'Festivals spend food for mood, and happy townsfolk work faster.',
      ],
      'new-land': [
        'Buy the land expansion tech to open a second parcel.',
        'Each parcel has its own terrain; pasture has no stone.',
      ],
      'migrant-camp': [
        'New parcels only, one per parcel: 4 beds, 600 storage, 120 wood, must link to the road network.',
        'Clay pits and iron mines on that parcel need it built first.',
      ],
      'clay-pit': [
        'One tile, 2 workers, on a tile beside a clay deposit, 80 wood + 20 stone; the parcel needs a built migrant camp.',
        'Gathers clay into storage until the deposit runs out; clay feeds the brick kiln.',
      ],
      'iron-mine': [
        'One tile, 2 workers, on a tile beside an iron deposit, 100 wood + 20 stone; the parcel needs a built migrant camp.',
        'Gathers metal into storage until the deposit runs out; metal feeds the workshop.',
      ],
      'brick-kiln': [
        'Needs the bricks tech first; one tile, 3 workers, 100 wood + 50 clay + 50 stone.',
        'Fires 2 wood + 2 clay into 1 brick, one per 4.5 game hours by day.',
        'Bricks go into building and trade, and the stone roads tech costs bricks.',
      ],
      workshop: [
        'Needs the tool forge tech first; one tile, 3 workers, 120 wood + 60 stone + 60 metal.',
        'Forges 2 wood + 2 metal into 1 tool, same pace as the brick kiln.',
        'Tools go on home tool racks for efficiency and into caravan orders.',
      ],
      'brick-stock': ['Save up 40 bricks.', 'The brick kiln fires them — keep wood and clay coming.'],
      'tool-stock': ['Save up 30 tools.', 'The workshop forges them — keep wood and metal coming.'],
      'stone-residence': [
        'Upgraded from a residence: 50 wood + 50 stone, 8 beds over two tiles.',
        'Needs the stone residence tech first.',
      ],
      machinery: ['Boosts all production, gathering included; the closing tech of AGE III.'],
    } satisfies Record<MilestoneId, readonly string[]>,
    /** 目标条的读屏名：进度与经验各占一段，没有就不带 */
    aria: (text: string, progress: string | null, xp: number | null) =>
      `Goal: ${text}${progress === null ? '' : `, ${progress}`}${xp === null ? '' : `, +${xp} experience`}`,
    /** 里程碑达成的 toast */
    toast: (name: string, delta: number) =>
      `Goal reached: ${name} · Experience ${signedDelta(delta)}`,
  },

  /** 建镇总结弹框 */
  report: {
    title: 'Town founded',
    /** 日期与第几天 */
    founded: (date: string, days: number) => `${date} · Day ${days}`,
    population: 'Population',
    populationValue: (people: number) => `${people} people`,
    buildings: 'Buildings',
    buildingCount: (name: string, count: number) => `${name} × ${count}`,
    milestones: 'Milestones',
    trade: 'Trade value',
    tradeValue: (coins: string) => `${coins} coins`,
    festivals: 'Festivals',
    festivalsValue: (count: number) => `${count} held`,
    departures: 'Departures',
    departuresValue: (count: number) => `${count} left`,
    continue: 'Continue',
    imageAlt: 'Founding portrait',
    placeholder: 'Founding portrait',
  },

  /** 建城总结弹框 */
  cityReport: {
    title: 'Town complete',
    /** 日期与第几天 */
    completed: (date: string, days: number) => `${date} · Day ${days}`,
    population: 'Population',
    populationValue: (people: number) => `${people} people`,
    buildings: 'Buildings',
    buildingCount: (name: string, count: number) => `${name} × ${count}`,
    milestones: 'Milestones',
    trade: 'Trade value',
    tradeValue: (coins: string) => `${coins} coins`,
    festivals: 'Festivals',
    festivalsValue: (count: number) => `${count} held`,
    departures: 'Departures',
    departuresValue: (count: number) => `${count} left`,
    continue: 'Keep going',
    imageAlt: 'Town portrait',
    placeholder: 'Town portrait',
  },

  /** 目标条展开的镇志面板 */
  chronicle: {
    title: (age: number): string => (age >= 3 ? 'City Diary' : 'Town Diary'),
    age1: 'AGE I',
    age2: 'AGE II',
    age3: 'AGE III',
    /** 标题行的计数，如 "5 of 17" */
    count: (done: number, total: number) => `${done} of ${total}`,
    /** 每行的读屏名后缀 */
    done: 'Done',
    pending: 'Not yet',
    /** 大事记块名 */
    events: 'Events',
    /** 大事记一行的文案 */
    departure: (name: string) => `${name} departed`,
    arrival: (name: string) => `${name} moved in`,
  },

  /** 人口消耗短缺提示 */
  consumption: {
    noFood: 'No food',
    noWood: 'No wood',
    noFoodOrWood: 'No food or wood',
  },

  /** Town 按钮与小镇面板：小镇吃什么 */
  town: {
    /** 按钮与面板的标题 */
    title: 'Town',
    /** 食物选择块 */
    food: {
      /** 块标题 */
      label: 'Food',
      /** 一句话说明 */
      hint: 'What the town eats',
      /** 熏鱼的口粮价值提示：份数由面板按数值表传入 */
      value: (parts: number) => `Smoked fish counts as ${parts} food`,
      /** 只剩一种时取消最后一种的提示 */
      atLeastOne: 'Keep at least one food',
    },
    /** 消耗预估块 */
    consumption: {
      /** 块标题 */
      label: 'Consumption',
      /** 每天那一列 */
      day: 'Day',
      /** 过冬那一列，带剩余天数 */
      winter: (days: number) => `Winter · ${days}d`,
      /** 三行的名字：口粮那行是份数 */
      row: { food: 'Meals', wood: 'Wood', stone: 'Stone' },
    },
    /** 人口块：住处占位一列 + 合计 */
    people: 'Population',
    /** 一行的读屏名：`Camp 1: 3 / 4` */
    peopleRow: (name: string, residents: number, capacity: number) =>
      `${name}: ${residents} / ${capacity}`,
    /** 合计行的读屏名 */
    peopleSum: (count: number) => `Population ${count}`,
    /** 仓储块：营地 / 仓库逐座占用，与人口块同款 */
    stores: 'Storage',
    /** 一行的读屏名：`Warehouse 1: 1.45K / 2K` */
    storesRow: (name: string, used: string, capacity: string) => `${name}: ${used} / ${capacity}`,
    /** 合计行 */
    storesTotal: 'Total',
    storesSum: (used: string, capacity: string) => `Total ${used} / ${capacity}`,
  },

  /** 商队驻扎在市场边：市场头顶的常驻可交易标记（只有金币 icon，没文案） */
  trade: {
    aria: 'Caravan ready to trade',
    /** Trade 按钮与 dock 的标题 */
    title: 'Trade',
    /** 锁着时点了给的提示 */
    locked: {
      noMarket: 'Build a market first',
      noCaravan: 'Wait for the caravan',
    },
    /** 每步换多少：`20 → 3` */
    rate: (lot: number, price: number) => `${lot} → ${price}`,
    /** 步进与合计的读屏名 */
    add: 'Add a lot',
    remove: 'Remove a lot',
    total: (coins: number) => `+${coins} coins`,
    /** 卖出 / 买入 页签与买入确认钮 */
    sell: 'Sell',
    buy: 'Buy',
    /** 买入合计：`-9 coins` */
    buyTotal: (coins: number) => `-${coins} coins`,
    /** 买入整单放不下时的提示 */
    buyFull: 'Storage is full',
    /** 订单：一组货的一口价收购单，交易下方 / 科技上方的一块 */
    order: {
      label: 'Orders',
      /** 一项胶囊：`480 Food` */
      item: (name: string, units: number) => `${units} ${name}`,
      submit: 'Deal',
      done: 'Done',
      /** 交割的 toast：`Order filled: 480 Food + 70 Smoked fish · Experience +5` */
      toast: (parts: string, delta: number) =>
        `Order filled: ${parts} · Experience ${signedDelta(delta)}`,
    },
    /** 卖单下面的科技：3 个栏位从当前纪元没买的卡里随机抽，买下的不再进池；AGE III 那批只展示 */
    tech: {
      label: 'Technologies',
      /** 卡上的行动字样 */
      buy: 'Buy',
      aria: 'Technologies',
      name: {
        'tree-planting': 'Tree planting',
        corn: 'Corn',
        tax: 'Taxation',
        'cabbage-head': 'Cabbage',
        'wheat-ear': 'Wheat',
        'stone-residence': 'Stone residence',
        bricks: 'Bricks',
        'dig-stone': 'Stone yard',
        'tool-forge': 'Tool forge',
        machinery: 'Machinery',
        'stone-roads': 'Stone roads',
        land1: 'New lands',
        land2: 'Meadow lands',
      } satisfies Record<TechId, string>,
      blurb: {
        'tree-planting': 'Lumber camps can replant trees',
        'cabbage-head': 'Plantations can grow cabbage',
        'wheat-ear': 'Plantations can grow wheat',
        'stone-residence': 'Residences can upgrade to stone residences',
        bricks: 'Unlocks the brick kiln',
        'dig-stone': 'Quarries can upgrade to stone yards',
        'tool-forge': 'Unlocks the workshop',
        land1: 'Unlocks a second map',
        land2: 'Unlocks a third map (meadow)',
      } satisfies Record<Exclude<TechId, 'tax' | 'corn' | 'machinery' | 'stone-roads'>, string>,
      /** 玉米卡的一句话：产量加成从数值表传入 */
      cornBlurb: (percent: number) =>
        `Plantations can grow corn: ${percent}% more food per field`,
      /** 税收卡的一句话：人数与金币从数值表传入 */
      taxBlurb: (people: number, coins: number) => `${coins} coins a day per ${people} citizens`,
      /** 机械卡的一句话：全部生产加成从数值表传入 */
      machineryBlurb: (percent: number) => `All production efficiency +${percent}% (including gathering)`,
      /** 石板路卡的一句话：路面提速从数值表传入 */
      stoneRoadsBlurb: (percent: number) => `All roads become stone roads: walkers and carts ${percent}% faster on them`,
      /** 可买卡的读屏名：`Buy Tree planting for Wood 100 + Coins 30` */
      buyAria: (name: string, cost: string) => `Buy ${name} for ${cost}`,
    },
  },

  /** 右下角地块信息卡：坐标 + 地形 */
  tile: {
    /** 编号前缀：数值单独放大，所以前缀与数值分开 */
    label: 'HEX',
    /** 两个坐标数值之间的分隔 */
    separator: ',',
    /** 资源行的键名 */
    resources: 'Resources',
    /** 一项资源的 tooltip / 读屏名，如 "Wood 210" */
    resourceItem: (name: string, value: string) => `${name} ${value}`,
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
    /** 这一格上的建筑 */
    building: 'Building',
    /** 商队正驻在这一格 */
    caravan: 'Caravan',
    /** 商队在这一格的状态：白天来访 / 过夜。键要覆盖两种驻留状态 */
    caravanValue: {
      resting: 'Visiting',
      camped: 'Camped',
    } satisfies Record<'resting' | 'camped', string>,
    /** 种的是什么作物 / 田的茬口 */
    crop: 'Crop',
    /** 作物类型：键要覆盖所有 CropId，漏一个类型检查就报错 */
    cropType: {
      berry: 'Berry',
      corn: 'Corn',
      cabbage: 'Cabbage',
      wheat: 'Wheat',
    } satisfies Record<CropId, string>,
    /** 田的作物与茬口，如 "Berry · Sown" */
    cropValue: (crop: string, stage: string) => `${crop} · ${stage}`,
    /** 这一格是补种的幼林：写明是年轻的树，右边给长到几成 */
    youngTrees: 'Young trees',
    growthValue,
    /** 有岗位的工地：几个岗位 / 到了几个 */
    workers: 'Workers',
    /** 一个人都没派过来 */
    noWorkers: 'No workers',
    /** 缺员提示，如 "1 more needed" */
    missingWorkers: (count: number) => `${count} more needed`,
    /** 库存读值，如 "12/100" */
    inventoryValue,
    /** 产速一行的行名：采石坑按地形挖石的效率 */
    rate: 'Rate',
    /** 产速读值，如 "Stone 0.17/h" */
    rateValue,
    /** 基础营地这一格的仓储：四种资源合计 / 上限，点开看明细 */
    storage: 'Inventory',
    /** 仓储读值，如 "120/600" */
    storageValue: (total: string, capacity: string) => `${total}/${capacity}`,
    /** 仓储明细的读屏名 */
    storageAria: (name: string, value: string) => `${name}: ${value}`,
    /** 采集中的格子：状态行 */
    status: 'Status',
    /** 正在被伐木场采 */
    gathering: 'Gathering',
    /** 生产建筑暂停 */
    paused: 'Paused',
    /** 暂停按钮 */
    pause: 'Pause',
    /** 恢复按钮 */
    resume: 'Resume',
    /** 暂停 / 恢复按钮的读屏名，如 "Pause Lumber camp" */
    pauseAria: (building: string, action: string) => `${action} ${building}`,
    /** 营地这一格住的人：头像 + 名字 */
    residentsValue: (residents: number, capacity: number) =>
      `Residents ${residents} / ${capacity}`,
    /** 居住建筑的工具加成：三类资源数量与住民加成 */
    supplies: 'Tool bonus',
    supplyBonusValue: (percent: number) => `+${percent}%`,
    luxury: 'Comfort',
    moodDeltaValue: (delta: number) => (delta > 0 ? `+${delta}` : delta < 0 ? `-${-delta}` : '+0'),
    commuteHint: 'Long commute — build a residence on this parcel',
    localWarehouseHint: 'Out of warehouse range — build a local warehouse',
    /** 地面元素：密林 / 疏林 / 多石 / 少石 */
    element: 'Element',
    elementName: {
      'dense-forest': 'Dense forest',
      'sparse-forest': 'Sparse forest',
      'many-stones': 'Many stones',
      'few-stones': 'Few stones',
      'clay': 'Clay',
      'iron-ore': 'Iron ore',
    } satisfies Record<GroundElement, string>,
  },

  /** 村民名片 */
  villager: {
    /** 住处行的键名，右侧是建筑名（可点） */
    livesAt: 'Lives at',
    /** 工作行的键名，右侧是建筑名（可点） */
    worksAt: 'Works at',
    /** 工作行：没活干 */
    idle: 'Idle',
    /** 特质行的键名，右侧是特质名 */
    trait: 'Trait',
    /** 名片上的住址工具架加成来源 */
    supply: 'Tool bonus',
    supplyValue: (percent: number) => `+${percent}%`,
  },

  /** 名片心情行与「想走」提示 */
  mood: {
    /** 心情行的键名，右侧是档名 */
    label: 'Mood',
    band: {
      cheerful: 'Cheerful',
      steady: 'Steady',
      low: 'Low',
      leaving: 'Wants to leave',
    } satisfies Record<MoodBand, string>,
    /** 想走档在档名后跟的一句 */
    leavingNote: 'about to leave',
    /** 进入想走档那一帧的 toast */
    leavingToast: (name: string) => `${name} wants to leave`,
    /** 走的那刻 toast */
    departToast: (name: string) => `${name} departed`,
    /** 「想走」小泡的读屏名 */
    leavingAria: 'A villager wants to leave',
  },

  /** 门外的客人：走到中心等答复的一波人 */
  guests: {
    /** tileinfo 块名 */
    title: 'Visitors',
    /** 两颗答复钮 */
    accept: 'Accept all',
    reject: 'Turn away',
    /** 到场 toast */
    arrived: (count: number) => `${count} visitors arrived at the gate`,
    /** tileinfo 里的剩时提示 */
    waiting: (hours: number) => `Waiting for an answer: ${hours}h left`,
    /** 收下一条 toast */
    joined: (name: string) => `${name} moved in`,
    /** 超时 toast */
    gone: 'The visitors left without an answer',
    /** 头顶小泡的读屏名 */
    bubbleAria: 'Visitors are waiting for an answer',
  },

  /** 名片特质行：名字 + 一句说明 */
  traits: {
    name: {
      fisher: 'Fisher',
      axer: 'Lumberjack',
      mason: 'Mason',
      'green-thumb': 'Green Thumb',
      handy: 'Handy',
      optimist: 'Optimist',
    } satisfies Record<TraitId, string>,
    blurb: {
      fisher: 'Fisheries run 25% faster',
      axer: 'Lumber and timber camps run 25% faster',
      mason: 'Quarries run 25% faster',
      'green-thumb': 'Plantations pick 25% faster',
      handy: 'Sawmill and smokehouse run 25% faster',
      optimist: 'Keeps their spirits up',
    } satisfies Record<TraitId, string>,
  },

  /** 伐木场上交：到营地那一刻的气泡 */
  cart: {
    /** 送到的读屏名，图标与数字拼不成句子 */
    deliveredAria: (name: string, amount: number) => `${name} delivered: ${amount}`,
  },

  /** 伐木场采集：地块卡与场地头顶标记 */
  harvest: {
    /** 满仓图标的读屏名 */
    fullAria: 'Inventory full',
    /** 采集范围里没得采了：按原料给一句（木 / 石不会再生，渔场会回补不走这条） */
    noResource: {
      wood: 'No trees',
      stone: 'No stones',
    } satisfies Partial<Record<ResourceKind, string>>,
    /** 采空标记的读屏名 */
    depletedAria: 'No resource left to harvest nearby',
    /** 「木头 +4」的读屏名，图标与数字拼不成句子 */
    gatheredAria: (name: string, amount: number) => `${name} +${amount}`,
  },

  /** 素材页：地面元素样张 */
  assets: {
    /** 整页的读屏名 */
    label: 'Assets page',
    title: 'Assets',
    /** 返回首页的读屏名 / tooltip（页头只留图标） */
    back: 'Back to Tent & Ember',
    /** 侧栏的读屏名 */
    gallery: 'Asset list',
    /** 分组头的读屏名，如 "Resources (4)" */
    group: (name: string, count: number) => `${name} (${count})`,
    /** 侧栏分组名：键要覆盖所有 AssetGroupId，漏一个类型检查就报错 */
    groups: {
      terrain: 'Terrain',
      resources: 'Resources',
      buildings: 'Buildings',
      parts: 'Parts',
      fields: 'Fields',
      villagers: 'Villagers',
    } satisfies Record<AssetGroupId, string>,
    /** 地形素材读值：键要覆盖所有 TerrainTileId，漏一个类型检查就报错 */
    terrain: {
      'grass-tile': 'Grass ground',
      'meadow-tile': 'Flower meadow',
      'forest-tile': 'Forest floor',
      'rocky-tile': 'Stone ground',
      'gravel-tile': 'Gravel ground',
      'flat-tile': 'Flat ground',
      'lake-tile': 'Shallow water',
      'deeplake-tile': 'Deep water',
    } satisfies Record<TerrainTileId, string>,
    /** 侧栏最后一个分类：图标墙没有样张，底下按用途分档 */
    icons: 'Icons',
    /** Icons 下的三档：键要覆盖所有 IconGroupId，漏一个类型检查就报错 */
    iconGroups: {
      general: 'General',
      resources: 'Resources',
      buildings: 'Buildings',
      tech: 'Tech',
    } satisfies Record<IconGroupId, string>,
    /** Icons 分类的页头说明：分类名带上前缀，跟样张的说明区分开 */
    iconSection: (group: string) => `Icons · ${group}`,
    /** Icons 分类的条目副行与页头：这一档有几个图标 */
    iconCount: (count: number) => (count === 1 ? '1 icon' : `${count} icons`),
    /** 建筑读值：键要覆盖所有 BuildingId，漏一个类型检查就报错 */
    buildings: {
      'base-camp': 'Base camp',
      'grand-camp': 'Grand camp',
      'great-camp': 'Great camp',
      'lumber-camp': 'Lumber camp',
      'timber-camp': 'Timber camp',
      sawmill: 'Sawmill',
      warehouse: 'Warehouse',
      market: 'Market',
      'caravan-post': 'Caravan post',
      'migrant-camp': 'Migrant camp',
      'festival-center': 'Festival center',
      quarry: 'Quarry',
      'stone-yard': 'Stone yard',
      'clay-pit': 'Clay pit',
      'brick-kiln': 'Brick kiln',
      workshop: 'Workshop',
      'stone-residence': 'Courtyard residence',
      'iron-mine': 'Mine',
      fishery: 'Fishery',
      smokehouse: 'Smokehouse',
      plantation: 'Plantation',
      residence: 'Residence',
      tavern: 'Tavern',
      ranch: 'Ranch',
      loom: 'Weaving workshop',
    } satisfies Record<BuildingId, string>,
    /** 施工动画读值：键要覆盖所有 BuildId，漏一个类型检查就报错 */
    builds: {
      'base-camp-build': 'Base camp construction',
      'grand-camp-build': 'Grand camp expansion',
      'great-camp-build': 'Great camp expansion',
      'lumber-camp-build': 'Lumber camp construction',
      'timber-camp-build': 'Timber camp expansion',
      'sawmill-build': 'Sawmill construction',
      'warehouse-build': 'Warehouse construction',
      'market-build': 'Market construction',
      'migrant-camp-build': 'Migrant camp construction',
      'quarry-build': 'Quarry construction',
      'stone-yard-build': 'Stone yard expansion',
      'residence-build': 'Residence construction',
      'stone-residence-build': 'Courtyard residence expansion',
      'festival-center-build': 'Festival setup',
      'clay-pit-build': 'Clay pit construction',
      'brick-kiln-build': 'Brick kiln construction',
      'iron-mine-build': 'Mine construction',
      'workshop-build': 'Workshop construction',
      'fishery-build': 'Fishery construction',
      'smokehouse-build': 'Smokehouse construction',
      'plantation-build': 'Plantation construction',
      'tavern-build': 'Tavern construction',
      'ranch-build': 'Ranch construction',
      'loom-build': 'Weaving workshop construction',
    } satisfies Record<BuildId, string>,
    /** 构件读值：键要覆盖所有 PartId，漏一个类型检查就报错 */
    parts: {
      'tent-living': 'Refined tent',
      'tent-home': 'Home tent',
      'tent-mini': 'Mini tent',
      'tent-tall': 'Tall tent',
      'tent-round': 'Round tent',
      'tent-painted': 'Painted tent',
      'tent-work1': 'Work tent (wide band)',
      'tent-work2': 'Work tent (square window)',
      'tent-work3': 'Work tent (round window)',
      'tent-work4': 'Work tent (high band)',
      'tent-work5': 'Work tent (toothed band)',
      'tent-site': 'Tent frame (site)',
      flagpole: 'Flagpole',
      'flagpole-site': 'Flagpole (furled)',
      totem: 'Totem pole',
      'totem-mask': 'Mask totem',
      'totem-bird': 'Bird totem',
      'totem-ribbons': 'Streamer totem',
      'totem-ring': 'Stone-ring totem',
      'totem-rough': 'Totem pole (rough)',
      campfire: 'Campfire (lit)',
      'campfire-unlit': 'Campfire (unlit)',
      firewood: 'Firewood stack',
      'tripod-pot': 'Tripod pot',
      bundles: 'Travel bundles',
      signpost: 'Signpost',
      'signpost-rough': 'Signpost (boards off)',
      fence: 'Wooden fence',
      'fence-2': 'Fence 2',
      'fence-site': 'Wooden fence (site)',
      'fence-site-2': 'Fence 2 (site)',
      sawhorse: 'Sawhorse',
      'sawhorse-2': 'Sawhorse 2',
      'sawhorse-rough': 'Sawhorse (rough)',
      'sawhorse-rough-2': 'Sawhorse 2 (rough)',
      'log-stack': 'Log stack',
      'log-stack-2': 'Log stack 2',
      'plank-stack': 'Plank stack',
      'plank-stack-2': 'Plank stack 2',
      stump: 'Stump',
      'stump-2': 'Stump 2',
      barrel: 'Barrel',
      'barrel-lying': 'Barrel (lying)',
      fish: 'Fish',
      smoke: 'Smoke column',
    } satisfies Record<PartId, string>,
    /** 构件的二级分类：键要覆盖所有 PartFamily，漏一个类型检查就报错 */
    partFamilies: {
      tents: 'Tents',
      marks: 'Flags & totems',
      fire: 'Fire',
      camp: 'Camp gear',
      wood: 'Woodwork',
      goods: 'Goods & misc',
    } satisfies Record<PartFamily, string>,
    /** 田地读值：键要覆盖所有 FieldId，漏一个类型检查就报错 */
    fields: {
      'berry-field': 'Berry field',
      'corn-field': 'Corn field',
      'wheat-field': 'Wheat field',
      'cabbage-field': 'Cabbage field',
    } satisfies Record<FieldId, string>,
    /** 村民读值：键要覆盖所有 VillagerId 与 CaravanId，漏一个类型检查就报错 */
    villagers: {
      villagers: 'Villager crowd',
      'villagers-walk': 'Walking',
      'villagers-cart': 'Hauling a cart',
      'villagers-chop': 'Chopping wood',
      'villagers-quarry': 'Quarrying',
      'villagers-fish': 'Fishing',
      'villagers-harvest': 'Picking berries',
      'villagers-clay': 'Digging clay',
      'villagers-build': 'Building',
      'villagers-caravan-rest': 'Caravan resting',
      'villagers-caravan-walk': 'Caravan walking',
      'villagers-caravan-camp': 'Caravan camp',
      'sheep-walk': 'Sheep · walking',
      'sheep-graze': 'Sheep · grazing',
      'sheep-rest': 'Sheep · resting',
      'sheep-walk-shorn': 'Shorn sheep · walking',
      'sheep-graze-shorn': 'Shorn sheep · grazing',
      'sheep-rest-shorn': 'Shorn sheep · resting',
    } satisfies Record<VillagerId | CaravanId | SheepId, string>,
    /** 绵羊样张副行：羊毛旺 / 剪过毛 */
    sheepFleece: {
      full: 'Full fleece',
      shorn: 'Shorn',
    } satisfies Record<SheepWool, string>,
    /** 村民样张副行：一格里站了几个人 */
    villagerCrowd: (count: number) => (count === 1 ? '1 villager' : `${count} villagers`),
    /** 商队样张副行：几头驴、几个人 */
    caravanCrew: '2 donkeys, 2 villagers',
    /** 驻扎样张副行：一顶帐、一堆火、几头驴 */
    caravanCampCrew: '1 tent, 1 campfire, 2 donkeys',
    /** 样张副行：几棵树 / 几块石头 */
    trees: (count: number) => `${count} trees`,
    stones: (count: number) => `${count} stones`,
    deposits: (count: number) => `${count} deposits`,

    /** 页头说明：名字 — 地形（地面样张还带数量） */
    note: (name: string, meta: string) => `${name} — ${meta}`,
    /** 三角形用量 */
    triangles: 'Triangles',
    trianglesValue: (count: number) => `Triangles: ${count.toLocaleString('en-US')}`,
    /** 侧栏底部的一句说明 */
    views: 'Four angles: 45°, 135°, 225°, 315°',
    /** 放大 / 还原 */
    zoom: 'Expand',
    restore: 'Restore',
    /** 建造阶段与施工动画切换：只对建筑样张出现 */
    stage: {
      /** 整组的读屏名 */
      label: 'Build stages and animation',
      /** 三档工地阶段 + 施工动画 */
      name: {
        foundation: 'Foundation',
        construction: 'Under construction',
        finished: 'Finished',
        animation: 'Construction animation',
      } satisfies Record<AssetStage, string>,
    },
    /** 田地四茬：只对田地样张出现 */
    crop: {
      /** 整组的读屏名 */
      label: 'Crop stage',
      /** 四茬的名字 */
      name: {
        sown: 'Sown',
        growing: 'Growing',
        ripe: 'Ripe',
        harvested: 'Harvested',
      } satisfies Record<CropStage, string>,
    },
    /** 昼夜切换：现在是白天时，按钮提示切到夜晚 */
    toNight: 'Switch to night',
    toDay: 'Switch to day',
    /** 烟的播 / 停切换：只对有烟的建筑样张出现，按钮提示接下来的动作 */
    smokePlay: 'Play the smoke',
    smokeStop: 'Stop the smoke',
    /** 幼林 / 成林切换：只对树林样张出现，按钮提示接下来的动作 */
    toSaplings: 'Show as saplings',
    toGrownForest: 'Show as grown trees',
  },

  /** 启动页 */
  start: {
    /** logo 的读屏名 */
    logoAria: 'Tent & Ember',
    /** 中文副标题：品牌固定件，两语同值 */
    subtitle: '帐篷与篝火',
    /** logo 下面的一句标语 */
    tagline: 'From one tent to a lighthouse.',
    newGame: 'New Game',
    loadGame: 'Load Game',
    settings: 'Game settings',
    /** 右栏未选 New Game 时的引导句 */
    guide: 'Start a new game to pick your map.',
    seed: 'Seed',
    /** 换种子按钮：只换地图，名字不动 */
    refresh: 'New map',
    refreshHint: 'Reroll the map (keeps the name)',
    mapName: 'Map name',
    randomName: 'Random name',
    randomNameHint: 'Pick a random name (keeps the seed)',
    /** 名字为空、点开始时的红字提示 */
    nameError: 'Please enter a name',
    /** 地形四选一 */
    terrain: {
      label: 'Terrain',
      standard: 'Standard',
      forest: 'Forest',
      lake: 'Lakes',
      stone: 'Rocky',
    },
    start: 'Start',
    loading: 'Loading',
    /** loading 页的随机游戏提示 */
    tips: [
      'Fisheries rest in winter — the lake freezes over.',
      'Build a warehouse to store more resources.',
      'The base camp stores resources; a warehouse stores more.',
      'Carts haul goods to the nearest storage.',
      'Villagers eat regularly; winter also burns wood for warmth.',
      'A building site needs idle villagers to get going.',
      'Villagers head out in the morning and return home in the evening.',
      'Build a residence to house more villagers.',
      'Berry fields ripen in stages — ripe berries go to storage as food.',
      'Place production buildings near trees, rocks or water.',
      'Winter freezes the lake; fish recover under the ice.',
      'Buildings cost wood and stone — the card shows the price.',
      'Click a tile to inspect its terrain and resources.',
      'Trend arrows show whether production is outpacing consumption.',
      'Quarries dig stone near the rocks around them.',
      'Lumberjacks follow the harvest — one tile at a time.',
    ],
    minimapAria: 'Map preview',
    /** 左栏底部的版权与仓库链接 */
    copyright: '© 2026 Tent & Ember',
    github: 'fuxiaohei/tent-and-ember',
    githubUrl: 'https://github.com/fuxiaohei/tent-and-ember',
    githubAria: 'Tent & Ember on GitHub',
  },

  /** 存档 */
  save: {
    save: 'Save',
    load: 'Load',
    /** 载入 modal */
    modalTitle: 'Load game',
    slotManual1: 'Manual save 1',
    slotManual2: 'Manual save 2',
    slotAuto: 'Auto save',
    empty: 'Empty',
    loadAction: 'Load',
    /** 槽行动作与本地文件 */
    export: 'Export',
    loadLocal: 'Load local',
    /** 本地文件不是有效存档 */
    badFile: 'Not a valid save file',
    /** 确认行 */
    confirmHint: 'Loading replaces your current progress.',
    confirm: 'Confirm',
    cancel: 'Cancel',
    /** 手动存档 / 自动存档的顶部提示 */
    saved: 'Saved',
    saveFailed: 'Save failed — browser storage unavailable',
    autoSaved: 'Auto-saved',
  },

  /** 重新开始 */
  restart: {
    saveRestart: 'Save & restart',
    restart: 'Restart',
  },

  /** 设置 */
  settings: {
    /** 设置入口按钮的 tooltip / 读屏名 */
    label: 'Settings',
    title: 'Settings',
    showFps: 'Show FPS',
    seasonWeather: 'Season / Weather',
    music: 'Music',
    sfx: 'Sound effects',
    audioOff: 'Mute',
    audioOn: 'Unmute',
    audioMax: 'Max',
    weatherFlow: 'Weather changes',
    dayNight: 'Day/night cycle',
    /** 开发者模式：地表素材（关 = 回平色填色） */
    terrainSurface: 'Ground surface',
    /** 贴边滚屏：指针贴近画布四边时镜头自动平移 */
    edgePan: 'Edge scroll',
    autoSave: 'Auto-save',
    save: 'Save game',
    load: 'Load game',
    sections: {
      saves: 'Save game',
      audio: 'Audio',
      controls: 'Controls',
      dev: 'Developer mode',
    },
    close: 'Close',
  },

  /** 语种下拉：时间栏与启动页共用 */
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
