/**
 * 图标原子：24×24 线性图标。
 *
 * 工具 / 状态图标描边走 `currentColor`，颜色不写死在这里 —— 由外层按钮的 `color` 给；
 * 资源图标（木头 / 石头 / 苹果 / 鱼 / 木板 / 熏鱼 / 金币）自带浅填充 + 深一档描边。
 */
import type { JSX } from 'solid-js'

export interface IconProps {
  readonly size?: number
}

function IconBase(props: IconProps & { children: JSX.Element }) {
  const size = (): number => props.size ?? 18
  return (
    <svg
      viewBox="0 0 24 24"
      width={size()}
      height={size()}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {props.children}
    </svg>
  )
}

/** 平移：四向箭头 */
export function IconPan(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polyline points="5 9 2 12 5 15" />
      <polyline points="9 5 12 2 15 5" />
      <polyline points="15 19 12 22 9 19" />
      <polyline points="19 9 22 12 19 15" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <line x1="12" y1="2" x2="12" y2="22" />
    </IconBase>
  )
}

/** 旋转：顺时针的环形箭头 */
export function IconRotate(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </IconBase>
  )
}

/** 复原：回到默认视角 */
export function IconReset(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </IconBase>
  )
}

/** 重新开始：回转箭头 */
export function IconRestart(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </IconBase>
  )
}

// —— 地形四档（New Game 选图）——

/** 地形·标准：一格六边地块 */
export function IconHex(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 2.8l7.8 4.5v9.4L12 21.2 4.2 16.7V7.3z" />
    </IconBase>
  )
}

/** 地形·多林：大小两棵针叶树 */
export function IconWoods(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M15 3.5l-3.2 5h1.9l-3.6 5.5h9.8l-3.6-5.5h1.9z" />
      <path d="M15 14v4.5" />
      <path d="M7 9.5l-2.4 3.8h1.4L3.3 17.5h7.4l-2.7-4.2h1.4z" />
      <path d="M7 17.5v3" />
    </IconBase>
  )
}

/** 地形·多湖：三道水波 */
export function IconLake(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M2.2 8.1q3.3-2.3 6.6 0q3.3-2.3 6.6 0q3.3-2.3 6.6 0" />
      <path d="M2.2 12.6q3.3-2.3 6.6 0q3.3-2.3 6.6 0q3.3-2.3 6.6 0" />
      <path d="M2.2 17.1q3.3-2.3 6.6 0q3.3-2.3 6.6 0q3.3-2.3 6.6 0" />
    </IconBase>
  )
}

/** 地形·多石：两块圆石 */
export function IconRocks(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M3.5 16c.3-3.8 1.7-6 3.5-6s3.2 2.2 3.5 6z" />
      <path d="M11 16c.4-5 2.1-8 4.5-8s4.1 3 4.5 8z" />
    </IconBase>
  )
}

/** 拍照：机身 + 镜头 */
export function IconCamera(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M21.5 19.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V9a1.5 1.5 0 0 1 1.5-1.5h2.6l1.7-2.7h7.4l1.7 2.7h2.6A1.5 1.5 0 0 1 21.5 9z" />
      <circle cx="12" cy="14" r="3.4" />
    </IconBase>
  )
}

/** 取景·清晨：半阳出地平线，箭头朝上 */
export function IconSunrise(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M8 14q4-5 8 0" />
      <path d="M2.5 18h19" />
      <path d="M12 3v5" />
      <path d="M9.5 5.5 12 3l2.5 2.5" />
    </IconBase>
  )
}

/** 日夜关：日出加一道斜杠（同音乐关的禁制笔法） */
export function IconSunriseOff(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M8 14q4-5 8 0" />
      <path d="M2.5 18h19" />
      <path d="M12 3v5" />
      <path d="M9.5 5.5 12 3l2.5 2.5" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </IconBase>
  )
}

/** 取景·黄昏：半阳落进地平线，箭头朝下 */
export function IconSunset(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M8 14q4-5 8 0" />
      <path d="M2.5 18h19" />
      <path d="M12 3v5" />
      <path d="M9.5 5.5 12 8l2.5-2.5" />
    </IconBase>
  )
}

/** FPS：仪表盘指针 */
export function IconFps(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M4 18a8 8 0 1 1 16 0" />
      <line x1="12" y1="18" x2="16.5" y2="10.5" />
      <circle cx="12" cy="18" r="1.2" />
    </IconBase>
  )
}

/** 三角形数：一个三角形 */
export function IconTriangles(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 4.5 20.5 19.5h-17z" />
    </IconBase>
  )
}

/** drawcall：两张叠放的卡片 */
export function IconDrawcall(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </IconBase>
  )
}

/** 时钟：圆盘 + 时针 / 分针 */
export function IconClock(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3 2" />
    </IconBase>
  )
}

/** 暂停：两条竖杠 */
export function IconPause(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="7" y="5" width="3" height="14" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="14" y="5" width="3" height="14" rx="1.2" fill="currentColor" stroke="none" />
    </IconBase>
  )
}

/** 继续：播放三角 */
export function IconPlay(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M8 5.5 18 12 8 18.5z" fill="currentColor" stroke="none" />
    </IconBase>
  )
}

/** 返回：左向箭头 */
export function IconArrowLeft(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <line x1="20" y1="12" x2="4" y2="12" />
      <polyline points="10 6 4 12 10 18" />
    </IconBase>
  )
}

/** 展开 / 收起：向下箭头 */
export function IconChevron(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polyline points="6 9 12 15 18 9" />
    </IconBase>
  )
}

/** 放大：四角向外 */
export function IconExpand(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polyline points="9 4 4 4 4 9" />
      <polyline points="15 4 20 4 20 9" />
      <polyline points="20 15 20 20 15 20" />
      <polyline points="4 15 4 20 9 20" />
    </IconBase>
  )
}

/** 还原：四角向内 */
export function IconShrink(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polyline points="4 9 9 9 9 4" />
      <polyline points="20 9 15 9 15 4" />
      <polyline points="15 20 15 15 20 15" />
      <polyline points="9 20 9 15 4 15" />
    </IconBase>
  )
}

/** 素材页入口：三层叠放 */
export function IconLayers(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 3 21 8l-9 5-9-5z" />
      <polyline points="3 13 12 18 21 13" />
      <polyline points="3 17.5 12 22.5 21 17.5" />
    </IconBase>
  )
}

/** 地图页：一张折起的地图 */
export function IconMap(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" />
      <path d="M9 4v14" />
      <path d="M15 6v14" />
    </IconBase>
  )
}

