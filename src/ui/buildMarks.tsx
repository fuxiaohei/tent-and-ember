/**
 * 建筑图标：建造卡、建造菜单与素材页 Icons · Buildings 共用的一张 48×48 彩色小图。
 *
 * 一套画法：一块建筑色的圆角底托住中间的家伙什；家伙什先铺色块、再套一圈比填充深一档的描边，
 * 远看是一张有轮廓的小画。帐篷只留给「营地」两座，其余用产出的东西当门面。
 * 底线留 4 格安全区，光从左上来；配色照 `models/kit/palette.ts` 那几档，一档建筑一个底色。
 *
 * 谁配哪张图只写在文末的 `BUILDING_MARKS` 一张表里。
 */
import type { Component, JSX } from 'solid-js'
import type { BuildingId } from '@src/game/core/hex/specimens'
import type { IconProps } from './icons'

/** 48×48 的画框，默认按 60px 正方形显示 */
function Mark(props: IconProps & { readonly children: JSX.Element }) {
  const size = (): number => props.size ?? 60
  return (
    <svg
      viewBox="0 0 48 48"
      width={size()}
      height={size()}
      stroke-linejoin="round"
      stroke-linecap="round"
      aria-hidden="true"
    >
      {props.children}
    </svg>
  )
}

/** 底色块：一档建筑一个色，托住中间的家伙什 */
function Badge(props: { readonly tint: string; readonly children: JSX.Element }) {
  return (
    <>
      <rect x="0" y="0" width="48" height="48" rx="10" fill={props.tint} />
      {props.children}
    </>
  )
}

/** 落地影：物件压在底块上的那片暖褐，深浅与范围全表一致 */
function GroundShadow(props: {
  readonly cx: number
  readonly cy?: number
  readonly rx: number
  readonly ry?: number
}) {
  return (
    <ellipse
      cx={props.cx}
      cy={props.cy ?? 38.6}
      rx={props.rx}
      ry={props.ry ?? 2.2}
      fill="#54403a"
      opacity="0.14"
    />
  )
}

interface TentProps {
  /** 帐篷中轴 */
  readonly x?: number
  /** 落地线 */
  readonly baseY?: number
  readonly scale?: number
}

/** 帐篷本体：画在 baseY 44、x 8~40 的位置，再按参数缩放挪位；每片帆布各自一圈深色描边 */
function Tent(props: TentProps) {
  const x = (): number => props.x ?? 24
  const baseY = (): number => props.baseY ?? 44
  const scale = (): number => props.scale ?? 1
  return (
    <g transform={`translate(${x()} ${baseY()}) scale(${scale()}) translate(-24 -44)`}>
      <path d="M24 12 8 44h9z" fill="#efe0be" stroke="#c3a676" stroke-width="1.5" />
      <path d="M24 12 17 44h4.5z" fill="#dda082" stroke="#bd7a60" stroke-width="1.5" />
      <path d="M24 12 21.5 44h5.2z" fill="#efe0be" stroke="#c3a676" stroke-width="1.5" />
      <path d="M24 12 26.7 44H40z" fill="#b8ccc8" stroke="#8ba49f" stroke-width="1.5" />
      <path d="M13.2 33.5h21.6l2.6 5.2H10.6z" fill="#c07a5d" stroke="#9d5e45" stroke-width="1.5" />
      <path d="M10.6 38.7h26.8L40 44H8z" fill="#ddc69c" stroke="#b5966b" stroke-width="1.5" />
      <path d="M24 24.2 20.5 44h7z" fill="#5a4636" stroke="#3f3227" stroke-width="1.5" />
      <path d="M24 12V5.2" stroke="#8c7450" stroke-width="1.9" />
      <path d="M24.5 5.6 29.4 7.1 24.5 8.6z" fill="#b8583c" stroke="#8f4430" stroke-width="1.4" />
    </g>
  )
}

/** 锯片外圈：圆心固定、齿根与齿尖交替的齿圈路径（手排齿位太容易画歪） */
function sawBladePath(cx: number, cy: number, outer: number, inner: number, teeth: number): string {
  const step = (Math.PI * 2) / (teeth * 2)
  const points: string[] = []
  for (let index = 0; index < teeth * 2; index++) {
    const radius = index % 2 === 0 ? outer : inner
    const angle = -Math.PI / 2 + index * step
    const x = cx + Math.cos(angle) * radius
    const y = cy + Math.sin(angle) * radius
    points.push(`${x.toFixed(2)} ${y.toFixed(2)}`)
  }
  return `M${points.join('L')}Z`
}

