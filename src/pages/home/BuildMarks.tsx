/**
 * 建造卡与建造菜单上的小画：一顶拼布帐篷 + 各自的家伙什。
 *
 * 帐篷是同一份画法（四片帆布：奶白 / 玫瑰 / 奶白 / 灰蓝，赤陶腰带、垂裙、深棕门洞、
 * 小旗），用 `x` / `baseY` / `scale` 缩放挪位，所以几座能落的建筑摆在一起像一家人。
 * 配色照 models 的帐篷：`kit/palette.ts` 那几档。viewBox 48×48，画满整个方格。
 *
 * 谁配哪张小画只写在文末的 `BUILDING_MARKS` 一张表里。
 */
import type { Component, JSX } from 'solid-js'
import type { PlaceableBuilding } from '@src/game/core/construction'
import type { IconProps } from '@src/ui/icons'

/** 48×48 的画框，默认按 60px 正方形显示 */
function Mark(props: IconProps & { readonly children: JSX.Element }) {
  const size = (): number => props.size ?? 60
  return (
    <svg viewBox="0 0 48 48" width={size()} height={size()} aria-hidden="true">
      {props.children}
    </svg>
  )
}

interface TentProps {
  /** 帐篷中轴 */
  readonly x?: number
  /** 落地线 */
  readonly baseY?: number
  readonly scale?: number
}

/** 帐篷本体：画在 baseY 44、x 8~40 的位置，再按参数缩放挪位 */
function Tent(props: TentProps) {
  const x = (): number => props.x ?? 24
  const baseY = (): number => props.baseY ?? 44
  const scale = (): number => props.scale ?? 1
  return (
    <g transform={`translate(${x()} ${baseY()}) scale(${scale()}) translate(-24 -44)`}>
      <path d="M24 12 8 44h9z" fill="#efe0be" />
      <path d="M24 12 17 44h4.5z" fill="#dda082" />
      <path d="M24 12 21.5 44h5.2z" fill="#efe0be" />
      <path d="M24 12 26.7 44H40z" fill="#b8ccc8" />
      <path d="M13.2 33.5h21.6l2.6 5.2H10.6z" fill="#c07a5d" />
      <path d="M10.6 38.7h26.8L40 44H8z" fill="#ddc69c" />
      <path d="M24 24.2 20.5 44h7z" fill="#5a4636" />
      <path d="M24 12V5.2" stroke="#8c7450" stroke-width="1.9" stroke-linecap="round" />
      <path d="M24.5 5.6 29.4 7.1 24.5 8.6z" fill="#b8583c" />
    </g>
  )
}

/** 营地：一顶帐篷，脚边两丛草 */
export function BaseCampMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="24" cy="44.4" rx="17.2" ry="2.6" fill="#4a4234" opacity="0.07" />
      <Tent scale={1.05} />
      <g stroke="#94b068" stroke-width="1.8" stroke-linecap="round" fill="none">
        <path d="M8 44.6 6.7 41.2M8 44.6l.2-3.5M8 44.6l1.4-2.6" />
        <path d="M40 44.6 41.3 41.2M40 44.6l-.2-3.5M40 44.6l-1.4-2.6" />
      </g>
    </Mark>
  )
}

/** 伐木营地：帐篷 + 一摞木头 */
export function LumberMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="17" cy="44.4" rx="13.4" ry="2.4" fill="#4a4234" opacity="0.07" />
      <ellipse cx="38" cy="44.6" rx="8" ry="2" fill="#4a4234" opacity="0.07" />
      <Tent x={16} scale={0.88} />
      <rect x="30" y="38.6" width="16" height="5.2" rx="2.6" fill="#a97c50" />
      <ellipse cx="31.6" cy="41.2" rx="1.7" ry="2.6" fill="#d9b98a" />
      <rect x="30" y="32.8" width="16" height="5.2" rx="2.6" fill="#b98a5c" />
      <ellipse cx="31.6" cy="35.4" rx="1.7" ry="2.6" fill="#d9b98a" />
      <rect x="30.6" y="27" width="14.6" height="5.2" rx="2.6" fill="#a97c50" />
      <ellipse cx="32.2" cy="29.6" rx="1.7" ry="2.6" fill="#d9b98a" />
      <rect x="32" y="21.2" width="12.6" height="5.2" rx="2.6" fill="#b98a5c" />
      <ellipse cx="33.6" cy="23.8" rx="1.7" ry="2.6" fill="#d9b98a" />
    </Mark>
  )
}