/** 春天：一株新芽 */
export function IconSprout(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 21v-8" />
      <path d="M12 13C12 9.7 9.3 7 6 7c0 3.3 2.7 6 6 6z" />
      <path d="M12 11c0-3.3 2.7-6 6-6 0 3.3-2.7 6-6 6z" />
    </IconBase>
  )
}

/** 植树：一株带土的小树苗（彩色，科技卡图标；不复用春天的线性新芽） */
export function IconSapling(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 土堆 */}
      <path
        d="M4.2 19.8c2-1.6 4.6-2.4 7.8-2.4s5.8.8 7.8 2.4c-2.2 1.3-4.8 1.9-7.8 1.9s-5.6-.6-7.8-1.9z"
        fill="#d2ac83"
        stroke="#8a6642"
        stroke-width="1.2"
        stroke-linejoin="round"
      />
      {/* 树干 */}
      <path d="M12 18.8V8.4" stroke="#8c6239" stroke-width="1.8" stroke-linecap="round" />
      {/* 左叶丛 */}
      <path
        d="M11.9 12.6C8.1 13 5.9 10.6 6.2 7.1c3.5-.2 5.9 1.9 5.7 5.5z"
        fill="#94b068"
        stroke="#5f7a42"
        stroke-width="1.3"
        stroke-linejoin="round"
      />
      {/* 右叶丛 */}
      <path
        d="M12.2 10.2c-.3-3.4 1.9-5.7 5.4-5.5.2 3.5-2 5.9-5.4 5.5z"
        fill="#a9c47f"
        stroke="#5f7a42"
        stroke-width="1.3"
        stroke-linejoin="round"
      />
      {/* 顶芽 */}
      <path d="M12 7.2c.1-1.7 1.1-2.8 2.6-2.8" stroke="#5f7a42" stroke-width="1.3" stroke-linecap="round" />
      {/* 旁边新冒的一株 */}
      <path d="M17.9 18.9v-2.6" stroke="#8c6239" stroke-width="1.5" stroke-linecap="round" />
      <path
        d="M17.8 16.4c-1.7 0-2.7-1-2.6-2.7 1.7 0 2.8 1 2.6 2.7z"
        fill="#94b068"
        stroke="#5f7a42"
        stroke-width="1.2"
        stroke-linejoin="round"
      />
    </IconBase>
  )
}

/** 成林：一棵针叶树 */
export function IconTree(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 3.4 6.8 11.4h3.1L5.4 18h13.2l-4.5-6.6h3.1z" />
      <path d="M12 18v3" />
    </IconBase>
  )
}

/** 播种：三条种子落进垄里 */
export function IconSeed(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M2.6 19c3-1.7 6.1-1.7 9.4 0s6.4 1.7 9.4 0" />
      <circle cx="8" cy="12.4" r="1.5" />
      <circle cx="12.6" cy="9.8" r="1.5" />
      <circle cx="16.6" cy="12.8" r="1.5" />
    </IconBase>
  )
}

/** 结果：一枝挂着三颗果 */
export function IconBerry(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 3.4v5.2" />
      <path d="M12 8.6c2.6 0 4.4-1.5 5-3.6" />
      <circle cx="8.7" cy="14.1" r="3.2" />
      <circle cx="15.3" cy="14.1" r="3.2" />
      <circle cx="12" cy="19" r="3.1" />
    </IconBase>
  )
}

/** 收获完：一只空藤筐 */
export function IconBasket(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M4.4 10.6h15.2l-1.7 8.1a1.7 1.7 0 0 1-1.7 1.4H7.8a1.7 1.7 0 0 1-1.7-1.4z" />
      <path d="M8.6 10.6c0-2.5 1.5-4.4 3.4-4.4s3.4 1.9 3.4 4.4" />
      <path d="M8.2 14.3v2.6" />
      <path d="M12 14.3v2.6" />
      <path d="M15.8 14.3v2.6" />
    </IconBase>
  )
}

/** 秋天：一片叶子 */
export function IconLeaf(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M20 4C20 13.4 13.4 20 4 20 4 10.6 10.6 4 20 4z" />
      <path d="M4 20 15 9" />
    </IconBase>
  )
}

/** 晴天：太阳 */
export function IconSun(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <circle cx="12" cy="12" r="4" />
      <line x1="12" y1="2" x2="12" y2="4.5" />
      <line x1="12" y1="19.5" x2="12" y2="22" />
      <line x1="2" y1="12" x2="4.5" y2="12" />
      <line x1="19.5" y1="12" x2="22" y2="12" />
      <line x1="5" y1="5" x2="6.8" y2="6.8" />
      <line x1="17.2" y1="17.2" x2="19" y2="19" />
      <line x1="19" y1="5" x2="17.2" y2="6.8" />
      <line x1="6.8" y1="17.2" x2="5" y2="19" />
    </IconBase>
  )
}

/** 夜晚：月亮 */
export function IconMoon(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </IconBase>
  )
}

/** 多云：两团云 */
export function IconCloud(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M7.5 18a3.5 3.5 0 0 1-.4-6.98A5 5 0 0 1 16.8 9.6 4.2 4.2 0 0 1 16.5 18z" />
      <path d="M13 5.2a5 5 0 0 1 4.3 2.2" />
    </IconBase>
  )
}

/** 天气关：云加一道斜杠（同音乐关的禁制笔法） */
export function IconCloudOff(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M7.5 18a3.5 3.5 0 0 1-.4-6.98A5 5 0 0 1 16.8 9.6 4.2 4.2 0 0 1 16.5 18z" />
      <path d="M13 5.2a5 5 0 0 1 4.3 2.2" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </IconBase>
  )
}

/** 雨与雪图标共用的云 */
const CLOUD_PATH = 'M7.5 15a3.5 3.5 0 0 1-.4-6.98A5 5 0 0 1 16.8 6.6 4.2 4.2 0 0 1 16.5 15z'

/** 雨：云下面几条斜线 */
export function IconRain(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d={CLOUD_PATH} />
      <line x1="8" y1="18" x2="6.9" y2="21" />
      <line x1="12" y1="18" x2="10.9" y2="21" />
      <line x1="16" y1="18" x2="14.9" y2="21" />
    </IconBase>
  )
}

/** 雪：云下面一片六角雪花 */
export function IconSnow(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d={CLOUD_PATH} />
      <line x1="12" y1="17" x2="12" y2="22" />
      <line x1="9.9" y1="17.8" x2="14.1" y2="21.2" />
      <line x1="14.1" y1="17.8" x2="9.9" y2="21.2" />
    </IconBase>
  )
}