/** 营地：草地色底上一顶帐篷 */
export function BaseCampMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#dfeac7">
        <GroundShadow cx={24} cy={41} rx={15} />
        <Tent x={24} baseY={41} scale={0.92} />
      </Badge>
    </Mark>
  )
}

/** 三根断口朝外的圆木码成一摞（伐木场与林场共用） */
function LogStack() {
  return (
    <>
      <rect x="10" y="31" width="27" height="7.4" rx="3.7" fill="#b98a5c" stroke="#8f6238" stroke-width="1.6" />
      <ellipse cx="13.6" cy="34.7" rx="2.6" ry="3.7" fill="#e5c79a" stroke="#8f6238" stroke-width="1.6" />
      <ellipse cx="13.6" cy="34.7" rx="1.1" ry="1.7" fill="#c9a06d" stroke="none" />
      <rect x="11.4" y="23.4" width="24.4" height="6.8" rx="3.4" fill="#a97c50" stroke="#7d5530" stroke-width="1.6" />
      <ellipse cx="15" cy="26.8" rx="2.4" ry="3.4" fill="#e5c79a" stroke="#7d5530" stroke-width="1.6" />
      <ellipse cx="15" cy="26.8" rx="1" ry="1.5" fill="#c9a06d" stroke="none" />
      <rect x="13" y="16" width="21.4" height="6.4" rx="3.2" fill="#b98a5c" stroke="#8f6238" stroke-width="1.6" />
      <ellipse cx="16.4" cy="19.2" rx="2.2" ry="3.2" fill="#e5c79a" stroke="#8f6238" stroke-width="1.6" />
      <ellipse cx="16.4" cy="19.2" rx="0.9" ry="1.4" fill="#c9a06d" stroke="none" />
    </>
  )
}

/** 伐木营地：三根断口朝外的圆木码成一摞 */
export function LumberMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e5d2a9">
        <GroundShadow cx={24} cy={38.4} rx={15} />
        <LogStack />
      </Badge>
    </Mark>
  )
}

/** 锯木厂：立着的圆锯压在两片木板上 */
export function SawmillMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e9d9b6">
        <GroundShadow cx={24} cy={38.4} rx={14} />
        <g transform="rotate(-8 24 21)">
          <path d={sawBladePath(24, 21, 13, 10.8, 12)} fill="#b6bcc4" stroke="#6f767e" stroke-width="1.6" />
          <circle cx="24" cy="21" r="4" fill="#8f959c" stroke="#5f656c" stroke-width="1.5" />
          <circle cx="24" cy="21" r="1.5" fill="#5f656c" stroke="none" />
        </g>
        <rect x="9" y="33.6" width="30" height="4" rx="1.2" fill="#d9b98a" stroke="#a97c50" stroke-width="1.6" />
        <rect x="11.6" y="37.4" width="24.8" height="3.4" rx="1.1" fill="#c79a68" stroke="#a97c50" stroke-width="1.6" />
      </Badge>
    </Mark>
  )
}

/** 采石场：三块码好的石料，顶面留新切面 */
export function QuarryMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#d7d3c8">
        <GroundShadow cx={24} cy={38.6} rx={15} />
        <rect x="8" y="23.4" width="14" height="15" rx="1" fill="#9b948a" stroke="#6f675c" stroke-width="1.6" />
        <rect x="19.4" y="23.4" width="2.6" height="15" fill="#837c71" stroke="#6f675c" stroke-width="1.4" />
        <rect x="8" y="23.4" width="14" height="2.8" rx="0.5" fill="#d8ccb1" stroke="#a99e86" stroke-width="1.4" />
        <rect x="21.8" y="27.6" width="12.2" height="10.8" rx="0.9" fill="#8b8478" stroke="#6f675c" stroke-width="1.6" />
        <rect x="31.4" y="27.6" width="2.6" height="10.8" fill="#746d62" stroke="#6f675c" stroke-width="1.4" />
        <rect x="21.8" y="27.6" width="12.2" height="2.2" rx="0.4" fill="#d8ccb1" stroke="#a99e86" stroke-width="1.4" />
        <rect x="11" y="12.6" width="11.4" height="10.8" rx="0.9" fill="#a8a094" stroke="#6f675c" stroke-width="1.6" />
        <rect x="19.8" y="12.6" width="2.6" height="10.8" fill="#8f877b" stroke="#6f675c" stroke-width="1.4" />
        <rect x="11" y="12.6" width="11.4" height="2.4" rx="0.4" fill="#d8ccb1" stroke="#a99e86" stroke-width="1.4" />
      </Badge>
    </Mark>
  )
}

