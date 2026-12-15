/**
 * 启动页 logo：六边形底座上一顶锥形帐篷，旁立高杆红燕尾旗，脚下篝火火星。
 * 色取 --brand-* token；整枚轻轻浮动。
 */
import { strings } from '@src/strings'

export function StartLogo() {
  return (
    <svg class="start_logo" viewBox="0 0 320 172" role="img" aria-label={strings.start.logoAria}>
      <g class="start_logo-float">
        {/* 六边形底座：尖朝上，和游戏里的格子同一个朝向 */}
        <polygon
          points="160,10 197,31 197,73 160,94 123,73 123,31"
          fill="var(--brand-grass)"
          stroke="#ffffff"
          stroke-width="3"
          stroke-linejoin="round"
        />
        {/* 锥形帐篷：篷布 + 姜黄彩绘条 + 红旗红束带 + 木门帘 */}
        <polygon points="154,22 136,76 174,76" fill="var(--brand-canvas)" />
        <polygon points="154,22 141,76 150,76" fill="var(--brand-gold)" />
        <polygon points="154,22 158,76 167,76" fill="var(--brand-gold)" />
        <polygon points="141,60 167,60 169,66 139,66" fill="var(--brand-flag)" />
        <polygon points="154,58 147,76 161,76" fill="var(--brand-wood)" />
        {/* 帐顶交叉杆 */}
        <line x1="148" y1="10" x2="158" y2="26" stroke="var(--brand-wood)" stroke-width="2.5" stroke-linecap="round" />
        <line x1="160" y1="10" x2="150" y2="26" stroke="var(--brand-wood)" stroke-width="2.5" stroke-linecap="round" />
        {/* 高杆红燕尾旗 */}
        <line x1="190" y1="74" x2="190" y2="16" stroke="var(--brand-wood)" stroke-width="3" stroke-linecap="round" />
        <polygon points="190,16 214,19 206,25 214,31 190,34" fill="var(--brand-flag)" />
        {/* 脚下篝火：石圈 + 火苗 + 两点火星 */}
        <circle cx="144" cy="84" r="2" fill="#a1a1aa" />
        <circle cx="150" cy="86" r="2" fill="#a1a1aa" />
        <circle cx="156" cy="84" r="2" fill="#a1a1aa" />
        <polygon points="150,72 145,83 155,83" fill="var(--brand-ember)" />
        <polygon points="150,76 147.5,83 152.5,83" fill="var(--brand-gold)" />
        <circle cx="145" cy="68" r="1.8" fill="var(--brand-ember)" />
        <circle cx="151" cy="64" r="1.5" fill="var(--brand-ember)" />
        {/* 标题字：墨色一色，不描边 */}
        <text class="start_logo-text" x="160" y="142" text-anchor="middle">
          Tent &amp; Ember
        </text>
      </g>
    </svg>
  )
}