/** 选中：对勾 */
export function IconCheck(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polyline points="5 13 9.5 17.5 19 7" />
    </IconBase>
  )
}
/** 建造：一把锤子 */
/** 取消：叉 */
export function IconX(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </IconBase>
  )
}

export function IconHammer(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="6.2" y="3.6" width="11.6" height="5.2" rx="1.4" />
      <path d="M12 8.8v11.6" />
    </IconBase>
  )
}

/** 不能建造：红圆感叹号 */
export function IconAlert(props: IconProps) {
  const size = (): number => props.size ?? 16
  return (
    <svg viewBox="0 0 24 24" width={size()} height={size()} aria-hidden="true">
      <circle cx="12" cy="12" r="9.6" fill="#c1554a" />
      <path d="M12 6.6v6.6" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" />
      <circle cx="12" cy="17.1" r="1.3" fill="#ffffff" />
    </svg>
  )
}

/** 暂停标记：灰圆两竖杠，气泡状态标与红圆感叹号同款 */
export function IconPauseMark(props: IconProps) {
  const size = (): number => props.size ?? 16
  return (
    <svg viewBox="0 0 24 24" width={size()} height={size()} aria-hidden="true">
      <circle cx="12" cy="12" r="9.6" fill="#71717a" />
      <rect x="8.6" y="7.4" width="2.6" height="9.2" rx="1.1" fill="#ffffff" />
      <rect x="12.8" y="7.4" width="2.6" height="9.2" rx="1.1" fill="#ffffff" />
    </svg>
  )
}

/** 愿望标记：金圆白星，气泡状态标同款 */
export function IconWish(props: IconProps) {
  const size = (): number => props.size ?? 16
  return (
    <svg viewBox="0 0 24 24" width={size()} height={size()} aria-hidden="true">
      <circle cx="12" cy="12" r="9.6" fill="#e0a83a" />
      <path
        d="M12 6.6l1.7 3.5 3.9.6-2.8 2.7.7 3.8-3.5-1.8-3.5 1.8.7-3.8-2.8-2.7 3.9-.6z"
        fill="#ffffff"
      />
    </svg>
  )
}

/** 镇志：一本翻开的册子（工具 / 状态线性图标） */
export function IconChronicle(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 6.5C10.5 5 8.3 4.5 4.8 4.8v12.4c3.3-.3 5.5.2 7 1.7 1.5-1.5 3.7-2 7-1.7V4.8c-3.5-.3-5.7.2-7 1.7z" />
      <path d="M12 6.5v12.4" />
    </IconBase>
  )
}

/** 地基：一根高桩、一根矮桩，中间拉着一条放线 */
export function IconStake(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <line x1="3" y1="19.5" x2="21" y2="19.5" />
      <line x1="7.5" y1="19.5" x2="7.5" y2="6" />
      <line x1="6" y1="6" x2="9" y2="6" />
      <path d="M7.5 7.5 Q12 11 16.5 12.5" />
      <line x1="16.5" y1="12.5" x2="16.5" y2="19.5" />
    </IconBase>
  )
}

/** 帐篷：营地 */
export function IconTent(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 3.5 3.5 20h17z" />
      <path d="M12 10 8.5 20" />
      <path d="M12 10l3.5 10" />
      <path d="M9.5 20h5" />
    </IconBase>
  )
}

/** 木头：两根叠着的圆木 */
export function IconWood(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="3.5" y="12.5" width="17" height="7" rx="3.5" fill="#c99a63" stroke="#8c6239" stroke-width="1.5" />
      <ellipse cx="7" cy="16" rx="2.2" ry="3.5" fill="#e2bd8b" stroke="#8c6239" stroke-width="1.5" />
      <rect x="5.5" y="5" width="15" height="7" rx="3.5" fill="#d8ab72" stroke="#8c6239" stroke-width="1.5" />
      <ellipse cx="9" cy="8.5" rx="2.2" ry="3.5" fill="#e8cd9e" stroke="#8c6239" stroke-width="1.5" />
    </IconBase>
  )
}

/** 石头：一块带切面的石头 */
export function IconStone(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M3.5 16.5 6.5 8.5 12.5 5 19 8 20.5 16.5z" fill="#c4c8cc" stroke="#7d858c" stroke-width="1.5" stroke-linejoin="round" />
      <path d="M6.5 8.5 11 12.5 20.5 16.5" stroke="#7d858c" stroke-width="1.5" stroke-linejoin="round" />
    </IconBase>
  )
}

/** 黏土：暖色土丘 + 干裂纹 */
export function IconClay(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path
        d="M4 18.5c.4-4.6 3.4-7.5 8-7.5s7.6 2.9 8 7.5z"
        fill="#c98b5e"
        stroke="#8c5a35"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M8 13.7c2.2-1.3 4.8-1.4 7.8-.2" stroke="#8c5a35" stroke-width="1.2" />
      <path d="M10.5 10.4c1.1-.5 2.3-.7 3.5-.5" stroke="#e8bd8d" stroke-width="1.2" />
      <path d="M8.5 18.5h7" stroke="#70503b" stroke-width="1.2" stroke-linecap="round" />
    </IconBase>
  )
}

/** 砖：烧好的砖掊了三块，深红的窑变色（黏土的产物） */
export function IconBrick(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="7.6" y="5.8" width="8.8" height="5.6" rx="1.2" fill="#ad4f38" stroke="#7e3524" stroke-width="1.5" />
      <rect x="3.4" y="12.2" width="8.8" height="5.6" rx="1.2" fill="#ad4f38" stroke="#7e3524" stroke-width="1.5" />
      <rect x="11.8" y="12.2" width="8.8" height="5.6" rx="1.2" fill="#ad4f38" stroke="#7e3524" stroke-width="1.5" />
      <path d="M9.8 8.6h4.4M5.6 15h4.4M14 15h4.4" stroke="#7e3524" stroke-width="1.2" stroke-linecap="round" />
    </IconBase>
  )
}

/** 金属工具：铁头木柄的锤子（铁矿的产物） */
export function IconTools(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M9.4 10 15.8 20.6" stroke="#a97c50" stroke-width="2.4" stroke-linecap="round" />
      <rect x="4.6" y="5.4" width="9.6" height="4.6" rx="1.2" fill="#89939f" stroke="#4c5560" stroke-width="1.5" />
      <path d="M12.4 6v3.4" stroke="#4c5560" stroke-width="1.2" stroke-linecap="round" />
    </IconBase>
  )
}