/** 渔场：水线上一尾鱼 */
export function FisheryMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#cfe4ec">
        <path
          d="M2 36.4c3.8-2.8 7.4-2.8 11 0s7.4 2.8 11 0 7.4-2.8 11 0 7.2 2.8 11 0"
          stroke="#7fb3c8"
          stroke-width="2.6"
          fill="none"
        />
        <ellipse cx="23.4" cy="23.4" rx="11.4" ry="6" fill="#5f93ab" stroke="#3f6d85" stroke-width="1.6" />
        <path d="M33.8 23.4 41.8 18.8v9.2z" fill="#3f6d85" stroke="#31556a" stroke-width="1.5" />
        <path d="M18.6 21.2c1.6-.8 3-1.4 4-2.4" stroke="#3f6d85" stroke-width="1.6" fill="none" />
        <circle cx="16" cy="21.8" r="1.2" fill="#22384a" stroke="none" />
        <ellipse cx="23.4" cy="26.2" rx="7.8" ry="2.4" fill="#8abccf" stroke="none" opacity="0.75" />
      </Badge>
    </Mark>
  )
}

/** 种植园：一丛挂红果的莓秧 */
export function PlantationMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#dbe5c2">
        <GroundShadow cx={24} cy={38.4} rx={15} />
        <path
          d="M10 37.6c-2.8-8 1.6-14.4 8.8-15.8 6.6-1.2 11.6 2.6 12.2 8.4.4 3.6-.2 6.2-1.4 7.4z"
          fill="#6c8f4f"
          stroke="#4c6b39"
          stroke-width="1.6"
        />
        <path
          d="M25.4 37.6c-1.8-6.2 1.8-10.4 7-11 4.6-.6 8 2.8 8 7 0 2-.6 3.4-1.4 4z"
          fill="#7ca95d"
          stroke="#557a41"
          stroke-width="1.6"
        />
        <path d="M16 37.4c.6-4.6 2.6-8 6.2-9.8" stroke="#4c6b39" stroke-width="1.6" fill="none" />
        <circle cx="15" cy="29.4" r="2.4" fill="#c25340" stroke="#96392b" stroke-width="1.4" />
        <circle cx="20.6" cy="24.2" r="2.2" fill="#c25340" stroke="#96392b" stroke-width="1.4" />
        <circle cx="26.4" cy="29.8" r="2.4" fill="#c25340" stroke="#96392b" stroke-width="1.4" />
        <circle cx="32.6" cy="25.4" r="2.2" fill="#d06a50" stroke="#96392b" stroke-width="1.4" />
        <circle cx="36.6" cy="30.6" r="2.4" fill="#c25340" stroke="#96392b" stroke-width="1.4" />
      </Badge>
    </Mark>
  )
}

/** 仓库：一只木箱、一只木桶 */
export function WarehouseMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e3d1b2">
        <GroundShadow cx={24} cy={38.4} rx={15} />
        <rect x="7" y="17.6" width="17" height="20.6" rx="1.4" fill="#c79a68" stroke="#8f6238" stroke-width="1.6" />
        <path d="M15.5 17.6v20.6M7 27.9h17" stroke="#a97c50" stroke-width="2" fill="none" />
        <rect x="25.6" y="22.4" width="15" height="15.8" rx="4.4" fill="#a97c50" stroke="#7d5530" stroke-width="1.6" />
        <path d="M25.6 26.8h15M25.6 33.6h15" stroke="#8a7350" stroke-width="1.8" fill="none" />
        <ellipse cx="33.1" cy="22.4" rx="7.5" ry="1.9" fill="#c79a68" stroke="#7d5530" stroke-width="1.6" />
      </Badge>
    </Mark>
  )
}

