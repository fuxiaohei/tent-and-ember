/**
 * 语种下拉：时间栏（紧凑）与启动页（与卡片同宽）共用。
 * 选项是语种自称，当前语种与切换都走 `@src/strings`。
 */
import { lang, setLang, strings } from '@src/strings'
import { LANGS, LANG_NAMES, type Lang } from '@src/strings/lang'
import { Dropdown, type DropdownOption } from '@src/ui/Dropdown'
import { IconGlobe } from '@src/ui/icons'

const OPTIONS: readonly DropdownOption<Lang>[] = LANGS.map((value) => ({
  value,
  label: LANG_NAMES[value],
  icon: IconGlobe,
}))

interface LangSelectProps {
  /** 只有图标的位置（时间栏）：按钮不显示语种名 */
  readonly compact?: boolean
  readonly class?: string
}

export function LangSelect(props: LangSelectProps) {
  return (
    <Dropdown
      options={OPTIONS}
      value={lang()}
      label={strings.lang.label}
      compact={props.compact}
      class={props.class}
      onChange={setLang}
    />
  )
}