/** 小麦：三支麦穗扎成一束、腰里系着草绳（粮食产物） */
export function IconWheat(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 左右两支 */}
      <g transform="rotate(-16 12 17.6)">
        <path d="M12 3c-1.7 2-2.6 4.1-2.6 6.2 0 2.8.9 5.1 2.6 7.8 1.7-2.7 2.6-5 2.6-7.8 0-2.1-.9-4.2-2.6-6.2z" fill="#e8b44e" stroke="#b07a32" stroke-width="1.3" stroke-linejoin="round" />
        <path d="M12 3.2V1.2" stroke="#b07a32" stroke-width="1.1" stroke-linecap="round" />
      </g>
      <g transform="rotate(16 12 17.6)">
        <path d="M12 3c-1.7 2-2.6 4.1-2.6 6.2 0 2.8.9 5.1 2.6 7.8 1.7-2.7 2.6-5 2.6-7.8 0-2.1-.9-4.2-2.6-6.2z" fill="#e8b44e" stroke="#b07a32" stroke-width="1.3" stroke-linejoin="round" />
        <path d="M12 3.2V1.2" stroke="#b07a32" stroke-width="1.1" stroke-linecap="round" />
      </g>
      {/* 中间一支压在最上 */}
      <path d="M12 2.6c-1.9 2.2-2.9 4.5-2.9 6.8 0 3 1 5.5 2.9 8.3 1.9-2.8 2.9-5.3 2.9-8.3 0-2.3-1-4.6-2.9-6.8z" fill="#e8b44e" stroke="#b07a32" stroke-width="1.3" stroke-linejoin="round" />
      <path d="M9.9 9.4 12 10.5l2.1-1.1M10.1 12.8 12 13.8l1.9-1" stroke="#b07a32" stroke-width="1" stroke-linecap="round" />
      <path d="M12 2.8V.8" stroke="#b07a32" stroke-width="1.1" stroke-linecap="round" />
      {/* 草绳腰带 */}
      <rect x="7.8" y="15" width="8.4" height="2.8" rx="1.2" fill="#c9a05c" stroke="#8a7350" stroke-width="1.3" />
      {/* 束下的麦秸 */}
      <path d="M9.4 18 7.8 21.6M12 18v3.8M14.6 18l1.6 3.6" stroke="#b07a32" stroke-width="1.6" stroke-linecap="round" />
    </IconBase>
  )
}

/** 卷心菜：浅绿菜心坐在一圈摊开的外叶上（蔬菜产物） */
export function IconCabbage(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 摊开的外叶 */}
      <g fill="#82ab5e" stroke="#4e6f36" stroke-width="1.3">
        <path d="M12 11c-1.5 2.6-1.5 5.6 0 8.4 1.5-2.8 1.5-5.8 0-8.4z" transform="rotate(-52 12 11)" />
        <path d="M12 11c-1.5 2.6-1.5 5.6 0 8.4 1.5-2.8 1.5-5.8 0-8.4z" transform="rotate(-26 12 11)" />
        <path d="M12 11c-1.6 2.8-1.6 6 0 9 1.6-3 1.6-6.2 0-9z" />
        <path d="M12 11c-1.5 2.6-1.5 5.6 0 8.4 1.5-2.8 1.5-5.8 0-8.4z" transform="rotate(26 12 11)" />
        <path d="M12 11c-1.5 2.6-1.5 5.6 0 8.4 1.5-2.8 1.5-5.8 0-8.4z" transform="rotate(52 12 11)" />
      </g>
      {/* 菜心 */}
      <circle cx="12" cy="10.4" r="5.8" fill="#cfe0a2" stroke="#5f7a42" stroke-width="1.4" />
      <path d="M12 5.2c-1.6 1.6-2.4 3.3-2.4 5.2M12 5.2c1.6 1.6 2.4 3.3 2.4 5.2" stroke="#7fa65c" stroke-width="1.1" stroke-linecap="round" />
      <circle cx="12" cy="5.4" r="1.1" fill="#a9c97e" stroke="#5f7a42" stroke-width="1" />
    </IconBase>
  )
}

/** 铁矿石：深灰金属块 + 铜色矿点 */
export function IconIronOre(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path
        d="M3.5 16.5 6.5 9l5-2 5 2.5 3 6.5-5 3z"
        fill="#5b6470"
        stroke="#3f4652"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="m6.5 9 4.5 4 5.5-1.5M11 13l.5 6.5" stroke="#3f4652" stroke-width="1.2" />
      <path
        d="m15 15.5 2.5-2 3 2.5-1.5 2.5z"
        fill="#b6673f"
        stroke="#8c4a2d"
        stroke-width="1.2"
        stroke-linejoin="round"
      />
    </IconBase>
  )
}

/** 金属：两摞铁锭（铁矿的产物） */
export function IconMetal(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="4.6" y="16.2" width="14.8" height="3.8" rx="1" fill="#6d7783" stroke="#4c5560" stroke-width="1.5" />
      <rect x="7.6" y="10.2" width="8.8" height="3.8" rx="1" fill="#89939f" stroke="#4c5560" stroke-width="1.5" />
      <path d="M9 12.1h6" stroke="#4c5560" stroke-width="1.2" stroke-linecap="round" />
    </IconBase>
  )
}

/** 食物：苹果 */
export function IconApple(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path
        d="M12 8.2c-1.2-1.1-2.9-1.6-4.6-1.3C5 7.3 3.6 9.9 4 13c.4 3.3 2.3 6.6 4.3 7.5 1.3.6 2.2-.3 3.7-.3s2.4.9 3.7.3c2-.9 3.9-4.2 4.3-7.5.4-3.1-1-5.7-3.4-6.1-1.7-.3-3.4.2-4.6 1.3z"
        fill="#e2635a"
        stroke="#b03f34"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M12 8.2V5" stroke="#8c6239" stroke-width="1.5" stroke-linecap="round" />
      <path d="M12 5.6c1.4-1.9 3.2-2 3.9-1 .7 1-.8 2.5-2.4 2.5-.8 0-1.5-.6-1.5-1.5z" fill="#94b068" stroke="#5f7a42" stroke-width="1.2" stroke-linejoin="round" />
    </IconBase>
  )
}