/** 市场：条纹遮阳布的摊台，台面摆一枚金币 */
export function MarketMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#eed7a8">
        <GroundShadow cx={24} cy={38.6} rx={15} />
        <rect x="9" y="16.6" width="2.6" height="21.6" fill="#a97c50" stroke="#7d5530" stroke-width="1.5" />
        <rect x="36.4" y="16.6" width="2.6" height="21.6" fill="#a97c50" stroke="#7d5530" stroke-width="1.5" />
        <rect x="6" y="28" width="36" height="3.8" rx="1.2" fill="#c79a68" stroke="#8f6238" stroke-width="1.6" />
        <rect x="12.6" y="24" width="7.4" height="4" rx="0.9" fill="#b98a5c" stroke="#8f6238" stroke-width="1.5" />
        <circle cx="33.6" cy="26" r="2.6" fill="#e7c14f" stroke="#b9863f" stroke-width="1.5" />
        <circle cx="33.6" cy="26" r="1.2" fill="#f2dd8e" stroke="none" />
        <path d="M4.6 11.2h38.8l1.4 5.4H3.2z" fill="#c07a5d" stroke="#9d5e45" stroke-width="1.6" />
        <path
          d="M10.4 11.2h5.2l-.8 5.4h-5.1zM21.4 11.2h5.2v5.4h-5.2zM32.4 11.2h5.2l.8 5.4h-5.2z"
          fill="#f7eeda"
          stroke="#9d5e45"
          stroke-width="1.4"
        />
      </Badge>
    </Mark>
  )
}

/** 熏鱼坊：冒烟的熏炉，炉边挂一条鱼 */
export function SmokehouseMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e4cdb6">
        <GroundShadow cx={24} cy={38.4} rx={15} />
        <path d="M19 19.6c-2.6-3.2 2-4.8-.4-8.4" stroke="#8d8175" stroke-width="2.4" stroke-linecap="round" fill="none" />
        <path d="M26.4 19.2c-2-2.6 1.6-4-.4-7" stroke="#a89d92" stroke-width="2" stroke-linecap="round" fill="none" />
        <rect x="13" y="23.6" width="18" height="14.8" rx="2" fill="#8a6440" stroke="#67482c" stroke-width="1.6" />
        <path d="M10.2 23.6h23.6l-3.4-4.6H13.6z" fill="#a97c50" stroke="#7d5530" stroke-width="1.6" />
        <path d="M34.2 19.4v9.4" stroke="#7d5530" stroke-width="0.9" />
        <ellipse cx="35" cy="31" rx="4.4" ry="2.5" fill="#5f93ab" stroke="#3f6d85" stroke-width="1.5" />
        <path d="M38.8 31 42.8 28.6v4.8z" fill="#3f6d85" stroke="#31556a" stroke-width="1.4" />
      </Badge>
    </Mark>
  )
}

/** 居住营地：一大一小两顶帐篷 */
export function ResidenceMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#ecd5c9">
        <GroundShadow cx={24} cy={38.6} rx={15} />
        <Tent x={34} baseY={38} scale={0.46} />
        <Tent x={19} baseY={38} scale={0.78} />
      </Badge>
    </Mark>
  )
}

/** 酒馆：一只立着的酒桶与一只布封酒坛（产出的酒当门面） */
export function TavernMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e8d3b2">
        <GroundShadow cx={24} cy={38.6} rx={15} />
        {/* 酒桶：鼓身 + 两道箍 + 桶盖 */}
        <path d="M13.6 16.4c-1.5 3.8-1.5 13 0 16.8.5 1.3 2 2 4.2 2s3.7-.7 4.2-2c1.5-3.8 1.5-13 0-16.8-.5-1.3-2-2-4.2-2s-3.7.7-4.2 2z" fill="#a97c50" stroke="#7b5533" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M12.6 21.4c3.4 1.3 8.2 1.3 11.6 0M12.6 28c3.4-1.3 8.2-1.3 11.6 0" stroke="#7b5533" stroke-width="1.4" fill="none" stroke-linecap="round" />
        <ellipse cx="17.8" cy="16" rx="4.2" ry="1.9" fill="#c79a68" stroke="#7b5533" stroke-width="1.5" />
        {/* 酒坛：赤陶鼓身 + 颈 + 布封 */}
        <path d="M27.4 26.6c0-3.2 1.9-5 4.4-5s4.4 1.8 4.4 5c0 2.9-1.7 4.8-4.4 4.8s-4.4-1.9-4.4-4.8z" fill="#c07a5c" stroke="#8a5238" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M29.8 21.8v-2.6h4v2.6" fill="#c07a5c" stroke="#8a5238" stroke-width="1.5" stroke-linejoin="round" />
        <rect x="29.2" y="17.6" width="5.2" height="2.4" rx="1.1" fill="#dcc79c" stroke="#a1906c" stroke-width="1.2" />
      </Badge>
    </Mark>
  )
}

