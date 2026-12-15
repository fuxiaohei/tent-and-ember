/** 右上角单独的设置入口：一颗齿轮按钮，点开设置 modal */
import { strings } from '@src/strings'
import { IconSettings } from '@src/ui/icons'

interface SettingsBarProps {
  readonly onOpen: () => void
}

export function SettingsBar(props: SettingsBarProps) {
  return (
    <button
      type="button"
      class="home_settings"
      title={strings.settings.label}
      aria-label={strings.settings.label}
      onClick={() => props.onOpen()}
    >
      <IconSettings size={18} />
    </button>
  )
}