/** 玉米：金黄玉米棒 + 两片叶，科技卡的玉米图标 */
export function IconCorn(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path
        d="M12 3.4c-2.1 0-3.5 1.8-3.5 4.3v8.7c0 2.4 1.4 4.2 3.5 4.2s3.5-1.8 3.5-4.2V7.7c0-2.5-1.4-4.3-3.5-4.3z"
        fill="#f2c14e"
        stroke="#b07a32"
        stroke-width="1.4"
      />
      <path
        d="M8.7 8.2C6.3 8 4.8 9.5 4.4 12c-.4 2.2.8 3.8 2.9 4.4"
        fill="#94b068"
        stroke="#5f7a42"
        stroke-width="1.4"
        stroke-linecap="round"
      />
      <path
        d="M15.3 8.2c2.4-.2 3.9 1.3 4.3 3.8.4 2.2-.8 3.8-2.9 4.4"
        fill="#94b068"
        stroke="#5f7a42"
        stroke-width="1.4"
        stroke-linecap="round"
      />
      <path
        d="M9.7 7.4h4.6M9.2 11.1h5.6M9.2 14.8h5.6M9.7 18.4h4.6"
        stroke="#b07a32"
        stroke-width="1"
        stroke-linecap="round"
      />
    </IconBase>
  )
}

/** 单支麦穗：沉甸甸的麦穗 + 两片叶（彩色，科技卡图标） */
export function IconWheatEar(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 麦芒 */}
      <path d="M12 2.8V1M10.3 4.4 8.2 2.2M13.7 4.4l2.1-2.2" stroke="#b07a32" stroke-width="1.2" />
      {/* 穗身 */}
      <path
        d="M12 2.8c-1.9 2.2-2.9 4.6-2.9 7 0 3 1 5.6 2.9 8.6 1.9-3 2.9-5.6 2.9-8.6 0-2.4-1-4.8-2.9-7z"
        fill="#e8b44e"
        stroke="#b07a32"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
      {/* 麦粒的缝 */}
      <path d="M9.7 8.4 12 9.5l2.3-1.1M9.7 11.7 12 12.8l2.3-1.1M10 14.9 12 16l2-1.1" stroke="#b07a32" stroke-width="1" stroke-linecap="round" />
      {/* 秆 */}
      <path d="M12 18.4v3" stroke="#8c6239" stroke-width="1.6" stroke-linecap="round" />
      {/* 两片叶 */}
      <path d="M11.9 20c-2.5-.2-4.1 1-4.7 2.8 2.5.2 4.1-1 4.7-2.8z" fill="#94b068" stroke="#5f7a42" stroke-width="1.3" stroke-linejoin="round" />
      <path d="M12.1 20c2.5-.2 4.1 1 4.7 2.8-2.5.2-4.1-1-4.7-2.8z" fill="#94b068" stroke="#5f7a42" stroke-width="1.3" stroke-linejoin="round" />
    </IconBase>
  )
}

/** 菜心：包叶缝分瓣的浅绿菜心 + 两片外叶（彩色，科技卡图标） */
export function IconCabbageHead(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 外叶 */}
      <path d="M8.4 15.6c-2.9.4-4.9 1.9-5.6 4.2 2.9.5 5.1-.9 6-3.2z" fill="#94b068" stroke="#5f7a42" stroke-width="1.3" stroke-linejoin="round" />
      <path d="M15.6 15.6c2.9.4 4.9 1.9 5.6 4.2-2.9.5-5.1-.9-6-3.2z" fill="#94b068" stroke="#5f7a42" stroke-width="1.3" stroke-linejoin="round" />
      {/* 菜心 */}
      <circle cx="12" cy="11.4" r="6.6" fill="#c2dd93" stroke="#5f7a42" stroke-width="1.4" />
      {/* 包叶的缝 */}
      <path d="M12 4.8c-2.1 2.4-3.2 4.5-3.2 6.6 0 2.1 1.1 4.2 3.2 6.6M12 4.8c2.1 2.4 3.2 4.5 3.2 6.6 0 2.1-1.1 4.2-3.2 6.6" stroke="#7fa65c" stroke-width="1.1" stroke-linecap="round" />
      {/* 顶心 */}
      <circle cx="12" cy="5.6" r="1.2" fill="#a9c97e" stroke="#5f7a42" stroke-width="1" />
    </IconBase>
  )
}

/** 酿酒：冒泡的木桶（彩色，科技卡图标） */
export function IconBrewing(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 桶身 */}
      <path d="M8 7.6c-1 2.2-1 8.6 0 10.8.4 1.2 1.2 1.8 4 1.8s3.6-.6 4-1.8c1-2.2 1-8.6 0-10.8-.4-1.2-1.2-1.8-4-1.8s-3.6.6-4 1.8z" fill="#c79a68" stroke="#7b5533" stroke-width="1.5" stroke-linejoin="round" />
      {/* 箍与桶板缝 */}
      <path d="M6.6 10c3.4 1.2 7.4 1.2 10.8 0M6.6 16c3.4-1.2 7.4-1.2 10.8 0" stroke="#7b5533" stroke-width="1.3" fill="none" stroke-linecap="round" />
      {/* 桶盖 */}
      <ellipse cx="12" cy="6.4" rx="4" ry="1.6" fill="#d9b98a" stroke="#7b5533" stroke-width="1.3" />
      {/* 酒香气泡 */}
      <circle cx="9.2" cy="3" r="1.3" fill="#f7eeda" stroke="#a1906c" stroke-width="1.1" />
      <circle cx="13.6" cy="2.6" r="1" fill="#f7eeda" stroke="#a1906c" stroke-width="1.1" />
      <circle cx="16.2" cy="4" r="0.8" fill="#f7eeda" stroke="#a1906c" stroke-width="1" />
    </IconBase>
  )
}

/** 鱼 */
export function IconFish(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M3 12c2.8-4 6.6-5.2 9.8-4.3 2.3.7 4 2.2 5.4 4.3-1.4 2.1-3.1 3.6-5.4 4.3-3.2.9-7-.3-9.8-4.3z" fill="#8fc0dc" stroke="#3d6d8c" stroke-width="1.5" stroke-linejoin="round" />
      <path d="M18.2 12 22 8.6v6.8z" fill="#8fc0dc" stroke="#3d6d8c" stroke-width="1.5" stroke-linejoin="round" />
      <circle cx="7.5" cy="10.8" r="1" fill="#2c4a5e" stroke="none" />
    </IconBase>
  )
}

/** 木板：两块叠着的木板 */
export function IconPlank(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="3" y="12.4" width="18" height="6.6" rx="1.6" fill="#d8ab72" stroke="#8c6239" stroke-width="1.5" />
      <path d="M6 15.7h4M13 15.7h5" stroke="#8c6239" stroke-width="1.2" stroke-linecap="round" />
      <rect x="3" y="5" width="18" height="6.6" rx="1.6" fill="#e8cd9e" stroke="#8c6239" stroke-width="1.5" />
      <path d="M8 8.3h5M15.5 8.3h2.5" stroke="#8c6239" stroke-width="1.2" stroke-linecap="round" />
    </IconBase>
  )
}