/** 锯木厂：帐篷 + 两片木板、一把斜搭的锯 */
export function SawmillMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="17" cy="44.4" rx="13.4" ry="2.4" fill="#4a4234" opacity="0.07" />
      <ellipse cx="38" cy="44.6" rx="8" ry="2" fill="#4a4234" opacity="0.07" />
      <Tent x={16} scale={0.88} />
      <rect x="30.4" y="38.2" width="15" height="3.6" rx="1.1" fill="#d9b98a" />
      <rect x="31.6" y="33.6" width="13.2" height="3.6" rx="1.1" fill="#c79a68" />
      <path d="M30.6 31.6 42.8 25.6" stroke="#b6bcc4" stroke-width="2.6" stroke-linecap="round" />
      <path d="M43.6 25.2 46.4 23.8" stroke="#8a6440" stroke-width="3.2" stroke-linecap="round" />
    </Mark>
  )
}

/** 采石场：帐篷 + 一摞石块（每块顶上留一道新切面） */
export function QuarryMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="17" cy="44.4" rx="13.4" ry="2.4" fill="#4a4234" opacity="0.07" />
      <ellipse cx="38.4" cy="44.6" rx="8" ry="2" fill="#4a4234" opacity="0.07" />
      <Tent x={16} scale={0.88} />
      <rect x="30" y="34.4" width="7.8" height="9.6" rx="0.7" fill="#9b948a" />
      <rect x="30" y="34.4" width="7.8" height="1.9" rx="0.4" fill="#d3c8ad" />
      <rect x="38.6" y="36" width="7.4" height="8" rx="0.7" fill="#8b8478" />
      <rect x="38.6" y="36" width="7.4" height="1.6" rx="0.4" fill="#d3c8ad" />
      <rect x="33.2" y="24.6" width="8.2" height="9.2" rx="0.7" fill="#9b948a" />
      <rect x="33.2" y="24.6" width="8.2" height="1.8" rx="0.4" fill="#d3c8ad" />
    </Mark>
  )
}

/** 渔场：水上一片栈台、帐篷，台面摆一条鱼 */
export function FisheryMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <rect x="3.5" y="41.6" width="41" height="5.6" rx="2.8" fill="#a5e1f5" />
      <rect x="4.6" y="36.6" width="38.8" height="5.2" rx="1.4" fill="#c79a68" />
      <path d="M7.8 39.2h33" stroke="#a97c50" stroke-width="1" stroke-linecap="round" />
      <rect x="10" y="41.4" width="2.8" height="5.4" fill="#7b5533" />
      <rect x="33.6" y="41.4" width="2.8" height="5.4" fill="#7b5533" />
      <Tent x={18} baseY={36.6} scale={0.8} />
      <path d="M31.6 33.4c1.8-2.2 4.8-2.2 7 0-2.2 2.2-5.2 2.2-7 0z" fill="#5f93ab" />
      <path d="M38.8 33.4 42 31.4v4z" fill="#3f6d85" />
    </Mark>
  )
}

/** 种植园：帐篷 + 脚边两丛莓果 */
export function PlantationMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="16" cy="44.4" rx="13" ry="2.4" fill="#4a4234" opacity="0.07" />
      <ellipse cx="38" cy="44.6" rx="8" ry="2" fill="#4a4234" opacity="0.07" />
      <Tent x={16} scale={0.88} />
      <g>
        <path d="M31 40c-1-5 1-8 4-8s4 3 3 8z" fill="#6f9b55" />
        <path d="M31 40h7" stroke="#557b42" stroke-width="1" stroke-linecap="round" />
        <path d="M38 42c-1-4 1-7 4-7s4 3 3 7z" fill="#7ca95d" />
        <circle cx="34" cy="35" r="1.2" fill="#c45b4a" />
        <circle cx="39" cy="37" r="1.1" fill="#c45a47" />
        <circle cx="42" cy="40" r="1" fill="#d06a50" />
      </g>
    </Mark>
  )
}

