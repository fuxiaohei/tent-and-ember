/**
 * 启动页 logo:一枚六边形地块徽标(帐篷立在地块上)+ 深绿标题字。
 * 地块用游戏的森林绿,颜色只用绿地、篷布、旗三色;整枚轻轻浮动。
 */
import { strings } from '@src/strings'

export function StartLogo() {
  return (
    <svg class="start_logo" viewBox="0 0 320 172" role="img" aria-label={strings.start.logoAria}>
      <g class="start_logo-float">
        {/* 六边形地块:尖朝上,和游戏里的格子同一个朝向 */}
        <polygon
          points="160,16 191,34 191,70 160,88 129,70 129,34"
          fill="#b8d083"
          stroke="#ffffff"
          stroke-width="3"
          stroke-linejoin="round"
        />
        {/* 地块上的帐篷:旗、篷布、门帘 */}
        <line x1="160" y1="34" x2="160" y2="46" stroke="#7b5533" stroke-width="2.5" stroke-linecap="round" />
        <polygon points="162,35 172,38 162,41" fill="#e0894c" />
        <polygon points="160,44 141,76 179,76" fill="#d9c9a3" />
        <polygon points="160,58 151,76 169,76" fill="#b39a6f" />
        {/* 标题字:深绿一色,不描边 */}
        <text class="start_logo-text" x="160" y="142" text-anchor="middle">
          Tiny Town
        </text>
      </g>
    </svg>
  )
}