/** 羊毛：一团扎绳的奶白羊毛卷（绵羊毛色系，与牧场 / 织坊棚同源） */
export function IconWool(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path
        d="M5.4 17.6c-1.5-.1-2.4-1-2.4-2.2 0-1.2.8-2 2-2.2-.3-1.5.5-2.8 1.9-3.4 1.4-.6 2.8-.2 3.6.9.8-1.4 2.3-2.2 3.9-2 1.5.2 2.6 1.2 3 2.6 1.5-.1 2.7.7 3.1 2 .4 1.3-.2 2.5-1.4 3 1.1.1 1.9.9 1.9 2 0 1.2-.9 2.1-2.3 2.1H5.4z"
        fill="#fff7e6"
        stroke="#a68a62"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M7.8 8.8c-.9 1.1-1.1 2.2-.6 3.3M11 7.4c-1 1-1.3 2.2-.9 3.4M15.4 8c-.9 1.1-1.1 2.3-.5 3.4" stroke="#d4b88a" stroke-width="1.1" stroke-linecap="round" fill="none" />
      <path d="M9.4 6.8v12.6M14.6 6.8v12.6" stroke="#8a7350" stroke-width="1.5" stroke-linecap="round" />
      <path d="M12 10.4c1.4-.9 2.8-.9 4.2 0-1.4.9-2.8.9-4.2 0z" fill="#f7ead2" stroke="#a68a62" stroke-width="1" />
    </IconBase>
  )
}

/** 织布：两匹叠好的靛青布，布边压一道亚麻色织纹 */
export function IconCloth(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="3.2" y="11.2" width="17.6" height="8.2" rx="1.8" fill="#4f6f8f" stroke="#334b63" stroke-width="1.5" />
      <path d="M3.8 14.4h16.4" stroke="#eadcba" stroke-width="1.4" />
      <path d="M3.8 17h16.4" stroke="#3d5873" stroke-width="1.1" />
      <rect x="5" y="5.2" width="14.6" height="6.4" rx="1.6" fill="#6485a8" stroke="#334b63" stroke-width="1.5" />
      <path d="M5.6 8.4h13.4" stroke="#eadcba" stroke-width="1.4" />
      <path d="M17.4 5.4c1.7.2 2.4 1.3 2.1 2.7-.2 1.1-1 1.9-2 2.2" fill="none" stroke="#334b63" stroke-width="1.4" stroke-linecap="round" />
    </IconBase>
  )
}

/** 熏鱼：熏成珀色的鱼，头顶一缕烟 */
export function IconSmokedFish(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M3 13.8c2.8-4 6.6-5.2 9.8-4.3 2.3.7 4 2.2 5.4 4.3-1.4 2.1-3.1 3.6-5.4 4.3-3.2.9-7-.3-9.8-4.3z" fill="#d99a5b" stroke="#8c5a2b" stroke-width="1.5" stroke-linejoin="round" />
      <path d="M18.2 13.8 22 10.4v6.8z" fill="#d99a5b" stroke="#8c5a2b" stroke-width="1.5" stroke-linejoin="round" />
      <circle cx="7.5" cy="12.6" r="1" fill="#5c3a1e" stroke="none" />
      <path d="M9 7c1.6-1.2 1.6-2.4 0-3.6M13.5 6.5c1.6-1.2 1.6-2.4 0-3.6" stroke="#a1a1aa" stroke-width="1.4" stroke-linecap="round" />
    </IconBase>
  )
}

/** 酒：布封扎绳的陶酒壶 */
export function IconAlcohol(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 壶身 */}
      <path d="M7.8 11.4c0-2.6 1.7-4 4.2-4s4.2 1.4 4.2 4v3.6c0 2.7-1.8 4.4-4.2 4.4s-4.2-1.7-4.2-4.4z" fill="#dba86f" stroke="#8c5a2b" stroke-width="1.5" stroke-linejoin="round" />
      {/* 壶颈与口沿 */}
      <path d="M10.1 7.6V5.4h3.8v2.2" fill="#dba86f" stroke="#8c5a2b" stroke-width="1.5" stroke-linejoin="round" />
      {/* 布封与扎绳 */}
      <path d="M10.6 3.2h2.8v2.2h-2.8z" fill="#c9b069" stroke="#8c5a2b" stroke-width="1.3" stroke-linejoin="round" />
      <path d="M9.8 5.4h4.4" stroke="#8c5a2b" stroke-width="1.5" stroke-linecap="round" />
      {/* 提把 */}
      <path d="M16.2 9.4c1.9.2 3 1.4 2.8 3-.2 1.5-1.2 2.4-2.9 2.6" fill="none" stroke="#8c5a2b" stroke-width="1.5" stroke-linecap="round" />
      {/* 酒线 */}
      <path d="M10 14c1.3.7 2.7.7 4 0" stroke="#b9713d" stroke-width="1.2" stroke-linecap="round" />
    </IconBase>
  )
}

/** 金币：外圈 + 内圈 + 一颗小星 */
export function IconCoin(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <circle cx="12" cy="12" r="8.2" fill="#f6c453" stroke="#b9863f" stroke-width="1.5" />
      <circle cx="12" cy="12" r="4.8" fill="#f9d98c" stroke="#b9863f" stroke-width="1.2" />
      <path d="M12 9.6l.8 1.6 1.6.8-1.6.8-.8 1.6-.8-1.6-1.6-.8 1.6-.8z" fill="#b9863f" stroke="none" />
    </IconBase>
  )
}

/** 税收：束口钱袋，袋口露出一枚金币（彩色，科技卡图标） */
export function IconTax(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 袋口后面的金币 */}
      <circle cx="12" cy="9.6" r="2.9" fill="#f6c453" stroke="#b9863f" stroke-width="1.3" />
      <path d="M12 8l.7 1.1 1.1.7-1.1.7-.7 1.1-.7-1.1-1.1-.7 1.1-.7z" fill="#b9863f" stroke="none" />
      {/* 袋身 */}
      <path
        d="M9.5 11.4c-1.7 1.6-2.7 3.5-2.7 5.3 0 2.3 2.3 3.7 5.2 3.7s5.2-1.4 5.2-3.7c0-1.8-1-3.7-2.7-5.3z"
        fill="#c07a5c"
        stroke="#8f4c2f"
        stroke-width="1.3"
        stroke-linejoin="round"
      />
      {/* 扎绳与两根垂下的绳头 */}
      <path d="M8.7 11.8c1 .9 2 1.3 3.3 1.3s2.3-.4 3.3-1.3" stroke="#8a7350" stroke-width="1.3" />
      <path d="M9 11.6c-.9-.1-1.5-.5-1.8-1.2M15 11.6c.9-.1 1.5-.5 1.8-1.2" stroke="#8a7350" stroke-width="1.2" fill="none" />
    </IconBase>
  )
}

