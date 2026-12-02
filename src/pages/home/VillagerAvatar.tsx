/**
 * 村民头像：一格圆角矩形，里面是这身行头的半身像 —— 肤色、发型、帽子、上装。
 *
 * 只读外貌种子，颜色与体型由 `villagerSwatch` 给出（与场景里那个小人同一份配方），
 * 所以头像和人对得上。名字由外层画在头像右边，头像本身对读屏隐藏。
 */
import { Show, createMemo, createUniqueId } from 'solid-js'
import { villagerSwatch } from '@src/game/models/villager/villagerSwatch'

export interface VillagerAvatarProps {
  /** 外貌种子（`Villager.seed`） */
  readonly seed: number
  /** 边长，默认 28 */
  readonly size?: number
}

export function VillagerAvatar(props: VillagerAvatarProps) {
  const clipId = createUniqueId()
  const size = (): number => props.size ?? 28
  const look = createMemo(() => villagerSwatch(props.seed))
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
            <path d="M12.2 24.4h7.6l1.5 7.6H10.7z" fill={look().trim} />
            <path d="M12.2 24.4h7.6" stroke={look().trim} stroke-width="1.4" />
          </Show>
          <Show when={look().coat === 'patched'}>
            <rect
              x="18.2"
              y="25.2"
              width="4.4"
              height="3.8"
              rx="0.7"
              fill={look().trim}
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
            <g>
              <Show when={look().hat === 'straw'}>
                <g>
                  <ellipse cx="16" cy="11.5" rx="10.2" ry="3" fill={hatColor()} />
                  <path d="M16 2.4 7.9 11.1h16.2z" fill={hatColor()} />
                  <path d="M16 2.4 13.4 11.1h5.2z" fill="#000000" opacity="0.06" />
                </g>
              </Show>
              <Show when={look().hat === 'wide'}>
                <g>
                  <ellipse cx="16" cy="11.8" rx="11" ry="2.8" fill={hatColor()} />
                  <path d="M10.4 11.8a5.6 5.6 0 0 1 11.2 0z" fill={hatColor()} />
                </g>
              </Show>
              <Show when={look().hat === 'bandana'}>
                <g>
                  <path d="M9.3 12.5a6.7 6.7 0 0 1 13.4 0z" fill={hatColor()} />
                  <circle cx="22.4" cy="6.4" r="1.7" fill={hatColor()} />
                  <path
                    d="M23.2 7.6q1.6 1.4 0.8 3.4"
                    fill="none"
                    stroke={hatColor()}
                    stroke-width="1.3"
                    stroke-linecap="round"
                  />
                </g>
              </Show>
              <Show when={look().hat === 'cap'}>
                <g>
                  <path d="M9.3 12.5a6.7 6.7 0 0 1 13.4 0z" fill={hatColor()} />
                  <rect x="8.4" y="12.1" width="15.2" height="2.3" rx="1.15" fill={hatColor()} />
                </g>
              </Show>
            </g>
          )}
        </Show>
        <circle cx="13.2" cy="15.9" r="0.8" fill="#3b3028" />
        <circle cx="18.8" cy="15.9" r="0.8" fill="#3b3028" />
        <circle cx="11.4" cy="17.9" r="1.05" fill={look().blush} opacity="0.38" />
        <circle cx="20.6" cy="17.9" r="1.05" fill={look().blush} opacity="0.38" />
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