/** 仓库：帐篷 + 木箱与木桶 */
export function WarehouseMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="17" cy="44.4" rx="13.4" ry="2.4" fill="#4a4234" opacity="0.07" />
      <ellipse cx="38" cy="44.6" rx="8" ry="2" fill="#4a4234" opacity="0.07" />
      <Tent x={16} scale={0.88} />
      <rect x="30" y="36.4" width="8.4" height="7.6" rx="0.8" fill="#c79a68" />
      <path d="M30 40.2h8.4M34.2 36.4v7.6" stroke="#a97c50" stroke-width="1.1" />
      <rect x="31" y="26.8" width="7.2" height="9" rx="0.7" fill="#b98a5c" />
      <path d="M31 31.3h7.2" stroke="#a97c50" stroke-width="1" />
      <rect x="39.6" y="36.8" width="6" height="7.2" rx="1.6" fill="#a97c50" />
      <path d="M39.6 39.2h6M39.6 41.8h6" stroke="#8a7350" stroke-width="1" />
    </Mark>
  )
}

/** 市场：帐篷 + 摊台、货箱与两枚金币 */
export function MarketMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="17" cy="44.4" rx="13.4" ry="2.4" fill="#4a4234" opacity="0.07" />
      <ellipse cx="38" cy="44.6" rx="8" ry="2" fill="#4a4234" opacity="0.07" />
      <Tent x={16} scale={0.88} />
      <rect x="29.4" y="36.8" width="16.8" height="2.8" rx="1" fill="#c79a68" />
      <rect x="31.2" y="39.6" width="2.4" height="4.6" fill="#a97c50" />
      <rect x="42" y="39.6" width="2.4" height="4.6" fill="#a97c50" />
      <rect x="31.2" y="31.4" width="7.2" height="5.4" rx="0.8" fill="#b98a5c" />
      <path d="M34.8 31.4v5.4" stroke="#a97c50" stroke-width="1" />
      <circle cx="42.6" cy="33.4" r="2.9" fill="#e7c14f" />
      <circle cx="42.6" cy="33.4" r="1.5" fill="#f2dd8e" />
      <circle cx="46" cy="36.6" r="2.3" fill="#e7c14f" />
    </Mark>
  )
}

/** 熏鱼坊：帐篷 + 熏炉、一缕烟与一条鱼 */
export function SmokehouseMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="17" cy="44.4" rx="13.4" ry="2.4" fill="#4a4234" opacity="0.07" />
      <ellipse cx="38" cy="44.6" rx="8" ry="2" fill="#4a4234" opacity="0.07" />
      <Tent x={16} scale={0.88} />
      <rect x="33" y="34.8" width="10.6" height="9.2" rx="1.8" fill="#8a6440" />
      <rect x="31.8" y="32.6" width="13" height="2.8" rx="1.3" fill="#a97c50" />
      <path
        d="M38.4 29.8c-2.2-1.7.8-3.2-1.4-5.2"
        stroke="#cfd6dc"
        stroke-width="1.9"
        stroke-linecap="round"
        fill="none"
      />
      <path d="M28.6 39.6c1.8-2.2 4.8-2.2 7 0-2.2 2.2-5.2 2.2-7 0z" fill="#5f93ab" />
      <path d="M28.4 39.6 25.4 37.8v3.6z" fill="#3f6d85" />
    </Mark>
  )
}

/** 居住营地：一大一小两顶帐篷 */
export function ResidenceMark(props: IconProps) {
  return (
    <Mark size={props.size}>
      <ellipse cx="15.5" cy="44.4" rx="12.8" ry="2.3" fill="#4a4234" opacity="0.07" />
      <ellipse cx="37" cy="44.6" rx="7.4" ry="1.8" fill="#4a4234" opacity="0.07" />
      <Tent x={15} scale={0.84} />
      <Tent x={37} scale={0.46} />
    </Mark>
  )
}

/** 建造菜单里登记的几座：营地已经建好，不在这里；素材页有样张但还不能落的也不在 */
export type MenuBuilding = Exclude<
  PlaceableBuilding,
  'base-camp' | 'grand-camp' | 'timber-camp'
>

/** 每座建筑一张小画：建造卡与建造菜单都从这里取 */
export const BUILDING_MARKS: Record<MenuBuilding, Component<IconProps>> = {
  'lumber-camp': LumberMark,
  sawmill: SawmillMark,
  quarry: QuarryMark,
  fishery: FisheryMark,
  warehouse: WarehouseMark,
  market: MarketMark,
  smokehouse: SmokehouseMark,
  plantation: PlantationMark,
  residence: ResidenceMark,
}