/** 解锁地图 I：旗子插在新地块上（彩色，科技卡图标） */
export function IconLand(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 新地块 */}
      <path
        d="M5 12l3.5-6.1h7L19 12l-3.5 6.1h-7z"
        fill="#9cbd63"
        stroke="#5f7a42"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
      {/* 旗杆与旗 */}
      <path d="M12 15.6V4.2" stroke="#8c6239" stroke-width="1.6" stroke-linecap="round" />
      <path
        d="M12 4.4h4.6l-1.2 1.9 1.2 1.9H12z"
        fill="#c0654c"
        stroke="#8f4c2f"
        stroke-width="1.1"
        stroke-linejoin="round"
      />
    </IconBase>
  )
}

/** 石板路：向远处收窄的灰色石板路，路面分块砌缝（彩色，科技卡图标） */
export function IconStoneRoad(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 路基 */}
      <path
        d="M4.4 20.6 8.6 4.4h6.8l4.2 16.2z"
        fill="#b0a594"
        stroke="#6f6659"
        stroke-width="1.3"
        stroke-linejoin="round"
      />
      {/* 两侧草沿 */}
      <path d="M4.4 20.6 8.6 4.4 7.2 4.4 2.8 20.6zM19.6 20.6 15.4 4.4h1.4l4.4 16.2z" fill="#9cbd63" stroke="none" />
      {/* 石板与砌缝 */}
      <path d="M7.3 17.4h9.4M6.1 14.2h11.8M8.8 11h6.4M8.8 11 7.3 17.4M15.2 11l1.5 6.4M11.6 11v3.2M7.7 14.2l-.4 3.2M16.3 14.2l.4 3.2" stroke="#756b5c" stroke-width="1.1" stroke-linecap="round" />
      <path d="M8.8 7.2h6.4M8.8 11V7.2M15.2 11V7.2" stroke="#756b5c" stroke-width="1.05" stroke-linecap="round" />
      <path d="M8.4 18.1h1.8M13.2 14.8h2M10.3 11.7h1.4" stroke="#d6cbb2" stroke-width="1.2" stroke-linecap="round" />
    </IconBase>
  )
}

/** 石院居所：红瓦坡顶的石砌小屋，砌缝拱门小窗，墙前一截石院墙（彩色，科技卡图标） */
export function IconStoneResidence(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 红瓦坡顶 */}
      <path
        d="M3.4 11.6 11.2 5l7.8 6.6z"
        fill="#c0654c"
        stroke="#8f4c2f"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
      {/* 石墙屋身与砌缝 */}
      <rect x="5.4" y="11.4" width="11.6" height="8.2" rx="1.1" fill="#c4c8cc" stroke="#7d858c" stroke-width="1.4" />
      <path d="M5.4 15.5h11.6M9.2 11.5v4M13.4 15.5v4" stroke="#7d858c" stroke-width="1.1" />
      {/* 拱门与窗 */}
      <path d="M9.6 19.6v-3.6a1.7 1.7 0 0 1 3.4 0v3.6z" fill="#a97c50" stroke="#8c6239" stroke-width="1.2" stroke-linejoin="round" />
      <rect x="13.8" y="12.6" width="2.6" height="2.4" rx="0.6" fill="#e8cd9e" stroke="#8c6239" stroke-width="1.1" />
    </IconBase>
  )
}

/** 砖窑烧砖：两块砖坯顶上一簇火（彩色，科技卡图标） */
export function IconBrickKiln(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 火 */}
      <path
        d="M12 2.8c1.3 1.6 2 2.6 2 3.6 0 1.2-.9 2-2 2s-2-.8-2-2c0-1 .7-2 2-3.6z"
        fill="#ff7a33"
        stroke="#d14e2a"
        stroke-width="1"
        stroke-linejoin="round"
      />
      <path d="M12 6.8c.5-.7.8-1.1.8-1.6 0-.5-.3-.9-.8-1.5-.5.6-.8 1-.8 1.5 0 .5.3.9.8 1.6z" fill="#ffd06b" stroke="none" />
      {/* 两块砖坯 */}
      <rect x="3.8" y="13.8" width="8" height="5.4" rx="1.3" fill="#c07a5c" stroke="#8f4c2f" stroke-width="1.3" />
      <rect x="12.2" y="13.8" width="8" height="5.4" rx="1.3" fill="#c07a5c" stroke="#8f4c2f" stroke-width="1.3" />
      <rect x="8" y="8" width="8" height="5.4" rx="1.3" fill="#d98d68" stroke="#8f4c2f" stroke-width="1.3" />
    </IconBase>
  )
}

/** 铁器造工具：锤子敲着一块铁锭（彩色，科技卡图标） */
export function IconToolForge(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 铁锭 */}
      <path
        d="M4.6 19.2l1.9-3.4h11l1.9 3.4z"
        fill="#7a8490"
        stroke="#4c5560"
        stroke-width="1.3"
        stroke-linejoin="round"
      />
      {/* 锤柄与锤头 */}
      <path d="M7.4 14.2 13.2 8.4" stroke="#a97c50" stroke-width="2.2" stroke-linecap="round" />
      <rect
        x="11.2"
        y="5.2"
        width="6.4"
        height="3.8"
        rx="1"
        fill="#89939f"
        stroke="#4c5560"
        stroke-width="1.3"
        transform="rotate(45 14.4 7.1)"
      />
    </IconBase>
  )
}