/**
 * 每座建筑一张小图：建造卡、建造菜单与素材页都从这里取；键序就是素材页 Icons · Buildings 的排列。
 * 还没有小图的（大营 / 植树伐木场 / 商队出现点）不在这张表里。
 */
/** 一株补种的小树苗：细干 + 两片叶（林场用） */
function Sprout() {
  return (
    <g>
      <path d="M39 42V27" stroke="#8c6239" stroke-width="2.6" stroke-linecap="round" />
      <path d="M38.8 32.4c-3.8.2-5.9-1.9-5.7-5.2 3.6-.2 5.9 1.7 5.7 5.2z" fill="#94b068" stroke="#5f7a42" stroke-width="1.4" stroke-linejoin="round" />
      <path d="M39.2 28.6c-.2-3.2 1.8-5.3 5.1-5.2.2 3.2-1.8 5.3-5.1 5.2z" fill="#a9c47f" stroke="#5f7a42" stroke-width="1.4" stroke-linejoin="round" />
    </g>
  )
}

/** 篝火：石圈 + 两层火苗（大帐用） */
function Bonfire() {
  return (
    <g>
      <ellipse cx="12.5" cy="41.2" rx="8" ry="2.8" fill="#54403a" opacity="0.14" />
      <circle cx="5.6" cy="40" r="2.3" fill="#b0a594" stroke="#8a7f70" stroke-width="1.3" />
      <circle cx="12" cy="42.4" r="2.3" fill="#b0a594" stroke="#8a7f70" stroke-width="1.3" />
      <circle cx="19" cy="40" r="2.3" fill="#b0a594" stroke="#8a7f70" stroke-width="1.3" />
      <path d="M12.6 39.4c-3.4-1.3-4.8-4.2-3.3-7.5 2 1.2 3.1 2.9 3.4 4.4.8-.7 1.3-1.5 1.6-2.5 1.6 2.2 1.4 4.7-.7 6.2-.7.5-1.5.1-1-.6z" fill="#ff7a33" stroke="#d14e2a" stroke-width="1.3" stroke-linejoin="round" />
      <path d="M12.4 37.2c-1.3-.5-1.8-1.7-1.3-2.9.7.5 1.1 1.1 1.2 1.7.4-.3.7-.7.8-1.2.7 1 .6 2.1-.3 2.9-.3.2-.6 0-.4-.5z" fill="#ffd06b" stroke="none" />
    </g>
  )
}

/** 大营地：主帐旁多了一顶小帐，院子宽了一圈 */
export function GrandCampMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#d5e4bb">
        <GroundShadow cx={24} cy={41} rx={17} />
        <Tent x={12} baseY={41} scale={0.52} />
        <Tent x={29} baseY={41} scale={0.85} />
      </Badge>
    </Mark>
  )
}

/** 大帐：最大的一顶帐，门前一簇大篝火 */
export function GreatCampMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#cddfb2">
        <GroundShadow cx={27} cy={41} rx={17} />
        <Tent x={28} baseY={41} scale={1} />
        <Bonfire />
      </Badge>
    </Mark>
  )
}

/** 林场：一摞圆木旁立着一株补种的小树苗 */
export function TimberCampMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e2d0a4">
        <GroundShadow cx={22} cy={38.4} rx={15} />
        <g transform="translate(-2 4) scale(0.88)">
          <LogStack />
        </g>
        <Sprout />
      </Badge>
    </Mark>
  )
}

/** 商队驿站：一杆琥珀黄旗 + 脚下的标石堆 */
export function CaravanPostMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#ece2c4">
        <GroundShadow cx={24} cy={40.6} rx={13} />
        <rect x="22.4" y="9" width="3" height="32" rx="1.5" fill="#8c6239" stroke="#6c4c28" stroke-width="1.4" />
        <path d="M25 11.5 39 16l-5 4 5 4-14 4.5z" fill="#e0a63c" stroke="#b3801f" stroke-width="1.5" stroke-linejoin="round" />
        <circle cx="15" cy="39" r="3.1" fill="#b0a594" stroke="#8a7f70" stroke-width="1.4" />
        <circle cx="20.6" cy="42" r="2.3" fill="#c1b7a6" stroke="#8a7f70" stroke-width="1.4" />
        <circle cx="11.8" cy="43" r="2" fill="#c1b7a6" stroke="#8a7f70" stroke-width="1.4" />
      </Badge>
    </Mark>
  )
}

