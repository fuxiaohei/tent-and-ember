/**
 * Town 按钮与面板：AGE II 才出现（Build 左侧），点开是小 town 管理面板 ——
 * 本版先占位，面板里只有一句 Coming soon。与 Build 菜单、Trade Dock 互斥，
 * 同一时刻只开一个（状态归 `HomeView`）。
 */
import { Show, createEffect, onCleanup } from 'solid-js'
import { strings } from '@src/strings'
import { IconTent } from '@src/ui/icons'

export interface TownDockProps {
  /** 面板开没开：与 Build 菜单 / Trade Dock 互斥，同一时刻只开一个 */
  readonly open: boolean
  readonly onOpen: (open: boolean) => void
}

export function TownDock(props: TownDockProps) {
  // 面板开着时：Esc 收起（与 Trade Dock 同一套）
  createEffect(() => {
    if (!props.open) return
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') props.onOpen(false)
    }
    document.addEventListener('keydown', escape)
    onCleanup(() => document.removeEventListener('keydown', escape))
  })

  return (
    <div class="home_build home_town-block">
      <div class="home_build-popups">
        <Show when={props.open}>
          <div class="home_town-menu" role="group" aria-label={strings.town.title}>
            <span class="home_town-title">{strings.town.title}</span>
            <span class="home_town-soon">{strings.town.soon}</span>
          </div>
        </Show>
      </div>
      <button
        type="button"
        class="home_build-toolbar"
        aria-expanded={props.open}
        onClick={() => props.onOpen(!props.open)}
      >
        <IconTent size={16} />
        <span>{strings.town.title}</span>
      </button>
    </div>
  )
}
