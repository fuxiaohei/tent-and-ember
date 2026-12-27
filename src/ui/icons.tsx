/**
 * 图标原子：24×24 线性图标。
 *
 * 工具 / 状态图标描边走 `currentColor`，颜色不写死在这里 —— 由外层按钮的 `color` 给；
 * 资源图标（木头 / 石头 / 鱼）自带浅填充 + 深一档描边。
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

/** 扩大地图：四角向外 */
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

/** 拍照：机身 + 镜头 */
export function IconCamera(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M21.5 19.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V9a1.5 1.5 0 0 1 1.5-1.5h2.6l1.7-2.7h7.4l1.7 2.7h2.6A1.5 1.5 0 0 1 21.5 9z" />
      <circle cx="12" cy="14" r="3.4" />
    </IconBase>
  )
}

/** 日夜交替：半阳出地平线，箭头朝上 */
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

/** 展开 / 收起：向下箭头 */
export function IconChevron(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <polyline points="6 9 12 15 18 9" />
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

/** 秋天：一片叶子 */
export function IconLeaf(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M20 4C20 13.4 13.4 20 4 20 4 10.6 10.6 4 20 4z" />
      <path d="M4 20 15 9" />
    </IconBase>
  )
}

/** 晴天 / 夏天：太阳 */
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

/** 多云：两团云 */
export function IconCloud(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path d="M7.5 18a3.5 3.5 0 0 1-.4-6.98A5 5 0 0 1 16.8 9.6 4.2 4.2 0 0 1 16.5 18z" />
      <path d="M13 5.2a5 5 0 0 1 4.3 2.2" />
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

/** 雪 / 冬天：云下面一片雪花 */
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

/** 木头：两根叠着的圆木 */
export function IconWood(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <rect
        x="3.5"
        y="12.5"
        width="17"
        height="7"
        rx="3.5"
        fill="#c99a63"
        stroke="#8c6239"
        stroke-width="1.5"
      />
      <ellipse cx="7" cy="16" rx="2.2" ry="3.5" fill="#e2bd8b" stroke="#8c6239" stroke-width="1.5" />
      <rect
        x="5.5"
        y="5"
        width="15"
        height="7"
        rx="3.5"
        fill="#d8ab72"
        stroke="#8c6239"
        stroke-width="1.5"
      />
      <ellipse cx="9" cy="8.5" rx="2.2" ry="3.5" fill="#e8cd9e" stroke="#8c6239" stroke-width="1.5" />
    </IconBase>
  )
}

/** 石头：一块带切面的石头 */
export function IconStone(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path
        d="M3.5 16.5 6.5 8.5 12.5 5 19 8 20.5 16.5z"
        fill="#c4c8cc"
        stroke="#7d858c"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M6.5 8.5 11 12.5 20.5 16.5" stroke="#7d858c" stroke-width="1.5" stroke-linejoin="round" />
    </IconBase>
  )
}

/** 鱼 */
export function IconFish(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <path
        d="M3 12c2.8-4 6.6-5.2 9.8-4.3 2.3.7 4 2.2 5.4 4.3-1.4 2.1-3.1 3.6-5.4 4.3-3.2.9-7-.3-9.8-4.3z"
        fill="#8fc0dc"
        stroke="#3d6d8c"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path
        d="M18.2 12 22 8.6v6.8z"
        fill="#8fc0dc"
        stroke="#3d6d8c"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <circle cx="7.5" cy="10.8" r="1" fill="#2c4a5e" stroke="none" />
    </IconBase>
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

/** 设置：齿轮 */
export function IconSettings(props: IconProps) {
  return (
    <IconBase size={props.size}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </IconBase>
  )
}