/** 节庆中心：两层礼盒压着金缓带，顶上一个蝴蝶结 */
export function FestivalCenterMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#f0d9c0">
        <GroundShadow cx={24} cy={41} rx={15} />
        <rect x="9" y="27" width="30" height="15" rx="2.2" fill="#c0654c" stroke="#8f4430" stroke-width="1.6" />
        <rect x="14" y="13" width="20" height="14" rx="2.2" fill="#f5e8cf" stroke="#c3a676" stroke-width="1.6" />
        <rect x="21.4" y="27" width="5.2" height="15" fill="#e0a63c" stroke="#b3801f" stroke-width="1.3" />
        <rect x="21.4" y="13" width="5.2" height="14" fill="#e0a63c" stroke="#b3801f" stroke-width="1.3" />
        <path d="M24 12.4c-2.2-3-5.4-3.2-5.4-1.1s2.8 2.8 5.4 1.1z" fill="#e0a63c" stroke="#b3801f" stroke-width="1.3" stroke-linejoin="round" />
        <path d="M24 12.4c2.2-3 5.4-3.2 5.4-1.1s-2.8 2.8-5.4 1.1z" fill="#e0a63c" stroke="#b3801f" stroke-width="1.3" stroke-linejoin="round" />
      </Badge>
    </Mark>
  )
}

/** 采土场：几块黏土坷垃 + 一把斜插的铲 */
export function ClayPitMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e2c8ad">
        <GroundShadow cx={23} cy={41} rx={15} />
        <circle cx="14" cy="36" r="7.4" fill="#c98b5e" stroke="#96603a" stroke-width="1.6" />
        <circle cx="25.5" cy="38" r="8.4" fill="#b9784f" stroke="#8a5537" stroke-width="1.6" />
        <circle cx="19.5" cy="28" r="6.6" fill="#d49a69" stroke="#96603a" stroke-width="1.6" />
        <path d="M31 13 37.5 29" stroke="#a97c50" stroke-width="3.2" stroke-linecap="round" />
        <rect x="33.6" y="27" width="8.4" height="10.4" rx="1.6" fill="#8a7f70" stroke="#5d564c" stroke-width="1.5" transform="rotate(18 37.8 32.2)" />
      </Badge>
    </Mark>
  )
}

/** 砖窑：鼓肚的圆窑撑满画面，窑口黑膛带火苗，口边两块砖 */
export function BrickKilnMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e8c8ac">
        <GroundShadow cx={24} cy={41.5} rx={17} />
        <path d="M7 41a17 19 0 0 1 34 0z" fill="#b0765a" stroke="#8d5a42" stroke-width="1.6" />
        <path d="M18 41a5.6 7.4 0 0 1 11.2 0z" fill="#4a382e" stroke="none" />
        <path d="M23.6 41c-1.8-.8-2.5-2.3-1.8-4 1 .6 1.5 1.4 1.7 2.2.5-.4.8-.9 1-1.5.9 1.3.8 2.6-.4 3.5-.3.2-.5 0-.5-.2z" fill="#ff7a33" stroke="#d14e2a" stroke-width="1.1" stroke-linejoin="round" />
        <rect x="29.4" y="31" width="10" height="5.2" rx="1.1" fill="#c0654c" stroke="#8f4430" stroke-width="1.4" transform="rotate(-8 34 33)" />
        <rect x="30.6" y="36.6" width="9.2" height="4.6" rx="1.1" fill="#c0654c" stroke="#8f4430" stroke-width="1.4" transform="rotate(4 35 39)" />
      </Badge>
    </Mark>
  )
}

/** 采矿场：几块灰 / 铜铁矿石码满画面，顶上一块带道铁锈纹 */
export function IronMineMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#d3d9e0">
        <GroundShadow cx={23} cy={41.5} rx={17} />
        <circle cx="13.5" cy="34.5" r="8.8" fill="#6b7480" stroke="#454c55" stroke-width="1.6" />
        <circle cx="27" cy="36" r="10" fill="#7a8490" stroke="#454c55" stroke-width="1.6" />
        <circle cx="21" cy="24" r="8.6" fill="#9f5635" stroke="#6e3c22" stroke-width="1.6" />
        <path d="M18 21.6 21 26.2" fill="none" stroke="#e0a374" stroke-width="1.8" stroke-linecap="round" />
        <circle cx="23.2" cy="21.6" r="1.2" fill="#e0a374" stroke="none" />
      </Badge>
    </Mark>
  )
}

