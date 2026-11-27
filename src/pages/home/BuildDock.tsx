/**
 * 底部居中的建造区：营地建成前是一张 Base camp 的建造卡；
 * 建成后收成一个 Build 按钮，点开是建造选择框（这一版只有 Coming soon）。
 *
 * 放置模式的提示挂在卡片上方：点地图落位，Esc 退出。
 */
import { Show, createSignal } from 'solid-js'
import { strings } from '@src/strings'
import { IconHammer } from '@src/ui/icons'
import { BaseCampMark } from './BaseCampMark'

interface BuildDockProps {
  readonly campBuilt: boolean
  readonly placing: boolean
  readonly onToggle: () => void
}

export function BuildDock(props: BuildDockProps) {
  const [menuOpen, setMenuOpen] = createSignal(false)
  return (
    <div class="home_build" role="group" aria-label={strings.build.label}>
      <Show when={props.placing}>
        <span class="home_build-hint">
          {strings.build.hint} · {strings.build.cancel}
        </span>
      </Show>
      <Show
        when={!props.campBuilt}
        fallback={
          <>
            <Show when={menuOpen()}>
              <div class="home_build-menu" role="status">
                {strings.build.comingSoon}
              </div>
            </Show>
            <button
              type="button"
              class="home_build-toolbar"
              aria-expanded={menuOpen()}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <IconHammer size={16} />
              <span>{strings.build.label}</span>
            </button>
          </>
        }
      >
        <button
          type="button"
          class="home_build-card"
          classList={{ 'home_build-card-active': props.placing }}
          aria-pressed={props.placing}
          title={props.placing ? strings.build.cancel : strings.build.start}
          onClick={props.onToggle}
        >
          <BaseCampMark />
          <span class="home_build-name">{strings.assets.buildings['base-camp']}</span>
          <span class="home_build-meta">{strings.build.start}</span>
        </button>
      </Show>
    </div>
  )
}