/** 机械：一大一小两个咬合的齿轮（彩色，科技卡图标） */
export function IconMachinery(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 大齿轮 */}
      <g fill="#9aa5b1" stroke="#55616e" stroke-width="1.2" stroke-linejoin="round">
        <rect x="10.6" y="2.6" width="2.8" height="4" rx="0.7" />
        <rect x="10.6" y="11.8" width="2.8" height="4" rx="0.7" />
        <rect x="5.4" y="7.8" width="4" height="2.8" rx="0.7" />
        <rect x="14.6" y="7.8" width="4" height="2.8" rx="0.7" />
        <rect x="10.6" y="2.6" width="2.8" height="4" rx="0.7" transform="rotate(45 12 9.2)" />
        <rect x="10.6" y="11.8" width="2.8" height="4" rx="0.7" transform="rotate(45 12 9.2)" />
        <rect x="5.4" y="7.8" width="4" height="2.8" rx="0.7" transform="rotate(45 12 9.2)" />
        <rect x="14.6" y="7.8" width="4" height="2.8" rx="0.7" transform="rotate(45 12 9.2)" />
        <circle cx="12" cy="9.2" r="4.6" />
        <circle cx="12" cy="9.2" r="1.7" fill="#e8eef4" stroke="#55616e" stroke-width="1.1" />
      </g>
      {/* 小齿轮 */}
      <g fill="#c9a06b" stroke="#7b5533" stroke-width="1.1" stroke-linejoin="round">
        <rect x="18.1" y="14" width="2" height="3" rx="0.5" />
        <rect x="18.1" y="20.2" width="2" height="3" rx="0.5" />
        <rect x="15.6" y="17.6" width="3" height="2" rx="0.5" />
        <rect x="19.6" y="17.6" width="3" height="2" rx="0.5" />
        <rect x="18.1" y="14" width="2" height="3" rx="0.5" transform="rotate(45 19.1 18.6)" />
        <rect x="18.1" y="20.2" width="2" height="3" rx="0.5" transform="rotate(45 19.1 18.6)" />
        <rect x="15.6" y="17.6" width="3" height="2" rx="0.5" transform="rotate(45 19.1 18.6)" />
        <rect x="19.6" y="17.6" width="3" height="2" rx="0.5" transform="rotate(45 19.1 18.6)" />
        <circle cx="19.1" cy="18.6" r="2.9" />
        <circle cx="19.1" cy="18.6" r="1" fill="#f3e3c4" stroke="#7b5533" stroke-width="0.9" />
      </g>
    </IconBase>
  )
}

/** 挖石坑：草皮下挖出阶梯石坑，台阶与坑底搁着石头（彩色，科技卡图标） */
export function IconStonePit(props: IconProps) {
  return (
    <IconBase size={props.size}>
      {/* 土层与草皮 */}
      <rect x="1.8" y="5.8" width="20.4" height="14" rx="1.4" fill="#c8b58d" stroke="#8a7f70" stroke-width="1.3" />
      <rect x="1.8" y="5.8" width="20.4" height="3" rx="1.4" fill="#9cbd63" stroke="#5f7a42" stroke-width="1.2" />
      {/* 阶梯坑剖面 */}
      <path
        d="M6.5 5.8v3.6h2.1V15h6.8V9.4h2.1V5.8z"
        fill="#ab9068"
        stroke="#7f6c3a"
        stroke-width="1.3"
        stroke-linejoin="round"
      />
      {/* 坑底的石头 */}
      <ellipse cx="10.6" cy="13.8" rx="1.7" ry="1.1" fill="#b0a594" stroke="#8a7f70" stroke-width="1.1" />
      <ellipse cx="13.7" cy="13.9" rx="1.3" ry="0.9" fill="#b0a594" stroke="#8a7f70" stroke-width="1.1" />
    </IconBase>
  )
}

/** 交易锁着：一把挂锁（线性单色，工具栏一套） */
export function IconLock(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="5.6" y="10.6" width="12.8" height="9.4" rx="2" />
      <path d="M8.4 10.6V7.9a3.6 3.6 0 0 1 7.2 0v2.7" />
    </IconBase>
  )
}

/** 人口：一个人（彩色，身份图标） */
export function IconPeople(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <circle cx="12" cy="7.5" r="3.5" fill="#f2d0b5" stroke="#b5875f" stroke-width="1.5" />
      <path d="M4.5 20.5c0-4.1 3.4-6.5 7.5-6.5s7.5 2.4 7.5 6.5z" fill="#9db8d2" stroke="#5a7a99" stroke-width="1.5" stroke-linejoin="round" />
    </IconBase>
  )
}

/** 工作：锤子（彩色，与线性的 IconHammer 区分开） */
export function IconWork(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect x="6.2" y="3.6" width="11.6" height="5.2" rx="1.4" fill="#c4c8cc" stroke="#7d858c" stroke-width="1.5" />
      <rect x="10.6" y="8.8" width="2.8" height="11.6" rx="1.2" fill="#c99a63" stroke="#8c6239" stroke-width="1.5" />
    </IconBase>
  )
}

/** 经验：五角星（彩色，与人口 / 工作同一挂） */
export function IconExperience(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polygon
        points="12 2.9 14.47 8.8 20.85 9.33 15.99 13.5 17.47 19.72 12 16.4 6.53 19.72 8.01 13.5 3.15 9.33 9.53 8.8"
        fill="#f6c453"
        stroke="#b9863f"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
    </IconBase>
  )
}

export function IconTrendUp(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 19V6" />
      <polyline points="6.5 11.5 12 6 17.5 11.5" />
    </IconBase>
  )
}

/** 趋势平 */
export function IconTrendFlat(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M5 12h14" />
    </IconBase>
  )
}

/** 趋势降 */
export function IconTrendDown(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M12 5v13" />
      <polyline points="6.5 12.5 12 18 17.5 12.5" />
    </IconBase>
  )
}

/** GitHub 品牌标:实心剪影,颜色跟外层 `color` */
export function IconGithub(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={props.size ?? 18}
      height={props.size ?? 18}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  )
}

/** 语种：地球 */
export function IconGlobe(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </IconBase>
  )
}

/** 保存:软盘 */
export function IconSave(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </IconBase>
  )
}

/** 载入:文件夹 */
export function IconLoad(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </IconBase>
  )
}

/** 设置：齿轮 */
export function IconSettings(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </IconBase>
  )
}

/** 最大：向上箭头到顶线 */
export function IconMax(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <line x1="5" y1="5" x2="19" y2="5" />
      <line x1="12" y1="20" x2="12" y2="8" />
      <polyline points="7 13 12 8 17 13" />
    </IconBase>
  )
}

/** 菜单：横线 */
export function IconMenu(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
    </IconBase>
  )
}

/** 音乐：音符 */
export function IconMusic(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </IconBase>
  )
}

/** 音乐关：音符 + 斜杠 */
export function IconMusicOff(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </IconBase>
  )
}

/** 音效：喇叭 + 声波 */
export function IconSound(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M11 5 6 9H2v6h4l5 4z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.5 5.5a9 9 0 0 1 0 13" />
    </IconBase>
  )
}

/** 音效关：喇叭 + 叉 */
export function IconSoundOff(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M11 5 6 9H2v6h4l5 4z" />
      <line x1="16" y1="9" x2="22" y2="15" />
      <line x1="22" y1="9" x2="16" y2="15" />
    </IconBase>
  )
}
