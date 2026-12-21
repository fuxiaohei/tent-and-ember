/**
 * 简体中文字典：键与函数参数同 `en.ts` 一一对应（`satisfies Strings` 守着），漏一条类型检查就报。
 *
 * 口径：全角标点；句子里的数字 / 英文前后留一个空格，读数与单位贴着写（`第2/5天`）；
 * toast 用冒号引出原因；地名、人名、`AGE II`、`EXP` 不翻。
 */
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
import type { MilestoneId } from '@src/game/core/balance'
import type { GroundElement } from '@src/game/core/hex/tiles'
import type { Strings } from '@src/strings/en'

export const zhCN = {
  /** 左下角视角工具栏 */
  toolbar: {
    label: '视角控制',
    pan: '平移',
    rotate: '旋转',
    reset: '复位视角',
    zoom: '缩放',
    zoomHint: '缩放（滚轮，0.5×–3×）',
    zoomValue,
    photo: '照片模式',
  },

  /** 右上角调试栏 */
  debug: {
    label: '调试统计',
    fps: 'FPS',
    triangles: '三角形',
    drawcall: '绘制调用',
    fpsValue,
    triangleValue,
    countValue,
  },

  /** 季节下拉：素材页与首页调试栏共用；`winter-snow` 是素材页多出来的一档 */
  season: {
    label: '季节',
    name: { spring: '春', summer: '夏', autumn: '秋', winter: '冬', 'winter-snow': '冬雪' },
  },

  /** 右上角调试栏里的天气下拉 */
  weather: {
    label: '天气',
    name: { sunny: '晴', cloudy: '多云', rain: '雨', snow: '雪' },
    /** 自动档（默认）：天气自己滚；选四档里任一档是钉住 */
    auto: '自动',
    /** 暂停档：定格晴天，下一换天气预告收起 */
    paused: '暂停',
    /** 自动档的下一换天气预告 */
    countdown: (left, name) => `还有 ${left} · ${name}`,
    hours: (value) => `${value} 小时`,
    minutes: (value) => `${value} 分钟`,
  },

  /** 照片模式浮条 */
  photo: {
    label: '照片模式',
    phase: '时段',
    phaseName: { dawn: '清晨', day: '白天', dusk: '黄昏', night: '夜晚' },
    capture: '拍照',
    exit: '退出',
    failed: '存不下照片',
  },

  /** 左下角工具栏的建造按钮 */
  build: {
    label: '建造',
    /** 建造卡第二行，同时是按钮的 tooltip */
    start: '选一块空地开局',
    /** 工地一个工人也没有：地基上方常驻的红色提示 */
    stalled: '没有工人',
    stalledAria: '这座建筑没有工人',
    pausedAria: '生产已暂停',
    /** 建造卡人口图标旁的数字读屏名 */
    peopleAria: (count: number) => `可住 ${count} 人`,
    workersAria: (count: number) => `${count} 个工人`,
    /** 建造菜单里一项费用的读屏名，如 "木头 20" */
    costAria: (name: string, amount: number) => `${name} ${amount}`,
    /** 放置模式上方那条提示的前后两半 */
    hint: '点击地块放置',
    cancel: 'Esc 取消',
    cancelTab: '取消',
    menu: {
      label: '建造菜单',
      tab: { gathering: '采集', food: '食物', production: '生产', home: '居住' },
      blurb: {
        'lumber-camp': '木材与原木',
        sawmill: '木板与锯末',
        quarry: '石料与碎石',
        fishery: '鲜鱼与渔网',
        warehouse: '木箱与木桶',
        market: '买卖与金币',
        smokehouse: '柴火与熏鱼',
        'brick-kiln': '窑火与砖坯',
        workshop: '铁砧与工具',
        plantation: '莓果与幼苗',
        residence: '多几顶帐篷住人',
        'clay-pit': '黏土与砖坯',
        'iron-mine': '金属与矿石',
        'migrant-camp': '路人的歇脚地',
        ranch: '牧野羊群产羊毛',
        loom: '4 羊毛织 1 布',
      },
    },
    /** 工地头顶进度环的读屏名 */
    building: '建造中',
    upgrade: '升级',
    upgradeHint: (exp: number, wood: number, stone: number, food: number) =>
      `EXP ${exp} · 木头 ${wood} · 石头 ${stone} · 食物 ${food}`,
    /** 大营建镇的条件一行：比升营多一项木板 */
    upgradeGreatHint: (exp: number, wood: number, stone: number, food: number, plank: number) =>
      `EXP ${exp} · 木头 ${wood} · 石头 ${stone} · 食物 ${food} · 木板 ${plank}`,
    /** 石造住宅升级的条件一行：只要木石 */
    upgradeResidenceHint: (wood: number, stone: number) => `木头 ${wood} · 石头 ${stone}`,
    upgradeLumber: '升级为林场',
    upgradeQuarry: '升级为石料场',
    upgradeResidence: '升级为石造住宅',
    /** 大营建镇的按钮 */
    upgradeGreat: '建镇',
    /** 升级按钮下方的缺项提示 */
    upgradeNeed: {
      'not-finished': '营地还没建好',
      lumberNotFinished: '伐木场还没建好',
      greatNotFinished: '大营还没建好',
      quarryNotFinished: '采石场还没建好',
      residenceNotFinished: '住宅还没建好',
      experience: (exp: number) => `需要 ${exp} EXP`,
      'no-annex': '营地旁边要有一个空格',
      lumberNoAnnex: '伐木场旁边要有一个空格',
      greatNoAnnex: '大营旁边要有一个空格',
      quarryNoAnnex: '等采集完再升级',
      residenceNoAnnex: '住宅旁边要有一个空格',
      resource: (amount: number, name: string) => `需要 ${amount} ${name}`,
    },
    /** 不能落地的原因 */
    blocked: {
      outside: '出了岛',
      water: '有水挡着',
      trees: '有树挡着',
      stones: '有石头挡着',
      deposits: '有矿挡着',
      occupied: '已经被占用',
      adjacent: '离别的建筑太近',
      'no-trees': '旁边要有树',
      'no-stones': '旁边要有石头',
      'no-iron-ore': '旁边要有铁矿石',
      'no-clay': '旁边要有黏土',
      'no-migrant-camp': '先建好迁移者营地',
      'not-lake': '要建在湖上',
      'no-shore': '要挨着岸',
      'no-lumber-camp': '旁边要有伐木场',
      'market-only': '市场只能有一座',
      'new-land-only': '只能建在新开的土地上',
      'one-per-parcel': '这片土地已有迁移者营地',
      'no-road': '走不到最近的道路',
      unreachable: '从营地走不过去',
      resources: '资源不够',
      field: '有浆果田挡着',
      'no-fields': '没有空地放浆果田',
      'no-meadow': '旁边要有牧野',
      'upgrade-only': '只能用来升级营地',
    },
  },

  /** 左上角时间栏：地图名字 + 时钟 + 日历 + 倍率 */
  timeline: {
    label: '时间控制',
    mapName: '地图名',
    mapNameAria: (value: string) => `地图名 ${value}`,
    clock: '游戏时间 —— 1 秒 = 10 分钟',
    clockAria: (value: string) => `游戏时间 ${value}`,
    clockValue,
    calendar: '日历',
    calendarAria: (value: string) => `日历 ${value}`,
    /** 如 "冬 第2/5天 · 第20年" */
    calendarValue: (season: string, day: number, daysPerSeason: number, year: number) =>
      `${season} 第${day}/${daysPerSeason}天 · 第${year}年`,
    pause: '暂停（空格）',
    resume: '继续（空格）',
    speed: (value: number) => `速度 ${value}×`,
  },

  /** 时间栏下面的资源栏：木头 / 石头 / 食物 / 鱼 / 木板 / 熏鱼 / 金币 */
  resources: {
    label: '资源',
    name: {
      wood: '木头',
      stone: '石头',
      food: '食物',
      fish: '鱼',
      plank: '木板',
      'smoked-fish': '熏鱼',
      coin: '金币',
      clay: '黏土',
      brick: '砖',
      metal: '金属',
      tools: '工具',
      wool: '羊毛',
      cloth: '布',
    },
    trend: { up: '上升', down: '下降', flat: '持平' },
    /** 如 "木头 1.20K，持平" */
    itemAria: (name: string, value: string, trend: string) => `${name} ${value}，${trend}`,
    more: '更多',
    less: '收起',
  },

  /** 调试栏上方的人口栏：经验 / 人口 / 工作 */
  population: {
    group: '小镇状态',
    name: { people: '人口 / 居住容量', jobs: '岗位' },
    peopleAria: (value: string) => `人口 ${value}`,
    jobsAria: (working: string, jobs: string) => `岗位 ${working} / ${jobs}`,
  },

  /** 人口栏最左的经验段 */
  experience: {
    label: '经验',
    /** 条旁的纪元标签 */
    age2: 'AGE II',
    age3: 'AGE III',
    /** tooltip 读数，如 "20 / 40 · 上限 100" */
    hint: (value: string, cap: string, max: string) => `${value} / ${cap} · 上限 ${max}`,
    aria: (value: string, cap: string, max: string) => `经验 ${value} / ${cap}，上限 ${max}`,
    /** 变动 toast：六类各一句，带实际生效的变动量；里程碑那条在 `goals.toast` */
    toast: {
      camp: (delta: number) => `经验 ${signedDelta(delta)}：放下营地`,
      daily: (delta: number) => `经验 ${signedDelta(delta)}：平安度过一天`,
      starve: (delta: number) => `经验 ${signedDelta(delta)}：断粮`,
      upkeep: (delta: number) => `经验 ${signedDelta(delta)}：欠维护费`,
      market: (delta: number) => `经验 ${signedDelta(delta)}：市场建成`,
      tech: (delta: number) => `经验 ${signedDelta(delta)}：解锁科技`,
      festival: (delta: number) => `经验 ${signedDelta(delta)}：节庆`,
      petition: (delta: number) => `经验 ${signedDelta(delta)}：实现愿望`,
    },
  },

  /** 时间栏下面的目标条与它展开的日记面板 */
  /** 年度节庆 */
  festival: {
    name: {
      lake: '夏湖祭',
      harvest: '秋丰收市',
    },
    /** D3 早上还没确认就提醒 */
    tomorrow: (name: string) => `明天是${name}，还来得及确认`,
    /** 开席与没办 */
    opened: (name: string) => `${name}开席`,
    missed: '今年的节就这么过了',
    title: '节庆',
    next: (name: string, season: string, day: number) => `下一个节：${name} · ${season}第 ${day} 天`,
    /** 花费清单：`list` 是「食物 ×8、木头 ×4、金币 10」这样的串 */
    cost: (list: string) => `盛办：${list}`,
    /** 确认按钮的两个状态 */
    confirm: '确认',
    confirmed: '已确认',
    /** 花费 / 缺额片行的行首词 */
    costLabel: '盛办',
    shortLabel: '缺',
    /** 资源不够：按钮灰掉，下面红字差额；`list` 是缺额串 */
    short: (list: string) => `缺 ${list}`,
    market: '赶集 ×1.5',
  },

  /** 年景：一年一个，只在所属季生效 */
  omen: {
    name: {
      'cold-spring': '倒春寒',
      'fish-boom': '鱼汛',
      'fish-famine': '鱼荒',
      'autumn-rain': '秋雨连绵',
      'warm-winter': '暖冬',
      'harsh-winter': '严冬',
    },
    /** 换季 toast：下一季有年景就顺带预告，没年景只报季节名 */
    toast: (season, label, name) =>
      label === null || name === null ? `入${season}了` : `入${season}了 · ${label}：${name}`,
    /** 预告里的季节称呼：春/夏/秋/冬 配「天」 */
    thisYear: (season) => `今年${season}天`,
    nextYear: (season) => `明年${season}天`,
    /** 第 1 年开局补报今年年景 */
    opening: (name) => `今年年景：${name}`,
    /** Town 面板小字 */
    townLine: (name, season, active) =>
      `今年年景：${name}（${season}）${active ? ' · 生效中' : ''}`,
  },

  petition: {
    /** 目标条第二行，如「Cora 想要：燻鱼坊 · 还剩 2 天」 */
    want: (name: string, wish: string, left: string) => `${name} 想要：${wish} · 还剩 ${left}`,
    /** 四种愿望的短文案：`building` 那条直接用建筑名 */
    wish: (kind, building) =>
      kind === 'building'
        ? building
        : kind === 'smoked-fish'
          ? '想吃顿熏鱼'
          : kind === 'festival'
            ? '想好好办场节'
            : '想改种玉米',
    /** 还剩多久，如「2 天」 */
    left: (days: number) => `${days} 天`,
    /** 名片「想要」一行 */
    label: '想要',
    /** 三条 toast：提出 / 实现 / 落空 */
    raised: (name: string, wish: string) => `${name} 想要：${wish}`,
    done: (name: string) => `${name} 的愿望实现了`,
    fall: (name: string) => `${name} 的愿望落空了`,
    /** 愿望小泡的读屏名 */
    bubbleAria: '愿望',
  },

  goals: {
    /** 「目标」二字 */
    label: '目标',
    /** 还没放营地 */
    camp: '选一格放下营地',
    /** 放下营地的任务介绍（左栏）：它不在清单里，只在目标条那一段出现 */
    campIntro: [
      '开局 4 个人、一顶帐篷，在空地上选一格落下营地。',
      '落点要走得到水岸、树林与石头边 —— 渔场、伐木场、采石场都从这三样开张。',
      '营地管收货与住人：600 仓储、4 个床位。',
    ],
    /** 本纪元的里程碑都达成后的收尾句 */
    age: {
      1: '经验攒满就能升级营地',
      2: '经验攒满就能建镇',
      3: '完成 AGE III 目标就能建城',
    },
    /** 建镇之后目标条末尾的日记图标（点开总结弹框）；名字按 age 演进 */
    founded: (age: number) => (age >= 3 ? '小城日记' : '小镇日记'),
    /** AGE III 标题与收尾完成句 */
    age3: {
      title: 'AGE III',
      done: '建城完成',
    },
    /** 二十八条目标名 */
    name: {
      'lumber-camp': '建一座伐木场',
      'first-delivery': '收到第一车货',
      quarry: '建一座采石场',
      fishery: '建一座渔场',
      plantation: '建一座种植园',
      warehouse: '建一座仓库',
      residence: '建一座居住营地',
      'wood-stock': '囤够木头',
      'winter-stock': '备齐过冬的口粮',
      'winter-clean': '平安过冬',
      'grand-festival': '一年一节',
      sawmill: '建一座锯木厂',
      smokehouse: '建一座熏鱼坊',
      'first-trade': '做成第一笔交易',
      'plank-stock': '囤够木板',
      'smoked-stock': '囤够熏鱼',
      'people-grown': '让镇子多住些人',
      'coin-purse': '攒下金币',
      'new-land': '开出第二块土地',
      'migrant-camp': '建一座迁移者营地',
      'clay-pit': '建一座采土场',
      'iron-mine': '建一座采矿场',
      'brick-kiln': '建一座砖窑',
      workshop: '建一座工坊',
      'brick-stock': '囤够石砖',
      'tool-stock': '囤够工具',
      'stone-residence': '建一座石院居所',
      machinery: '研究机械科技',
    },
    /** 二十八条目标介绍：左栏逐行摆，1~3 行短句，只写事实 */
    intro: {
      'lumber-camp': [
        '落在树林旁的空地，2 个工人，20 木起。',
        '白天每游戏小时产 1 木头，夜里减半。',
        '木头供建造、锯木厂与冬天的柴火；能升级成林场，「植树」科技让它可以补种树。',
      ],
      'first-delivery': [
        '产地攒够 10 件，小车装一车运回仓储，到货进资源栏。',
        '第一车货送到即达成。',
      ],
      quarry: [
        '落在石头旁的空地，2 个工人，40 木起。',
        '白天每 2 游戏小时产 1 石头，是伐木场的一半。',
        '石头是建造与升级的主料；「石料场」科技让它可以升级成石料场。',
      ],
      fishery: [
        '挨着水岸落，2 个工人，20 木起。',
        '白天每游戏小时 1 条鱼；水面鱼量有限，捕过要等恢复，冬天结冰不产。',
        '鱼是口粮，也能进熏鱼坊做成熏鱼。',
      ],
      plantation: [
        '2 个工人，30 木 10 石起。',
        '田里种浆果、玉米、包菜、小麦，按季收；后三种要先买「玉米」「包菜」「小麦」科技。',
        '产出食物口粮。',
      ],
      warehouse: [
        '1 个工人，50 木 10 石起。',
        '提供 1200 仓储上限，与营地的仓储合计使用。',
      ],
      residence: [
        '40 木起，住 4 人。',
        '买「石院居所」科技后可升级：50 木 50 石，两格 8 床位。',
      ],
      'wood-stock': ['仓储里攒到 150 木头。', '主要靠伐木场、林场产出。'],
      'winter-stock': [
        '冬 D1 一整天内，口粮份数要凑满整冬的消耗。',
        '份数按人口计：食物、鱼各算 1 份，熏鱼 1 件算 3 份。',
      ],
      'winter-clean': [
        '春 D1 回望整个冬天：没断粮、没出事故就算过。',
        '柴火与口粮都要在入冬前备足。',
      ],
      sawmill: [
        '3 个工人，60 木 20 石起。',
        '把木头做成木板；木板是大营升级与卖货的高价值货。',
      ],
      smokehouse: [
        '2 个工人，60 木 10 石起。',
        '把鱼做成熏鱼：1 件算 3 份口粮，是过冬的主力储备。',
      ],
      'first-trade': [
        '商队按年到访，在集市做一笔买卖即达成。',
        '集市 2 个工人，80 木 20 石起；卖货换金币，买货补缺口。',
      ],
      'plank-stock': [
        '仓储里攒到 20 木板。',
        '锯木厂用木头做木板，注意给它留木头。',
      ],
      'smoked-stock': [
        '仓储里攒到 20 件熏鱼。',
        '熏鱼坊把鱼做成熏鱼，1 件顶 3 份口粮。',
      ],
      'people-grown': [
        '镇上人口到 16 人。',
        '床位要够住才有人迁入：营地、居住营地、石院居所都给床位。',
      ],
      'coin-purse': [
        '攒到 100 金币。',
        '主要靠卖给商队货；「税收」科技让镇民每天缴税。',
      ],
      'grand-festival': [
        '办一场节庆即达成。',
        '节庆花粮换心情，镇民心情好干活快。',
      ],
      'new-land': [
        '买「开拓土地」科技，在图上开出第二块地。',
        '新地块各有物产，牧野这类地没有石头。',
      ],
      'migrant-camp': [
        '只建在新土地、每片一座：4 个床位、600 仓储，建造费 120 木，要接路网。',
        '新地上的采土场、采矿场要等它建成才能落。',
      ],
      'clay-pit': [
        '一格、2 个工人，六邻贴着黏土矿点，建造费 80 木 20 石；同片土地要有建成的迁移者营地。',
        '采出黏土进仓储，矿点会采空；黏土喂给砖窑。',
      ],
      'iron-mine': [
        '一格、2 个工人，六邻贴着铁矿矿点，建造费 100 木 20 石；同片土地要有建成的迁移者营地。',
        '采出金属进仓储，矿点会采空；金属喂给工坊。',
      ],
      'brick-kiln': [
        '要先买「砖头」科技；一格、3 个工人，建造费 100 木 50 黏土 50 石。',
        '2 木 + 2 黏土烧 1 石砖，白天 4.5 游戏小时一块。',
        '石砖供建造与卖货，「石板路」科技也要石砖。',
      ],
      workshop: [
        '要先买「工具厂」科技；一格、3 个工人，建造费 120 木 60 石 60 金属。',
        '2 木 + 2 金属打 1 件工具，与砖窑同速。',
        '工具放住址工具架加效率，也进商队订单。',
      ],
      'brick-stock': ['仓储里攒到 40 石砖。', '砖窑烧制，注意给它留木头和黏土。'],
      'tool-stock': ['仓储里攒到 30 件工具。', '工坊打造，注意给它留木头和金属。'],
      'stone-residence': [
        '居住营地升级而来：50 木 50 石，两格 8 床位。',
        '要先买「石院居所」科技。',
      ],
      machinery: ['买下后所有生产效率提升（含采集），是 AGE III 的收尾科技。'],
    } satisfies Record<MilestoneId, readonly string[]>,
    /** 目标条的读屏名：进度与经验各占一段，没有就不带 */
    aria: (text: string, progress: string | null, xp: number | null) =>
      `目标：${text}${progress === null ? '' : `, ${progress}`}${xp === null ? '' : `, +${xp} 经验`}`,
    /** 里程碑达成的 toast */
    toast: (name: string, delta: number) =>
      `目标达成：${name} · 经验 ${signedDelta(delta)}`,
  },

  /** 建镇总结弹框 */
  report: {
    title: '建镇了',
    /** 日期与第几天 */
    founded: (date: string, days: number) => `${date} · 第 ${days} 天`,
    population: '人口',
    populationValue: (people: number) => `${people} 人`,
    buildings: '建筑',
    buildingCount: (name: string, count: number) => `${name} × ${count}`,
    milestones: '里程碑',
    trade: '贸易总额',
    tradeValue: (coins: string) => `${coins} 金币`,
    festivals: '节庆',
    festivalsValue: (count: number) => `${count} 场`,
    departures: '离乡',
    departuresValue: (count: number) => `${count} 人`,
    continue: '继续',
    imageAlt: '建镇纪念图',
    placeholder: '建镇纪念图',
  },

  /** 建城总结弹框 */
  cityReport: {
    title: '建城总结',
    /** 日期与第几天 */
    completed: (date: string, days: number) => `${date} · 第 ${days} 天`,
    population: '人口',
    populationValue: (people: number) => `${people} 人`,
    buildings: '建筑',
    buildingCount: (name: string, count: number) => `${name} × ${count}`,
    milestones: '里程碑',
    trade: '贸易总额',
    tradeValue: (coins: string) => `${coins} 金币`,
    festivals: '节庆',
    festivalsValue: (count: number) => `${count} 场`,
    departures: '离乡',
    departuresValue: (count: number) => `${count} 人`,
    continue: '继续经营',
    imageAlt: '镇子照片',
    placeholder: '镇子照片',
  },

  /** 目标条展开的日记面板；名字按 age 演进（小镇→小城） */
  chronicle: {
    title: (age: number) => (age >= 3 ? '小城日记' : '小镇日记'),
    age1: 'AGE I',
    age2: 'AGE II',
    age3: 'AGE III',
    /** 标题行的计数，如 "5 / 17" */
    count: (done: number, total: number) => `${done} / ${total}`,
    /** 每行的读屏名后缀 */
    done: '已达成',
    pending: '未达成',
    /** 大事记块名 */
    events: '大事记',
    /** 大事记一行的文案 */
    departure: (name: string) => `${name} 离乡了`,
    arrival: (name: string) => `${name} 迁入了`,
  },

  /** 人口消耗短缺提示 */
  consumption: {
    noFood: '没有食物',
    noWood: '没有木头',
    noFoodOrWood: '没有食物和木头',
  },

  /** Town 按钮与小镇面板：小镇吃什么 */
  town: {
    title: '小镇',
    food: {
      label: '食物',
      hint: '小镇吃什么',
      /** 熏鱼的口粮价值提示：份数由面板按数值表传入 */
      value: (parts: number) => `1 条熏鱼按 ${parts} 份食物算`,
      atLeastOne: '至少留一种食物',
    },
    consumption: {
      label: '消耗',
      day: '每天',
      winter: (days: number) => `过冬 · ${days} 天`,
      row: { food: '口粮', wood: '木头', stone: '石头' },
    },
    people: '人口',
    peopleRow: (name, residents, capacity) => `${name}：住户 ${residents} / ${capacity}`,
    peopleSum: (count) => `人口 ${count}`,
    stores: '仓储',
    storesRow: (name, used, capacity) => `${name}：${used} / ${capacity}`,
    storesTotal: '合计',
    storesSum: (used, capacity) => `合计 ${used} / ${capacity}`,
  },

  /** Trade 按钮与面板 */
  trade: {
    /** 商队驻扎在市场边：市场头顶常驻标记的读屏名 */
    aria: '商队可以交易了',
    title: '交易',
    /** 锁着时点了给的提示 */
    locked: {
      noMarket: '先建一座市场',
      noCaravan: '等商队来',
    },
    /** 每步换多少：`20 → 3` */
    rate: (lot: number, price: number) => `${lot} → ${price}`,
    add: '加一批',
    remove: '减一批',
    total: (coins: number) => `+${coins} 金币`,
    /** 卖出 / 买入 页签与买入确认钮 */
    sell: '卖出',
    buy: '买入',
    /** 买入合计：`-9 金币` */
    buyTotal: (coins: number) => `-${coins} 金币`,
    /** 买入整单放不下时的提示 */
    buyFull: '仓库满了',
    /** 订单：一组货的一口价收购单，交易下方 / 科技上方的一块 */
    order: {
      label: '订单',
      /** 一项胶囊：`食物 ×480` */
      item: (name: string, units: number) => `${name} ×${units}`,
      submit: '成交',
      done: '已成交',
      /** 交割的 toast：`订单成交：食物 ×480 + 熏鱼 ×70 · 经验 +5` */
      toast: (parts: string, delta: number) =>
        `订单成交：${parts} · 经验 ${signedDelta(delta)}`,
    },
    tech: {
      label: '科技',
      buy: '购买',
      aria: '科技',
      name: {
        'tree-planting': '植树',
        corn: '玉米',
        tax: '税收',
        'cabbage-head': '包菜',
        'wheat-ear': '小麦',
        'stone-residence': '石院居所',
        bricks: '砖头',
        'dig-stone': '石料场',
        'tool-forge': '工具厂',
        machinery: '机械',
        'stone-roads': '石板路',
        land1: '开拓土地',
        land2: '牧野开地',
      },
      blurb: {
        'tree-planting': '伐木场可以补种树',
        'cabbage-head': '种植园支持包菜田',
        'wheat-ear': '种植园支持小麦田',
        'stone-residence': '居所可以升级成石院居所',
        bricks: '解锁砖窑',
        'dig-stone': '采石场可以升级成石料场',
        'tool-forge': '解锁工坊',
        land1: '解锁第二片地图',
        land2: '解锁第三片地图（牧野）',
      },
      cornBlurb: (percent: number) => `种植园可以种玉米：每块田多产 ${percent}% 食物`,
      taxBlurb: (people: number, coins: number) => `每 ${people} 人每天 ${coins} 金币`,
      /** 机械卡的一句话：全部生产加成从数值表传入 */
      machineryBlurb: (percent: number) => `所有生产效率提升 ${percent}%（含采集）`,
      /** 石板路卡的一句话：路面提速从数值表传入 */
      stoneRoadsBlurb: (percent: number) => `所有道路变成石板路：路面上的行人与推车速度 +${percent}%`,
      /** 读屏名：`购买 植树，花费 木头 100 + 金币 30` */
      buyAria: (name: string, cost: string) => `购买 ${name}，花费 ${cost}`,
    },
  },

  /** 右下角地块信息卡：坐标 + 地形 */
  tile: {
    /** 编号前缀：数值单独放大，所以前缀与数值分开 */
    label: '格',
    separator: ',',
    resources: '资源',
    resourceItem: (name: string, value: string) => `${name} ${value}`,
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
    /** 冬天冻住的湖面：地形值下面补一行淡蓝提示 */
    frozen: '结冰',
    building: '建筑',
    caravan: '商队',
    /** 商队在这一格的状态：白天来访 / 过夜 */
    caravanValue: { resting: '来访', camped: '扎营' },
    crop: '作物',
    cropType: { berry: '浆果', corn: '玉米', cabbage: '包菜', wheat: '小麦' },
    cropValue: (crop: string, stage: string) => `${crop} · ${stage}`,
    /** 这一格是补种的幼林：写明是年轻的树，右边给长到几成 */
    youngTrees: '幼林',
    growthValue,
    workers: '工人',
    noWorkers: '没有工人',
    missingWorkers: (count: number) => `还缺 ${count} 人`,
    inventoryValue,
    /** 产速一行的行名：采石坑按地形挖石的效率 */
    rate: '产速',
    rateValue,
    /** 基础营地这一格的仓储：四种资源合计 / 上限，点开看明细 */
    storage: '库存',
    storageValue: (total: string, capacity: string) => `${total}/${capacity}`,
    storageAria: (name: string, value: string) => `${name}：${value}`,
    /** 采集中的格子：状态行 */
    status: '状态',
    gathering: '采集中',
    paused: '已暂停',
    pause: '暂停',
    resume: '继续',
    /** 暂停 / 恢复按钮的读屏名，如 "暂停伐木场" */
    pauseAria: (building: string, action: string) => `${action}${building}`,
    /** 营地这一格住的人：头像 + 名字 */
    residentsValue: (residents, capacity) => `住户 ${residents} / ${capacity}`,
    /** 居住建筑的工具加成：三类资源数量与住民加成 */
    supplies: '工具加成',
    supplyBonusValue: (percent) => `+${percent}%`,
    luxury: '享受料',
    moodDeltaValue: (delta) => (delta > 0 ? `+${delta}` : delta < 0 ? `-${-delta}` : '+0'),
    commuteHint: '通勤过长——在本块建居所',
    localWarehouseHint: '超出仓库范围——本地建仓',
    /** 地面元素：密林 / 疏林 / 多石 / 少石 */
    element: '地表',
    elementName: {
      'dense-forest': '密林',
      'sparse-forest': '疏林',
      'many-stones': '多石',
      'few-stones': '少石',
      'clay': '黏土',
      'iron-ore': '铁矿石',
    } satisfies Record<GroundElement, string>,
  },

  villager: {
    livesAt: '住在',
    worksAt: '工作',
    idle: '闲着',
    trait: '特质',
    /** 名片上的住址工具架加成来源 */
    supply: '工具加成',
    supplyValue: (percent) => `+${percent}%`,
  },

  /** 名片心情行与「想走」提示（「想走」只是档名描述，没有离乡行为） */
  mood: {
    label: '心情',
    band: {
      cheerful: '开心',
      steady: '平稳',
      low: '低落',
      leaving: '想走',
    },
    leavingNote: '想离开了',
    leavingToast: (name: string) => `${name} 想离开了`,
    /** 走的那刻 toast */
    departToast: (name: string) => `${name} 离乡了`,
    leavingAria: '有村民想离开',
  },

  /** 门外的客人：走到中心等答复的一波人 */
  guests: {
    /** tileinfo 块名 */
    title: '门外新人',
    /** 两颗答复钮 */
    accept: '都收下',
    reject: '都请回',
    /** 到场 toast：`门口来了 2 个人` */
    arrived: (count: number) => `门口来了 ${count} 个人`,
    /** tileinfo 里的剩时提示：`等答复：还剩 9 小时` */
    waiting: (hours: number) => `等答复：还剩 ${hours} 小时`,
    /** 收下一条 toast */
    joined: (name: string) => `${name} 来镇上了`,
    /** 超时 toast */
    gone: '门口的新人等不到答复，走了',
    /** 头顶小泡的读屏名 */
    bubbleAria: '有新人在等答复',
  },

  /** 名片特质行：名字 + 一句说明 */
  traits: {
    name: {
      fisher: '渔手',
      axer: '斧手',
      mason: '石匠',
      'green-thumb': '绿手指',
      handy: '巧手',
      optimist: '乐天',
    },
    blurb: {
      fisher: '渔场产出快 25%',
      axer: '伐木场与林场产出快 25%',
      mason: '采石场产出快 25%',
      'green-thumb': '种植园采摘快 25%',
      handy: '锯木厂与熏鱼坊产出快 25%',
      optimist: '心情不容易低',
    },
  },

  /** 伐木场上交：到营地那一刻的气泡 */
  cart: {
    deliveredAria: (name: string, amount: number) => `送达 ${name} ${amount}`,
  },

  /** 伐木场采集：地块卡与场地头顶标记 */
  harvest: {
    fullAria: '库存已满',
    /** 采集范围里没得采了：按原料给一句 */
    noResource: { wood: '没有树', stone: '没有石头' },
    depletedAria: '附近没有可采的资源了',
    /** 「木头 +4」的读屏名 */
    gatheredAria: (name: string, amount: number) => `${name} +${amount}`,
  },

  /** 素材页：地面元素样张 */
  assets: {
    label: '素材页',
    title: '素材',
    back: '回到 Tent & Ember',
    gallery: '素材列表',
    group: (name: string, count: number) => `${name}（${count}）`,
    groups: {
      terrain: '地表',
      resources: '资源',
      buildings: '建筑',
      parts: '构件',
      fields: '田地',
      villagers: '村民',
    },
    terrain: {
      'grass-tile': '草地',
      'meadow-tile': '野花草甸',
      'forest-tile': '林间地',
      'rocky-tile': '石板地',
      'gravel-tile': '砾石地',
      'flat-tile': '平地',
      'lake-tile': '浅水',
      'deeplake-tile': '深水',
    },
    icons: '图标',
    iconGroups: { general: '一般', resources: '资源', buildings: '建筑', tech: '科技' },
    iconSection: (group: string) => `图标 · ${group}`,
    iconCount: (count: number) => `${count} 个图标`,
    buildings: {
      'base-camp': '营地',
      'grand-camp': '大营地',
      'great-camp': '大帐',
      'lumber-camp': '伐木场',
      'timber-camp': '林场',
      sawmill: '锯木厂',
      warehouse: '仓库',
      market: '市场',
      'caravan-post': '商队驿站',
      'migrant-camp': '迁移者营地',
      'festival-center': '节庆中心',
      quarry: '采石场',
      'stone-yard': '石料场',
      'clay-pit': '采土场',
      'brick-kiln': '砖窑',
      workshop: '工坊',
      'stone-residence': '石院居所',
      'iron-mine': '采矿场',
      fishery: '渔场',
      smokehouse: '熏鱼坊',
      plantation: '种植园',
      residence: '居所',
      tavern: '酒馆',
      ranch: '牧场',
      loom: '织坊',
    },
    /** 施工动画读值：键要覆盖所有 BuildId，漏一个类型检查就报错 */
    builds: {
      'base-camp-build': '营地施工',
      'grand-camp-build': '大营扩建',
      'great-camp-build': '大帐扩建',
      'lumber-camp-build': '伐木场施工',
      'timber-camp-build': '林场扩建',
      'sawmill-build': '锯木厂施工',
      'warehouse-build': '仓库施工',
      'market-build': '市场施工',
      'migrant-camp-build': '迁移者营地施工',
      'quarry-build': '采石场施工',
      'stone-yard-build': '石料场扩建',
      'residence-build': '居所施工',
      'stone-residence-build': '石院居所扩建',
      'festival-center-build': '节庆布场',
      'clay-pit-build': '采土场施工',
      'brick-kiln-build': '砖窑施工',
      'iron-mine-build': '采矿场施工',
      'workshop-build': '工坊施工',
      'fishery-build': '渔场施工',
      'smokehouse-build': '熏鱼坊施工',
      'plantation-build': '种植园施工',
      'tavern-build': '酒馆施工',
      'ranch-build': '牧场施工',
      'loom-build': '织坊施工',
    },
    /** 构件读值：键要覆盖所有 PartId，漏一个类型检查就报错 */
    parts: {
      'tent-living': '精致帐篷',
      'tent-home': '家常帐篷',
      'tent-mini': '小帐',
      'tent-tall': '高帐',
      'tent-round': '圆帐',
      'tent-painted': '彩纹帐',
      'tent-work1': '宽腰带干活帐',
      'tent-work2': '方窗干活帐',
      'tent-work3': '圆窗干活帐',
      'tent-work4': '高腰带干活帐',
      'tent-work5': '齿边干活帐',
      'tent-site': '帐篷工地',
      flagpole: '旗杆',
      'flagpole-site': '旗杆（卷旗）',
      totem: '图腾柱',
      'totem-mask': '面具图腾',
      'totem-bird': '鸟图腾',
      'totem-ribbons': '幡图腾',
      'totem-ring': '石环图腾',
      'totem-rough': '图腾柱（粗坯）',
      campfire: '火塘（点着）',
      'campfire-unlit': '火塘（没点）',
      firewood: '柴堆',
      'tripod-pot': '吊锅三脚架',
      bundles: '行囊堆',
      signpost: '路标桩',
      'signpost-rough': '路标桩（板没钉）',
      fence: '木栏',
      'fence-2': '木栏 2',
      'fence-site': '木栏（工地）',
      'fence-site-2': '木栏 2（工地）',
      sawhorse: '锯木架',
      'sawhorse-2': '锯木架 2',
      'sawhorse-rough': '锯木架（粗坯）',
      'sawhorse-rough-2': '锯木架 2（粗坯）',
      'log-stack': '原木堆',
      'log-stack-2': '原木堆 2',
      'plank-stack': '板堆',
      'plank-stack-2': '板堆 2',
      stump: '树桩',
      'stump-2': '树桩 2',
      barrel: '木桶（带水）',
      'barrel-lying': '卧木桶',
      fish: '鱼',
      smoke: '烟柱',
    },
    /** 构件的二级分类：键要覆盖所有 PartFamily，漏一个类型检查就报错 */
    partFamilies: {
      tents: '帐篷',
      marks: '旗与图腾',
      fire: '火',
      camp: '营地杂件',
      wood: '木作',
      goods: '货具与其它',
    },
    fields: {
      'berry-field': '浆果田',
      'corn-field': '玉米田',
      'wheat-field': '小麦田',
      'cabbage-field': '卷心菜田',
    },
    villagers: {
      villagers: '村民',
      'villagers-walk': '走路',
      'villagers-cart': '推车',
      'villagers-chop': '伐木',
      'villagers-quarry': '采石',
      'villagers-fish': '钓鱼',
      'villagers-harvest': '摘果',
      'villagers-clay': '挖黏土',
      'villagers-build': '建造',
      'villagers-caravan-rest': '商队歇脚',
      'villagers-caravan-walk': '商队赶路',
      'villagers-caravan-camp': '商队扎营',
      'sheep-walk': '绵羊 · 走路',
      'sheep-graze': '绵羊 · 吃草',
      'sheep-rest': '绵羊 · 休息',
      'sheep-walk-shorn': '剪毛羊 · 走路',
      'sheep-graze-shorn': '剪毛羊 · 吃草',
      'sheep-rest-shorn': '剪毛羊 · 休息',
    },
    /** 绵羊样张副行：羊毛旺 / 剪过毛 */
    sheepFleece: {
      full: '羊毛旺盛',
      shorn: '刚剪过毛',
    },
    /** 样张副行：一格里站了几个人 */
    villagerCrowd: (count: number) => `${count} 个村民`,
    caravanCrew: '2 头驮驴、2 个村民',
    caravanCampCrew: '1 顶帐篷、1 处篝火、2 头驮驴',
    /** 样张副行：几棵树 / 几块石头 */
    trees: (count: number) => `${count} 棵树`,
    stones: (count: number) => `${count} 块石头`,
    deposits: (count: number) => `${count} 处矿点`,

    /** 页头说明：名字 —— 地形（地面样张还带数量） */
    note: (name: string, meta: string) => `${name} —— ${meta}`,
    triangles: '三角形',
    trianglesValue: (count: number) => `三角形：${count.toLocaleString('en-US')}`,
    /** 侧栏底部的一句说明 */
    views: '四个角度：45°、135°、225°、315°',
    zoom: '放大',
    restore: '还原',
    /** 建造阶段与施工动画切换：只对建筑样张出现 */
    stage: {
      label: '建造阶段与动画',
      name: { foundation: '地基', construction: '建造中', finished: '建成', animation: '施工动画' },
    },
    /** 田地四茬：只对田地样张出现 */
    crop: {
      label: '作物茬口',
      name: { sown: '已播种', growing: '生长中', ripe: '成熟', harvested: '已收获' },
    },
    /** 昼夜切换：现在是白天时，按钮提示切到夜晚 */
    toNight: '切到夜晚',
    toDay: '切到白天',
    smokePlay: '放烟',
    smokeStop: '停烟',
    toSaplings: '显示幼林',
    toGrownForest: '显示成林',
  },

  /** 启动页 */
  start: {
    logoAria: 'Tent & Ember',
    /** 中文副标题：品牌固定件，两语同值 */
    subtitle: '帐篷与篝火',
    tagline: '从一顶帐篷，到一座灯塔。',
    newGame: '新游戏',
    loadGame: '载入游戏',
    settings: '游戏设置',
    /** 右栏未选 New Game 时的引导句 */
    guide: '点「新游戏」挑一张地图。',
    seed: '种子',
    /** 换种子按钮：只换地图，名字不动 */
    refresh: '换一张图',
    refreshHint: '重新生成地图（名字不变）',
    mapName: '地图名',
    randomName: '随机地名',
    randomNameHint: '随机换一个地名（不影响种子）',
    /** 名字为空、点开始时的红字提示 */
    nameError: '请输入名字',
    /** 地形四选一 */
    terrain: {
      label: '地形',
      standard: '标准',
      forest: '多林',
      lake: '多湖',
      stone: '多石',
    },
    start: '开始',
    loading: '加载中',
    /** loading 页的随机游戏提示 */
    tips: [
      '渔场冬天歇工 —— 湖面结冰了。',
      '建一座仓库能存更多资源。',
      '营地能存资源，仓库存得更多。',
      '推车会把货物送到最近的仓库。',
      '村民按时吃饭，冬天还要烧木头取暖。',
      '工地要有闲着的村民才会动工。',
      '村民早上出门，傍晚回家。',
      '建居所能住下更多村民。',
      '浆果田一茬茬成熟，熟了的浆果会作为食物送进仓库。',
      '把生产建筑放在树、石头或水边。',
      '冬天湖面结冰，鱼在冰下慢慢恢复。',
      '建筑要花木头和石头，卡片上写着价钱。',
      '点一下地块，看它的地形和资源。',
      '趋势箭头表示生产与消费相抵后的方向。',
      '采石场开采周围的石头。',
      '伐木工跟着采伐走，一次一格。',
    ],
    minimapAria: '地图预览',
    /** 左栏底部的版权与仓库链接 */
    copyright: '© 2026 Tent & Ember',
    github: 'fuxiaohei/tent-and-ember',
    githubUrl: 'https://github.com/fuxiaohei/tent-and-ember',
    githubAria: 'Tent & Ember 的 GitHub',
  },

  /** 存档 */
  save: {
    save: '保存',
    load: '读取',
    modalTitle: '载入存档',
    slotManual1: '手动存档 1',
    slotManual2: '手动存档 2',
    slotAuto: '自动存档',
    empty: '没有存档',
    loadAction: '载入',
    /** 槽行动作与本地文件 */
    export: '导出',
    loadLocal: '载入本地文件',
    /** 本地文件不是有效存档 */
    badFile: '这不是有效的存档文件',
    confirmHint: '载入会覆盖当前进度。',
    confirm: '确认',
    cancel: '取消',
    /** 手动存档 / 自动存档的顶部提示 */
    saved: '已保存',
    saveFailed: '保存失败：浏览器存储不可用',
    autoSaved: '已自动保存',
  },

  /** 重新开始 */
  restart: {
    saveRestart: '保存并重开',
    restart: '直接重开',
  },

  /** 设置 */
  settings: {
    label: '设置',
    title: '设置',
    showFps: '显示 FPS',
    seasonWeather: '季节 / 天气',
    music: '音乐',
    sfx: '音效',
    audioOff: '关闭',
    audioOn: '开启',
    audioMax: '最大',
    weatherFlow: '天气变化',
    dayNight: '日夜交替',
    terrainSurface: '地表',
    edgePan: '贴边滚动',
    autoSave: '自动保存',
    save: '保存游戏',
    load: '载入游戏',
    sections: {
      saves: '保存游戏',
      audio: '声音',
      controls: '操作',
      dev: '开发者模式',
    },
    close: '关闭',
  },

  /** 语种下拉：时间栏与启动页共用 */
  lang: {
    label: '语言',
  },

  /** 渲染器起不来时的兜底提示 */
  render: {
    unsupported: '这个浏览器不支持 WebGPU —— 无法渲染场景',
  },
} satisfies Strings