/** 石料场：一圈套一圈下挖的石坑，坑沿三块围石，坑底最暗 */
export function StoneYardMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#dcd7c9">
        <GroundShadow cx={24} cy={41} rx={15} />
        <ellipse cx="24" cy="30" rx="16" ry="11" fill="#b0a594" stroke="#8a7f70" stroke-width="1.5" />
        <ellipse cx="24" cy="31" rx="11" ry="7.5" fill="#8a7f70" stroke="#6e6558" stroke-width="1.4" />
        <ellipse cx="24" cy="31.6" rx="5.6" ry="3.8" fill="#5d564c" stroke="none" />
        <circle cx="11" cy="25.5" r="2.6" fill="#c9c2b2" stroke="#8a7f70" stroke-width="1.3" />
        <circle cx="36.5" cy="27" r="2.2" fill="#c9c2b2" stroke="#8a7f70" stroke-width="1.3" />
        <circle cx="30.5" cy="20" r="1.9" fill="#c9c2b2" stroke="#8a7f70" stroke-width="1.3" />
      </Badge>
    </Mark>
  )
}

/** 工坊：砧 + 挥起的锤 + 砧上一块烧红的坯料 */
export function WorkshopMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#d8cfc0">
        <GroundShadow cx={23} cy={41.5} rx={16} />
        <rect x="15" y="33.5" width="17" height="5.5" rx="1.5" fill="#5c6672" stroke="#3d454e" stroke-width="1.5" />
        <rect x="20" y="28" width="8" height="6" fill="#5c6672" stroke="#3d454e" stroke-width="1.5" />
        <path d="M11 22h27v6H11l-6 3z" fill="#5c6672" stroke="#3d454e" stroke-width="1.5" stroke-linejoin="round" />
        <rect x="17" y="19" width="9" height="3" rx="1.2" fill="#d07a4e" stroke="none" />
        <path d="M29 13 22 23" stroke="#8a6547" stroke-width="3.2" stroke-linecap="round" fill="none" />
        <g transform="rotate(32 30 9)">
          <rect x="24" y="4.5" width="12" height="8.5" rx="2" fill="#5c6672" stroke="#3d454e" stroke-width="1.5" />
        </g>
      </Badge>
    </Mark>
  )
}

/** 石院居所：一主一小两顶帐，前景一道石栏 */
export function StoneResidenceMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e0dbd2">
        <GroundShadow cx={23} cy={41.5} rx={17} />
        <path d="M33 17 41 33H25z" fill="#cfcac4" stroke="#5e5b58" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M18 7 29.5 33H6.5z" fill="#dcd8d3" stroke="#5e5b58" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M18 7v26" stroke="#5e5b58" stroke-width="1.3" />
        <path d="M15 33c0-4.5 1.5-8 3-8s3 3.5 3 8z" fill="#a55d45" stroke="none" />
        <rect x="10" y="34.5" width="3.4" height="7" rx="1.2" fill="#b0a594" stroke="#8a7f70" stroke-width="1.3" />
        <rect x="32" y="34.5" width="3.4" height="7" rx="1.2" fill="#b0a594" stroke="#8a7f70" stroke-width="1.3" />
        <rect x="10" y="35.8" width="25.4" height="2.6" rx="1" fill="#8a7f70" stroke="none" />
      </Badge>
    </Mark>
  )
}

/** 迁移者营地：一顶小帐、一块指路牌、脚边两卷行囊 */
export function MigrantCampMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e7e2cd">
        <GroundShadow cx={24} cy={41} rx={16} />
        <Tent x={19} baseY={41} scale={0.84} />
        {/* 路标桩：斜杆上钉两块指向两边的板 */}
        <path d="M36.2 41 38 17" stroke="#7b5533" stroke-width="2.6" stroke-linecap="round" fill="none" />
        <path d="M32 20.5h8.6l-2.4 2.9H32z" fill="#c79a68" stroke="#8a6547" stroke-width="1.4" />
        <path d="M33.4 27h7.2l-2 2.7h-5.2z" fill="#a97c50" stroke="#7b5533" stroke-width="1.4" />
        {/* 行囊：两卷叠着的铺盖 */}
        <rect x="27" y="35.6" width="13" height="5.2" rx="2.6" fill="#d5c7a4" stroke="#a1906c" stroke-width="1.4" transform="rotate(-7 33.5 38)" />
        <rect x="29" y="31.6" width="10" height="4.6" rx="2.3" fill="#e8ddc0" stroke="#b3a37c" stroke-width="1.4" transform="rotate(5 34 34)" />
      </Badge>
    </Mark>
  )
}

