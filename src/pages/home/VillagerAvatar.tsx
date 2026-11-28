/**
 * 村民头像：一格圆角矩形，里面是这身行头的半身像 —— 肤色、发型、帽子、上装。
 *
 * 只读外貌种子，跟场景里那个小人共用一份配方（`villagerRecipe`），所以头像和人对得上。
 * 名字由外层画在头像右边，头像本身对读屏隐藏。
 */
import { Show, createMemo, createUniqueId } from 'solid-js'
import type { Color } from 'three/webgpu'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import {
  BUILD_SHAPES,
  HAIR_COLORS,
  HAT_COLORS,
  SHIRT_COLORS,
  SKIN_TONES,
  type VillagerHat,
} from '@src/game/models/villager/villagerStyle'

export interface VillagerAvatarProps {
  /** 外貌种子（`Villager.seed`） */
  readonly seed: number
  /** 边长，默认 28 */
  readonly size?: number
}

/** three 的 Color → CSS 色值；色板按 sRGB 存，取回来与写进去一致 */
const hexOf = (color: Color): string => `#${color.getHexString()}`

const SKIN = SKIN_TONES.map(hexOf)
const HAIR = HAIR_COLORS.map(hexOf)
const SHIRT = SHIRT_COLORS.map(hexOf)
const HAT: Record<VillagerHat, readonly string[]> = {
  bare: [],
  straw: HAT_COLORS.straw.map(hexOf),
  cap: HAT_COLORS.cap.map(hexOf),
}

/** 围裙的布色：比上装浅一档，才看得出腰前多系了一块 */
const APRON = '#ece1c6'
/** 补丁：洗白的帆布，边上压一道深线 */
const PATCH = '#dcc9a4'

export function VillagerAvatar(props: VillagerAvatarProps) {
  const clipId = createUniqueId()
  const size = (): number => props.size ?? 28
  const look = createMemo(() => {
    const recipe = villagerRecipe(props.seed)
    return {
      skin: SKIN[recipe.skin]!,
      hair: HAIR[recipe.hairColor]!,
      hairKind: recipe.hair,
      shirt: SHIRT[recipe.shirt]!,
      coat: recipe.coat,
      hat: recipe.hat,
      hatColor: recipe.hat === 'bare' ? null : HAT[recipe.hat][recipe.hatColor]!,
      girth: BUILD_SHAPES[recipe.build].girth,
    }
  })
  return (
    <svg viewBox="0 0 32 32" width={size()} height={size()} aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <rect width="32" height="32" rx="9" />
        </clipPath>
      </defs>
      <g clip-path={`url(#${clipId})`}>
        <rect width="32" height="32" fill="#f3ecdd" />
        <rect width="32" height="32" fill={look().shirt} opacity="0.16" />
        {/* 脖子压在肩线下：先画，肩再盖住下半截 */}
        <rect x="14.7" y="18.8" width="2.6" height="5" rx="1" fill={look().skin} />
        <g transform={`translate(16 32) scale(${look().girth} 1) translate(-16 -32)`}>
          <path d="M4.6 32c0-5.2 5.2-8.6 11.4-8.6S27.4 26.8 27.4 32Z" fill={look().shirt} />
          <Show when={look().coat === 'apron'}>
            <path d="M12.2 24.4h7.6l1.5 7.6H10.7z" fill={APRON} />
            <path d="M12.2 24.4h7.6" stroke={APRON} stroke-width="1.4" />
          </Show>
          <Show when={look().coat === 'patched'}>
            <rect
              x="18.2"
              y="25.2"
              width="4.4"
              height="3.8"
              rx="0.7"
              fill={PATCH}
              stroke="#c4ae86"
              stroke-width="0.45"
            />
          </Show>
        </g>
        {/* 后脑勺的头发 / 发髻 / 辫子都在脸后面 */}
        <Show when={look().hairKind === 'bun'}>
          <circle cx="16" cy="6.2" r="2.7" fill={look().hair} />
        </Show>
        <Show when={look().hairKind === 'tail'}>
          <ellipse cx="24.3" cy="17.6" rx="2.1" ry="3.5" fill={look().hair} />
        </Show>
        <circle cx="8.9" cy="15.6" r="1.3" fill={look().skin} />
        <circle cx="23.1" cy="15.6" r="1.3" fill={look().skin} />
        <circle cx="16" cy="15.4" r="6.9" fill={look().skin} />
        <path
          d="M9.3 13.6c.5-3.3 3-5.7 6.7-5.7s6.2 2.4 6.7 5.7c-1.9-1.7-4-2.5-6.7-2.5s-4.8.8-6.7 2.5z"
          fill={look().hair}
        />
        <Show when={look().hatColor}>
          {(hatColor) => (
            <Show
              when={look().hat === 'straw'}
              fallback={
                <g>
                  <path d="M9.3 12.5a6.7 6.7 0 0 1 13.4 0z" fill={hatColor()} />
                  <rect x="8.4" y="12.1" width="15.2" height="2.3" rx="1.15" fill={hatColor()} />
                </g>
              }
            >
              <g>
                <ellipse cx="16" cy="11.5" rx="10.2" ry="3" fill={hatColor()} />
                <path d="M16 2.4 7.9 11.1h16.2z" fill={hatColor()} />
                <path d="M16 2.4 13.4 11.1h5.2z" fill="#000000" opacity="0.06" />
              </g>
            </Show>
          )}
        </Show>
        <circle cx="13.2" cy="15.9" r="0.8" fill="#3b3028" />
        <circle cx="18.8" cy="15.9" r="0.8" fill="#3b3028" />
        <circle cx="11.4" cy="17.9" r="1.05" fill="#d98a6e" opacity="0.38" />
        <circle cx="20.6" cy="17.9" r="1.05" fill="#d98a6e" opacity="0.38" />
        <path
          d="M15 18.4q1 0.9 2 0"
          fill="none"
          stroke="#8a5a44"
          stroke-width="0.7"
          stroke-linecap="round"
        />
      </g>
    </svg>
  )
}
