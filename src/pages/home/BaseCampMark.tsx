/**
 * 首页建造卡上的营地小画：拼布帐篷 + 小旗 + 两丛草。
 *
 * 配色照 models 的帐篷来：奶白 / 玫瑰 / 灰蓝三片帆布，赤陶腰带与小旗，深棕门洞；
 * 草取春天那档绿。viewBox 48×48，外层给多大画多大。
 */
import type { IconProps } from '@src/ui/icons'

export function BaseCampMark(props: IconProps) {
  const size = (): number => props.size ?? 84
  return (
    <svg viewBox="0 0 48 48" width={size()} height={size()} aria-hidden="true">
      <ellipse cx="24" cy="38.5" rx="15.5" ry="2.5" fill="#4a4234" opacity="0.07" />

      {/* 帐篷：四片帆布（奶白 / 玫瑰 / 奶白 / 灰蓝），都收在腰带之上 */}
      <path d="M24 10.5 9 38h7.8z" fill="#efe0be" />
      <path d="M24 10.5 16.8 38h5z" fill="#dda082" />
      <path d="M24 10.5 21.8 38h4.8z" fill="#efe0be" />
      <path d="M24 10.5 26.6 38H39z" fill="#b8ccc8" />
      <path d="M13.9 29h20.2l2.3 4.2H11.6z" fill="#c07a5d" />
      <path d="M11.6 33.2h24.8L39 38H9z" fill="#ddc69c" />
      <path d="M24 21 20.7 38h6.6z" fill="#5a4636" />

      {/* 旗杆与小旗 */}
      <path d="M24 10.5V4.6" stroke="#8c7450" stroke-width="1.8" stroke-linecap="round" />
      <path d="M24.5 5 28.6 6.4 24.5 7.9z" fill="#b8583c" />

      {/* 两丛草 */}
      <g stroke="#94b068" stroke-width="1.7" stroke-linecap="round" fill="none">
        <path d="M8.9 38.5 7.7 35.7M8.9 38.5l.2-3.2M8.9 38.5l1.3-2.4" />
        <path d="M39.1 38.5 40.3 35.7M39.1 38.5l-.2-3.2M39.1 38.5l-1.3-2.4" />
      </g>
    </svg>
  )
}