/** 牧场：一头卷毛绵羊站在木栏前（羊毛是它的门面） */
export function RanchMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e5e8c4">
        <GroundShadow cx={24} cy={38.6} rx={15} />
        <path d="M8 31.4h5M8 34.4h5M36 31.4h4M36 34.4h4" stroke="#8a6547" stroke-width="1.8" stroke-linecap="round" fill="none" />
        <path d="M10 33.6h11M27 33.6h11" stroke="#b98a5c" stroke-width="2" stroke-linecap="round" fill="none" />
        <ellipse cx="23" cy="27" rx="11.4" ry="7.6" fill="#f2e7cc" stroke="#c9b990" stroke-width="1.6" />
        <circle cx="18" cy="23.6" r="4.2" fill="#f7eeda" stroke="#c9b990" stroke-width="1.5" />
        <circle cx="25.6" cy="22.8" r="4.6" fill="#f7eeda" stroke="#c9b990" stroke-width="1.5" />
        <circle cx="29.4" cy="26.4" r="4" fill="#f2e7cc" stroke="#c9b990" stroke-width="1.5" />
        <ellipse cx="14.6" cy="25.4" rx="4.2" ry="3.4" fill="#8a6a4a" stroke="#624a32" stroke-width="1.5" />
        <circle cx="13.6" cy="25" r="0.9" fill="#2f241b" stroke="none" />
        <path d="M17.4 35.2v3.4M22 36v3M28 35.6v3.2M31.4 34.6v3.2" stroke="#8a6a4a" stroke-width="2.2" stroke-linecap="round" />
      </Badge>
    </Mark>
  )
}

/** 织坊：一架木织机挂着三幅布 */
export function LoomMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#d9e0e8">
        <GroundShadow cx={24} cy={39} rx={14} />
        <rect x="11" y="10.4" width="3.2" height="28.2" rx="1.2" fill="#a97c50" stroke="#7b5533" stroke-width="1.5" />
        <rect x="33.8" y="10.4" width="3.2" height="28.2" rx="1.2" fill="#a97c50" stroke="#7b5533" stroke-width="1.5" />
        <rect x="9.4" y="10" width="29.2" height="3.6" rx="1.4" fill="#c79a68" stroke="#8f6238" stroke-width="1.5" />
        <rect x="10.6" y="33.2" width="26.8" height="3.4" rx="1.3" fill="#b98a5c" stroke="#7b5533" stroke-width="1.5" />
        <path d="M15 14v19M20 14v19M25 14v19M30 14v19" stroke="#eadcba" stroke-width="1.2" fill="none" />
        <rect x="15" y="16.6" width="9.4" height="15.4" fill="#4f6f8f" stroke="#3d5873" stroke-width="1.5" />
        <rect x="24.4" y="18" width="9.4" height="14" fill="#b8664a" stroke="#94503a" stroke-width="1.5" />
        <path d="M15 29.4h9.4M24.4 29.4h9.4" stroke="#eadcba" stroke-width="1.8" fill="none" />
      </Badge>
    </Mark>
  )
}

export const BUILDING_MARKS = {
  'base-camp': BaseCampMark,
  'grand-camp': GrandCampMark,
  'great-camp': GreatCampMark,
  'lumber-camp': LumberMark,
  'timber-camp': TimberCampMark,
  sawmill: SawmillMark,
  warehouse: WarehouseMark,
  market: MarketMark,
  'caravan-post': CaravanPostMark,
  'migrant-camp': MigrantCampMark,
  'festival-center': FestivalCenterMark,
  quarry: QuarryMark,
  'stone-yard': StoneYardMark,
  'clay-pit': ClayPitMark,
  'brick-kiln': BrickKilnMark,
  workshop: WorkshopMark,
  'stone-residence': StoneResidenceMark,
  'iron-mine': IronMineMark,
  fishery: FisheryMark,
  smokehouse: SmokehouseMark,
  plantation: PlantationMark,
  residence: ResidenceMark,
  tavern: TavernMark,
  ranch: RanchMark,
  loom: LoomMark,
} satisfies Record<BuildingId, Component<IconProps>>
