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

/** 伐木营地：三根断口朝外的圆木码成一摞 */
export function LumberMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <Badge tint="#e5d2a9">
        <GroundShadow cx={24} cy={38.4} rx={15} />
        <rect x="10" y="31" width="27" height="7.4" rx="3.7" fill="#b98a5c" stroke="#8f6238" stroke-width="1.6" />
        <ellipse cx="13.6" cy="34.7" rx="2.6" ry="3.7" fill="#e5c79a" stroke="#8f6238" stroke-width="1.6" />
        <ellipse cx="13.6" cy="34.7" rx="1.1" ry="1.7" fill="#c9a06d" stroke="none" />
        <rect x="11.4" y="23.4" width="24.4" height="6.8" rx="3.4" fill="#a97c50" stroke="#7d5530" stroke-width="1.6" />
        <ellipse cx="15" cy="26.8" rx="2.4" ry="3.4" fill="#e5c79a" stroke="#7d5530" stroke-width="1.6" />
        <ellipse cx="15" cy="26.8" rx="1" ry="1.5" fill="#c9a06d" stroke="none" />
        <rect x="13" y="16" width="21.4" height="6.4" rx="3.2" fill="#b98a5c" stroke="#8f6238" stroke-width="1.6" />
        <ellipse cx="16.4" cy="19.2" rx="2.2" ry="3.2" fill="#e5c79a" stroke="#8f6238" stroke-width="1.6" />
        <ellipse cx="16.4" cy="19.2" rx="0.9" ry="1.4" fill="#c9a06d" stroke="none" />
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

/**
 * 每座建筑一张小图：建造卡、建造菜单与素材页都从这里取；键序就是素材页 Icons · Buildings 的排列。
 * 还没有小图的（大营 / 植树伐木场 / 商队出现点）不在这张表里。
 */
export const BUILDING_MARKS = {
  'base-camp': BaseCampMark,
  'lumber-camp': LumberMark,
  sawmill: SawmillMark,
  warehouse: WarehouseMark,
  market: MarketMark,
  quarry: QuarryMark,
  fishery: FisheryMark,
  smokehouse: SmokehouseMark,
  plantation: PlantationMark,
  residence: ResidenceMark,
} satisfies Partial<Record<BuildingId, Component<IconProps>>>
